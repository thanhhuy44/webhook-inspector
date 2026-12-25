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

describe("webhook ingest P0", () => {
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
});
