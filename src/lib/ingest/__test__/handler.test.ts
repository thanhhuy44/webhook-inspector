// @vitest-environment node
import { eq } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { db } from "@/db";
import {
  deliveries,
  type Delivery,
  endpoints,
  forwardAttempts,
  jobs,
} from "@/db/schema";
import { handleIngest } from "@/lib/ingest/handler";
import { signPayload } from "@/lib/webhooks/signature";
import { resetTestDatabase } from "@/test/database";
import { createEndpointFixture } from "@/test/fixtures";

const outboundFetch = vi.fn<typeof fetch>();

const postRequest = (
  slug: string,
  body: Uint8Array,
  headers: HeadersInit = {},
): Request =>
  new Request(`http://localhost:3001/hooks/${slug}`, {
    method: "POST",
    body: new Uint8Array(body),
    headers,
  });

const storedDelivery = async (response: Response): Promise<Delivery> => {
  const payload: unknown = await response.json();
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("id" in payload) ||
    typeof payload.id !== "string"
  ) {
    throw new Error("Expected a serialized delivery id");
  }
  const [stored] = await db
    .select()
    .from(deliveries)
    .where(eq(deliveries.id, payload.id));
  return stored;
};

describe("webhook ingest", () => {
  beforeEach(async () => {
    await resetTestDatabase();
    outboundFetch.mockReset();
    outboundFetch.mockRejectedValue(new Error("Outbound fetch forbidden"));
    vi.stubGlobal("fetch", outboundFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    await resetTestDatabase();
    await db.$client.end();
  });

  it("captures exact signed JSON bytes and normalized duplicate headers", async () => {
    const { endpoint } = await createEndpointFixture();
    const rawText = '{\r\n  "event": "ping"\r\n}\n';
    const raw = Buffer.from(rawText);
    const headers = new Headers({
      "Content-Type": "application/json",
      "X-Webhook-Signature": signPayload(endpoint.secret, raw),
    });
    headers.append("X-Custom", "first");
    headers.append("x-custom", "second");

    const response = await handleIngest(
      postRequest(endpoint.slug, raw, headers),
      endpoint.slug,
    );

    expect(response.status).toBe(202);
    expect(response.headers.get("content-type")).toContain("application/json");
    const stored = await storedDelivery(response);
    expect(stored.body).toEqual(raw);
    expect(stored.bodyText).toBe(rawText);
    expect(stored).toMatchObject({
      endpointId: endpoint.id,
      workspaceId: endpoint.workspaceId,
      method: "POST",
      signatureStatus: "valid",
      isBinary: false,
      contentType: "application/json",
      bodySize: raw.byteLength,
    });
    expect(stored.headers["x-custom"]).toBe("first, second");
    expect(Object.keys(stored.headers)).toEqual(
      Object.keys(stored.headers).map((name: string): string =>
        name.toLowerCase(),
      ),
    );
    expect(await db.select().from(forwardAttempts)).toHaveLength(0);
    expect(await db.select().from(jobs)).toHaveLength(0);
    expect(outboundFetch).not.toHaveBeenCalled();
  });

  it.each([
    { header: undefined, expected: "missing" },
    { header: `sha256=${"0".repeat(64)}`, expected: "invalid" },
  ] as const)(
    "stores an accepted request with a $expected signature",
    async ({ header, expected }) => {
      const { endpoint } = await createEndpointFixture();
      const headers = new Headers();
      if (header !== undefined) {
        headers.set("X-Webhook-Signature", header);
      }

      const response = await handleIngest(
        postRequest(endpoint.slug, Buffer.from("plain text"), headers),
        endpoint.slug,
      );

      expect(response.status).toBe(202);
      const stored = await storedDelivery(response);
      expect(stored.signatureStatus).toBe(expected);
      expect(outboundFetch).not.toHaveBeenCalled();
    },
  );

  it("creates the initial attempt and queued job without sending anything", async () => {
    const { endpoint } = await createEndpointFixture();
    await db
      .update(endpoints)
      .set({ forwardUrl: "https://receiver.example.com/webhooks" })
      .where(eq(endpoints.id, endpoint.id));

    const response = await handleIngest(
      postRequest(endpoint.slug, Buffer.from('{"hello":"world"}')),
      endpoint.slug,
    );

    expect(response.status).toBe(202);
    const stored = await storedDelivery(response);
    const attempts = await db.select().from(forwardAttempts);
    const queuedJobs = await db.select().from(jobs);
    expect(attempts).toHaveLength(1);
    expect(attempts[0]).toMatchObject({
      deliveryId: stored.id,
      endpointId: endpoint.id,
      workspaceId: endpoint.workspaceId,
      attemptNumber: 1,
      retryCount: 0,
      trigger: "initial",
      status: "pending",
    });
    expect(queuedJobs).toHaveLength(1);
    expect(queuedJobs[0]).toMatchObject({
      attemptId: attempts[0].id,
      status: "queued",
      lockedAt: null,
    });
    expect(outboundFetch).not.toHaveBeenCalled();
  });

  it("preserves accepted non-UTF8 payload bytes with no text preview", async () => {
    const { endpoint } = await createEndpointFixture();
    const raw = Buffer.from([0x00, 0xff, 0xc3, 0x28, 0x0a]);

    const response = await handleIngest(
      postRequest(endpoint.slug, raw, {
        "Content-Type": "application/octet-stream",
      }),
      endpoint.slug,
    );

    expect(response.status).toBe(202);
    const stored = await storedDelivery(response);
    expect(stored.body).toEqual(raw);
    expect(stored.bodyText).toBeNull();
    expect(stored.isBinary).toBe(true);
  });

  it("rejects a declared body over 1MB without storing a delivery", async () => {
    const { endpoint } = await createEndpointFixture();
    const response = await handleIngest(
      postRequest(endpoint.slug, Buffer.from("small"), {
        "Content-Length": "1048577",
      }),
      endpoint.slug,
    );

    expect(response.status).toBe(413);
    expect(response.headers.get("connection")).toBe("close");
    expect(await response.json()).toMatchObject({
      error: { code: "payload_too_large" },
    });
    expect(await db.select().from(deliveries)).toHaveLength(0);
  });

  it("stops and cancels an oversized stream without a Content-Length", async () => {
    const { endpoint } = await createEndpointFixture();
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      start: (
        controller: ReadableStreamDefaultController<Uint8Array>,
      ): void => {
        controller.enqueue(new Uint8Array(1048577));
      },
      cancel,
    });
    const options: RequestInit & { duplex: "half" } = {
      method: "POST",
      body: stream,
      duplex: "half",
    };

    const response = await handleIngest(
      new Request(`http://localhost:3001/hooks/${endpoint.slug}`, options),
      endpoint.slug,
    );

    expect(response.status).toBe(413);
    expect(cancel).toHaveBeenCalledOnce();
    expect(await db.select().from(deliveries)).toHaveLength(0);
    expect(outboundFetch).not.toHaveBeenCalled();
  });

  it("returns a safe not-found response for an unknown ingest URL", async () => {
    const slug = "z".repeat(24);
    const response = await handleIngest(
      postRequest(slug, Buffer.from("hello")),
      slug,
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
      error: { code: "endpoint_not_found" },
    });
    expect(outboundFetch).not.toHaveBeenCalled();
  });

  it.each(["GET", "HEAD", "PUT", "PATCH", "DELETE", "OPTIONS"])(
    "rejects %s with 405 and Allow: POST without storing work",
    async (method: string) => {
      const { endpoint } = await createEndpointFixture();
      const response = await handleIngest(
        new Request(`http://localhost/hooks/${endpoint.slug}`, { method }),
        endpoint.slug,
      );
      expect(response.status).toBe(405);
      expect(response.headers.get("allow")).toBe("POST");
      expect(await response.json()).toMatchObject({
        error: { code: "method_not_allowed" },
      });
      expect(await db.select().from(deliveries)).toHaveLength(0);
      expect(await db.select().from(forwardAttempts)).toHaveLength(0);
      expect(await db.select().from(jobs)).toHaveLength(0);
      expect(outboundFetch).not.toHaveBeenCalled();
    },
  );

  it("rejects a disabled endpoint with 410 and cancels the unread body", async () => {
    const { endpoint } = await createEndpointFixture();
    await db
      .update(endpoints)
      .set({
        active: false,
        forwardUrl: "https://example.com/hook",
      })
      .where(eq(endpoints.id, endpoint.id));
    const cancel = vi.fn();
    const pull = vi.fn(
      (controller: ReadableStreamDefaultController<Uint8Array>): void => {
        controller.enqueue(new Uint8Array([0x61]));
        controller.close();
      },
    );
    const request = new Request(`http://localhost/hooks/${endpoint.slug}`, {
      method: "POST",
      body: new ReadableStream<Uint8Array>(
        { pull, cancel },
        { highWaterMark: 0 },
      ),
      duplex: "half",
    } as RequestInit & { duplex: "half" });
    const response = await handleIngest(request, endpoint.slug);
    expect(response.status).toBe(410);
    expect(await response.json()).toMatchObject({
      error: { code: "endpoint_disabled" },
    });
    expect(cancel).toHaveBeenCalledOnce();
    expect(pull).not.toHaveBeenCalled();
    expect(await db.select().from(deliveries)).toHaveLength(0);
    expect(await db.select().from(jobs)).toHaveLength(0);
  });

  it("rejects total headers over 32KB with 431 and no queued work", async () => {
    const { endpoint } = await createEndpointFixture();
    const response = await handleIngest(
      postRequest(endpoint.slug, Buffer.from("test"), {
        "x-one": "a".repeat(16380),
        "x-two": "b".repeat(16380),
      }),
      endpoint.slug,
    );
    expect(response.status).toBe(431);
    expect(await response.json()).toMatchObject({
      error: { code: "headers_too_large" },
    });
    expect(await db.select().from(deliveries)).toHaveLength(0);
    expect(await db.select().from(jobs)).toHaveLength(0);
    expect(outboundFetch).not.toHaveBeenCalled();
  });

  it("counts duplicate raw header lines toward the 32KB cap", async () => {
    const { endpoint } = await createEndpointFixture();
    const rawHeaders: string[] = [];
    for (let index = 0; index < 6000; index += 1) {
      rawHeaders.push("X-Dupe", "b");
    }
    const request = postRequest(
      endpoint.slug,
      Buffer.from("duplicate headers"),
    );
    Object.defineProperty(request, "runtime", {
      value: { name: "node", node: { req: { rawHeaders } } },
    });

    const response = await handleIngest(request, endpoint.slug);

    expect(response.status).toBe(431);
    expect(await response.json()).toMatchObject({
      error: { code: "headers_too_large" },
    });
    expect(await db.select().from(deliveries)).toHaveLength(0);
  });

  it("accepts exactly 32KB of header name/value/CRLF accounting", async () => {
    const { endpoint } = await createEndpointFixture();
    // "x-large" (7) + ": " and CRLF (4) + value (32757) = 32768.
    const response = await handleIngest(
      postRequest(endpoint.slug, Buffer.alloc(0), {
        "x-large": "a".repeat(32757),
      }),
      endpoint.slug,
    );
    expect(response.status).toBe(202);
    const stored = await storedDelivery(response);
    expect(stored.headers["x-large"]).toHaveLength(32757);
    expect(stored.bodySize).toBe(0);
  });

  it("accepts exactly 1MB without truncating body bytes", async () => {
    const { endpoint } = await createEndpointFixture();
    const raw = Buffer.alloc(1048576, 0x61);
    const response = await handleIngest(
      postRequest(endpoint.slug, raw),
      endpoint.slug,
    );
    expect(response.status).toBe(202);
    const stored = await storedDelivery(response);
    expect(stored.body).toEqual(raw);
    expect(stored.bodySize).toBe(1048576);
  });

  it("preserves NUL-containing UTF-8 as binary rather than failing the Postgres text insert", async () => {
    const { endpoint } = await createEndpointFixture();
    const raw = Buffer.from("before\u0000after", "utf8");
    const response = await handleIngest(
      postRequest(endpoint.slug, raw, {
        "x-webhook-signature": signPayload(endpoint.secret, raw),
      }),
      endpoint.slug,
    );
    expect(response.status).toBe(202);
    const stored = await storedDelivery(response);
    expect(stored.body).toEqual(raw);
    expect(stored).toMatchObject({
      signatureStatus: "valid",
      isBinary: true,
      bodyText: null,
    });
  });

  it("preserves prototype-like header names and joins duplicate set-cookie values", async () => {
    const { endpoint } = await createEndpointFixture();
    const headers = new Headers();
    headers.set("__proto__", "original-header");
    headers.append("set-cookie", "a=1");
    headers.append("set-cookie", "b=2");
    const response = await handleIngest(
      postRequest(endpoint.slug, Buffer.from("ok"), headers),
      endpoint.slug,
    );
    const stored = await storedDelivery(response);
    expect(Object.hasOwn(stored.headers, "__proto__")).toBe(true);
    expect(stored.headers["__proto__"]).toBe("original-header");
    expect(stored.headers["set-cookie"]).toBe("a=1, b=2");
  });

  it("caps the signature preview but preserves the original header for forwarding", async () => {
    const { endpoint } = await createEndpointFixture();
    const header = `sha256=${"a".repeat(1000)}`;
    const response = await handleIngest(
      postRequest(endpoint.slug, Buffer.from("ok"), {
        "x-webhook-signature": header,
      }),
      endpoint.slug,
    );
    const stored = await storedDelivery(response);
    expect(stored.signatureStatus).toBe("invalid");
    expect(stored.signatureHeader).toHaveLength(256);
    expect(stored.headers["x-webhook-signature"]).toBe(header);
  });
});
