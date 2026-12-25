// @vitest-environment node
import { createRouterClient } from "@orpc/server";
import { and, eq } from "drizzle-orm";
import { Buffer } from "node:buffer";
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
  endpoints,
  forwardAttempts,
  jobs,
  type NewDelivery,
  type NewForwardAttempt,
} from "@/db/schema";
import { runForwardOnce } from "@/lib/forward/worker";
import { handleIngest } from "@/lib/ingest/handler";
import router from "@/orpc/router";
import { createAuthenticatedTestSession } from "@/test/auth";
import { resetTestDatabase } from "@/test/database";

const clientFor = (headers: Headers) =>
  createRouterClient(router, {
    context: () => ({ headers }),
  });

const insertDelivery = async (values: NewDelivery): Promise<string> => {
  const [row] = await db
    .insert(deliveries)
    .values(values)
    .returning({ id: deliveries.id });
  if (!row) {
    throw new Error("Delivery fixture was not created");
  }
  return row.id;
};

const insertAttempt = async (
  values: Omit<NewForwardAttempt, "id" | "chainId">,
): Promise<void> => {
  const id = crypto.randomUUID();
  await db.insert(forwardAttempts).values({ id, chainId: id, ...values });
};

describe("delivery procedures", () => {
  beforeEach(resetTestDatabase);
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  afterAll(async () => {
    await resetTestDatabase();
    await db.$client.end();
  });

  it("lists deliveries newest first with derived latest-attempt forward status", async () => {
    const session = await createAuthenticatedTestSession();
    const client = clientFor(session.headers);
    const endpoint = await client.endpoint.create({
      name: "Delivery endpoint",
      forwardUrl: "https://receiver.example.com/webhook",
    });
    const base = {
      endpointId: endpoint.id,
      workspaceId: session.workspace.id,
      headers: { "content-type": "application/json" },
      body: Buffer.from('{"ok":true}'),
      bodyText: '{"ok":true}',
      contentType: "application/json",
      bodySize: 11,
      signatureStatus: "valid" as const,
    };
    const newest = await insertDelivery({
      ...base,
      receivedAt: new Date("2026-12-24T12:00:03.000Z"),
      createdAt: new Date("2026-12-24T12:00:03.000Z"),
    });
    const middle = await insertDelivery({
      ...base,
      receivedAt: new Date("2026-12-24T12:00:02.000Z"),
      createdAt: new Date("2026-12-24T12:00:02.000Z"),
      signatureStatus: "invalid",
    });
    const oldest = await insertDelivery({
      ...base,
      receivedAt: new Date("2026-12-24T12:00:01.000Z"),
      createdAt: new Date("2026-12-24T12:00:01.000Z"),
      signatureStatus: "missing",
    });
    await insertAttempt({
      deliveryId: newest,
      endpointId: endpoint.id,
      workspaceId: session.workspace.id,
      attemptNumber: 1,
      retryCount: 0,
      trigger: "initial",
      status: "failed",
      responseStatus: 500,
      error: "http_500",
      finishedAt: new Date("2026-12-24T12:00:04.000Z"),
    });
    await insertAttempt({
      deliveryId: newest,
      endpointId: endpoint.id,
      workspaceId: session.workspace.id,
      attemptNumber: 2,
      retryCount: 1,
      trigger: "retry",
      status: "succeeded",
      responseStatus: 200,
      responseSnippet: '{"ok":true}',
      finishedAt: new Date("2026-12-24T12:00:05.000Z"),
    });
    await insertAttempt({
      deliveryId: middle,
      endpointId: endpoint.id,
      workspaceId: session.workspace.id,
      attemptNumber: 1,
      trigger: "initial",
      status: "failed",
      responseStatus: 404,
      error: "http_404",
      finishedAt: new Date("2026-12-24T12:00:06.000Z"),
    });

    const firstPage = await client.delivery.list({
      endpointId: endpoint.id,
      page: 1,
      limit: 2,
    });

    expect(firstPage.pagination).toEqual({ page: 1, limit: 2, total: 3 });
    expect(firstPage.data.map((item) => item.id)).toEqual([newest, middle]);
    expect(firstPage.data[0]).toMatchObject({
      forwardStatus: "succeeded",
      latestAttemptNumber: 2,
      latestResponseStatus: 200,
      signatureStatus: "valid",
    });
    expect(firstPage.data[1]).toMatchObject({
      forwardStatus: "failed",
      latestAttemptNumber: 1,
      latestResponseStatus: 404,
      signatureStatus: "invalid",
    });
    expect(firstPage.data[0]).not.toHaveProperty("secret");

    const secondPage = await client.delivery.list({
      endpointId: endpoint.id,
      page: 2,
      limit: 2,
    });
    expect(secondPage.data).toHaveLength(1);
    expect(secondPage.data[0]).toMatchObject({
      id: oldest,
      forwardStatus: "not_forwarded",
      latestAttemptNumber: null,
      latestResponseStatus: null,
      signatureStatus: "missing",
    });
  });

  it("gets the exact text body, headers, endpoint summary and ordered attempts", async () => {
    const session = await createAuthenticatedTestSession();
    const client = clientFor(session.headers);
    const endpoint = await client.endpoint.create({
      name: "Inspect delivery",
      forwardUrl: "https://receiver.example.com/inspect",
    });
    const body = '{\r\n  "event": "ping"\r\n}\n';
    const deliveryId = await insertDelivery({
      endpointId: endpoint.id,
      workspaceId: session.workspace.id,
      headers: {
        "content-type": "application/json",
        "x-webhook-signature": `sha256=${"a".repeat(64)}`,
        "x-custom": "first, second",
      },
      body: Buffer.from(body),
      bodyText: body,
      contentType: "application/json",
      bodySize: Buffer.byteLength(body),
      signatureStatus: "valid",
      signatureHeader: `sha256=${"a".repeat(64)}`,
      receivedAt: new Date("2026-12-24T11:00:00.000Z"),
    });
    await insertAttempt({
      deliveryId,
      endpointId: endpoint.id,
      workspaceId: session.workspace.id,
      attemptNumber: 2,
      retryCount: 1,
      trigger: "retry",
      status: "succeeded",
      responseStatus: 200,
      responseSnippet: "ok",
      durationMs: 15,
      startedAt: new Date("2026-12-24T11:00:02.000Z"),
      finishedAt: new Date("2026-12-24T11:00:02.015Z"),
    });
    await insertAttempt({
      deliveryId,
      endpointId: endpoint.id,
      workspaceId: session.workspace.id,
      attemptNumber: 1,
      retryCount: 0,
      trigger: "initial",
      status: "failed",
      responseStatus: 502,
      error: "http_502",
      durationMs: 20,
      startedAt: new Date("2026-12-24T11:00:01.000Z"),
      finishedAt: new Date("2026-12-24T11:00:01.020Z"),
    });

    const found = await client.delivery.get({ id: deliveryId });

    expect(found).toMatchObject({
      id: deliveryId,
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-webhook-signature": `sha256=${"a".repeat(64)}`,
        "x-custom": "first, second",
      },
      bodyText: body,
      isBinary: false,
      contentType: "application/json",
      bodySize: Buffer.byteLength(body),
      signatureStatus: "valid",
      receivedAt: "2026-12-24T11:00:00.000Z",
    });
    expect(found).not.toHaveProperty("bodyBase64");
    expect(found).not.toHaveProperty("secret");
    expect(found.endpoint).toEqual({
      id: endpoint.id,
      name: "Inspect delivery",
      slug: endpoint.slug,
      forwardUrl: "https://receiver.example.com/inspect",
      active: true,
    });
    expect("secret" in found.endpoint).toBe(false);
    expect(found.attempts.map((attempt) => attempt.attemptNumber)).toEqual([
      1, 2,
    ]);
    expect(found.attempts[0]).toMatchObject({
      trigger: "initial",
      status: "failed",
      responseStatus: 502,
      error: "http_502",
      durationMs: 20,
      finishedAt: "2026-12-24T11:00:01.020Z",
    });
    expect(found.attempts[1]).toMatchObject({
      trigger: "retry",
      status: "succeeded",
      responseStatus: 200,
      responseSnippet: "ok",
      durationMs: 15,
    });
  });

  it("returns base64 only for a binary delivery body", async () => {
    const session = await createAuthenticatedTestSession();
    const client = clientFor(session.headers);
    const endpoint = await client.endpoint.create({ name: "Binary target" });
    const body = Buffer.from([0x00, 0xff, 0xc3, 0x28, 0x0a]);
    const deliveryId = await insertDelivery({
      endpointId: endpoint.id,
      workspaceId: session.workspace.id,
      headers: { "content-type": "application/octet-stream" },
      body,
      bodyText: null,
      isBinary: true,
      contentType: "application/octet-stream",
      bodySize: body.byteLength,
      signatureStatus: "missing",
    });

    const found = await client.delivery.get({ id: deliveryId });

    expect(found.isBinary).toBe(true);
    expect(found.bodyText).toBeNull();
    expect(found.bodyBase64).toBe(body.toString("base64"));
    expect(found.attempts).toEqual([]);
  });

  it("creates a fresh replay chain with monotonic attempt numbers and queued jobs", async () => {
    const session = await createAuthenticatedTestSession();
    const client = clientFor(session.headers);
    const endpoint = await client.endpoint.create({
      name: "Replay target",
      forwardUrl: "https://receiver.example.com/replay",
    });
    const deliveryId = await insertDelivery({
      endpointId: endpoint.id,
      workspaceId: session.workspace.id,
      headers: { "content-type": "application/json" },
      body: Buffer.from('{"replay":true}'),
      bodyText: '{"replay":true}',
      contentType: "application/json",
      bodySize: 15,
      signatureStatus: "valid",
    });
    await insertAttempt({
      deliveryId,
      endpointId: endpoint.id,
      workspaceId: session.workspace.id,
      attemptNumber: 1,
      retryCount: 0,
      trigger: "initial",
      status: "failed",
      responseStatus: 404,
      error: "http_404",
      finishedAt: new Date("2026-12-24T10:00:00.000Z"),
    });

    const firstReplay = await client.delivery.replay({ deliveryId });
    const secondReplay = await client.delivery.replay({ deliveryId });

    expect(firstReplay.attemptNumber).toBe(2);
    expect(secondReplay.attemptNumber).toBe(3);
    expect(firstReplay.attemptId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    const replayAttempts = await db
      .select()
      .from(forwardAttempts)
      .where(
        and(
          eq(forwardAttempts.deliveryId, deliveryId),
          eq(forwardAttempts.trigger, "replay"),
        ),
      );
    expect(replayAttempts).toHaveLength(2);
    expect(
      replayAttempts
        .map((attempt) => ({
          number: attempt.attemptNumber,
          retryCount: attempt.retryCount,
          status: attempt.status,
        }))
        .sort((a, b) => a.number - b.number),
    ).toEqual([
      { number: 2, retryCount: 0, status: "pending" },
      { number: 3, retryCount: 0, status: "pending" },
    ]);
    const queuedJobs = await db
      .select()
      .from(jobs)
      .where(eq(jobs.status, "queued"));
    expect(queuedJobs).toHaveLength(2);
    expect(queuedJobs.every((job) => job.runAt instanceof Date)).toBe(true);
    expect(
      queuedJobs.every(
        (job) =>
          job.attemptId === firstReplay.attemptId ||
          job.attemptId === secondReplay.attemptId,
      ),
    ).toBe(true);
  });

  it("filters by signature and latest forward status before counting and pagination", async () => {
    const session = await createAuthenticatedTestSession();
    const client = clientFor(session.headers);
    const endpoint = await client.endpoint.create({
      name: "Filters",
      forwardUrl: "https://example.com/hook",
    });
    const ids: string[] = [];
    for (const [index, status] of [
      "succeeded",
      "failed",
      "pending",
      "running",
      "not_forwarded",
      "succeeded",
    ].entries()) {
      const id = await insertDelivery({
        endpointId: endpoint.id,
        workspaceId: session.workspace.id,
        body: Buffer.from(`order.created ${index}`),
        bodyText: `order.created ${index}`,
        headers: {},
        bodySize: 15,
        signatureStatus:
          index === 1 ? "invalid" : index === 4 ? "missing" : "valid",
        receivedAt: new Date("2026-12-25T01:00:00Z"),
      });
      ids.push(id);
      if (status === "not_forwarded") {
        continue;
      }
      await insertAttempt({
        deliveryId: id,
        endpointId: endpoint.id,
        workspaceId: session.workspace.id,
        attemptNumber: 1,
        trigger: "initial",
        status: "failed",
        responseStatus: 502,
      });
      await insertAttempt({
        deliveryId: id,
        endpointId: endpoint.id,
        workspaceId: session.workspace.id,
        attemptNumber: 2,
        trigger: "retry",
        retryCount: 1,
        status: status as NewForwardAttempt["status"],
        responseStatus: status === "succeeded" ? 200 : null,
      });
    }

    for (const forwardStatus of [
      "failed",
      "pending",
      "running",
      "not_forwarded",
    ] as const) {
      const result = await client.delivery.list({
        endpointId: endpoint.id,
        forwardStatus,
      });
      expect(result.pagination.total).toBe(1);
      expect(result.data).toHaveLength(1);
      expect(result.data[0]?.forwardStatus).toBe(forwardStatus);
    }
    const filters = {
      endpointId: endpoint.id,
      signatureStatus: "valid" as const,
      forwardStatus: "succeeded" as const,
      limit: 1,
    };
    const page = await client.delivery.list({ ...filters, page: 1 });
    const next = await client.delivery.list({ ...filters, page: 2 });
    expect(page.pagination.total).toBe(2);
    expect([page.data[0]?.id, next.data[0]?.id]).toEqual(
      [ids[0], ids[5]].sort().reverse(),
    );
    expect((await client.delivery.list({ ...filters, page: 3 })).data).toEqual(
      [],
    );
    expect(
      (
        await client.delivery.list({
          ...filters,
          signatureStatus: "invalid",
        })
      ).pagination.total,
    ).toBe(0);

    await db
      .update(endpoints)
      .set({ forwardUrl: null })
      .where(eq(endpoints.id, endpoint.id));
    const noTarget = await client.delivery.list({
      endpointId: endpoint.id,
      forwardStatus: "not_forwarded",
    });
    expect(noTarget.pagination.total).toBe(6);
    expect(
      noTarget.data.every((row) => row.forwardStatus === "not_forwarded"),
    ).toBe(true);
    expect(
      (
        await client.delivery.list({
          endpointId: endpoint.id,
          forwardStatus: "succeeded",
        })
      ).data,
    ).toEqual([]);
  });

  it("searches delivery IDs or text bodies case-insensitively with literal LIKE wildcards", async () => {
    const session = await createAuthenticatedTestSession();
    const client = clientFor(session.headers);
    const endpoint = await client.endpoint.create({ name: "Search" });
    const ids: string[] = [];
    for (const body of ["Paid 100%_order", "Paid 100xxorder", "other event"]) {
      ids.push(
        await insertDelivery({
          endpointId: endpoint.id,
          workspaceId: session.workspace.id,
          body: Buffer.from(body),
          bodyText: body,
          bodySize: body.length,
          headers: {},
          signatureStatus: "missing",
        }),
      );
    }
    const result = await client.delivery.list({
      endpointId: endpoint.id,
      q: "PAID 100%_",
    });
    expect(result.pagination.total).toBe(1);
    expect(result.data[0]?.id).toBe(ids[0]);
    const byId = await client.delivery.list({
      endpointId: endpoint.id,
      q: ids[2],
    });
    expect(byId.data.map((row) => row.id)).toEqual([ids[2]]);
  });

  it("returns 404 rather than leaking another workspace's deliveries", async () => {
    const owner = clientFor((await createAuthenticatedTestSession()).headers);
    const stranger = clientFor(
      (await createAuthenticatedTestSession()).headers,
    );
    const endpoint = await owner.endpoint.create({ name: "Private delivery" });
    const response = await handleIngest(
      new Request("http://localhost/hook", {
        method: "POST",
        body: "private",
      }),
      endpoint.slug,
    );
    const { id } = (await response.json()) as { id: string };
    for (const deliveryId of [id, crypto.randomUUID()]) {
      await expect(
        stranger.delivery.get({ id: deliveryId }),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
        status: 404,
      });
      await expect(
        stranger.delivery.replay({ deliveryId }),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
        status: 404,
      });
    }
    await expect(
      stranger.delivery.list({ endpointId: endpoint.id }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
    expect(await db.select().from(forwardAttempts)).toHaveLength(0);
    expect(await db.select().from(jobs)).toHaveLength(0);
  });

  it("rejects replay without a target or on an inactive endpoint without creating work", async () => {
    const client = clientFor((await createAuthenticatedTestSession()).headers);
    const endpoint = await client.endpoint.create({ name: "No target" });
    const response = await handleIngest(
      new Request("http://localhost/hook", {
        method: "POST",
        body: "no target",
      }),
      endpoint.slug,
    );
    const { id: deliveryId } = (await response.json()) as { id: string };
    await expect(client.delivery.replay({ deliveryId })).rejects.toMatchObject({
      code: "forward_url_missing",
      status: 400,
    });
    await db
      .update(endpoints)
      .set({
        forwardUrl: "https://example.com/hook",
        active: false,
      })
      .where(eq(endpoints.id, endpoint.id));
    await expect(client.delivery.replay({ deliveryId })).rejects.toMatchObject({
      code: "endpoint_unavailable",
      status: 409,
    });
    expect(await db.select().from(forwardAttempts)).toHaveLength(0);
    expect(await db.select().from(jobs)).toHaveLength(0);
  });

  it("executes a fresh replay while an earlier chain is waiting to retry", async () => {
    vi.stubEnv("ALLOW_PRIVATE_FORWARD", "false");
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("try again", { status: 502 }))
      .mockResolvedValueOnce(new Response("replayed", { status: 200 }))
      .mockResolvedValueOnce(new Response("retried", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const client = clientFor((await createAuthenticatedTestSession()).headers);
    const endpoint = await client.endpoint.create({
      name: "Overlapping chains",
      forwardUrl: "https://1.1.1.1/hook",
    });
    const response = await handleIngest(
      new Request("http://localhost/hook", {
        method: "POST",
        body: "original bytes",
      }),
      endpoint.slug,
    );
    const { id: deliveryId } = (await response.json()) as { id: string };
    await runForwardOnce();

    const replay = await client.delivery.replay({ deliveryId });
    expect(replay.attemptNumber).toBe(3);
    await runForwardOnce();
    const afterReplay = await client.delivery.get({ id: deliveryId });
    expect(
      afterReplay.attempts.map((row) => [row.attemptNumber, row.status]),
    ).toEqual([
      [1, "failed"],
      [2, "pending"],
      [3, "succeeded"],
    ]);
    await db
      .update(jobs)
      .set({ runAt: new Date(0) })
      .where(eq(jobs.status, "queued"));
    await runForwardOnce();
    const final = await client.delivery.get({ id: deliveryId });
    expect(
      final.attempts.map((row) => [row.attemptNumber, row.status]),
    ).toEqual([
      [1, "failed"],
      [2, "succeeded"],
      [3, "succeeded"],
    ]);
    expect(
      fetchMock.mock.calls.map(([, init]) =>
        new Headers(init?.headers).get("x-webhook-replay"),
      ),
    ).toEqual(["false", "true", "false"]);
    expect(JSON.stringify(final)).not.toContain(endpoint.secret);
    expect(final.attempts.every((row) => !("chainId" in row))).toBe(true);
  });

  it("serializes concurrent replays into unique monotonic attempt numbers", async () => {
    const client = clientFor((await createAuthenticatedTestSession()).headers);
    const endpoint = await client.endpoint.create({
      name: "Concurrent",
      forwardUrl: "https://example.com/hook",
    });
    const response = await handleIngest(
      new Request("http://localhost/hook", {
        method: "POST",
        body: "concurrent",
      }),
      endpoint.slug,
    );
    const { id: deliveryId } = (await response.json()) as { id: string };
    const replays = await Promise.all(
      Array.from({ length: 6 }, () => client.delivery.replay({ deliveryId })),
    );
    expect(
      replays.map((row) => row.attemptNumber).sort((a, b) => a - b),
    ).toEqual([2, 3, 4, 5, 6, 7]);
    expect(await db.select().from(jobs)).toHaveLength(7);
    const stored = await db
      .select()
      .from(forwardAttempts)
      .where(eq(forwardAttempts.trigger, "replay"));
    expect(
      stored.every((row) => row.chainId === row.id && row.retryCount === 0),
    ).toBe(true);
  });

  it.each([
    { signatureStatus: "unknown" },
    { forwardStatus: "retrying" },
    { page: 0 },
    { limit: 101 },
    { q: "x".repeat(201) },
  ])("rejects invalid list input: %j", async (input) => {
    const client = clientFor((await createAuthenticatedTestSession()).headers);
    const endpoint = await client.endpoint.create({ name: "Validate" });
    await expect(
      client.delivery.list({
        endpointId: endpoint.id,
        ...input,
      } as Parameters<typeof client.delivery.list>[0]),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      status: 400,
    });
  });

  it("requires a session to list, inspect or replay deliveries", async () => {
    const client = clientFor(new Headers());
    const id = crypto.randomUUID();
    for (const operation of [
      () => client.delivery.list({ endpointId: id }),
      () => client.delivery.get({ id }),
      () => client.delivery.replay({ deliveryId: id }),
    ]) {
      await expect(operation()).rejects.toMatchObject({ status: 401 });
    }
  });
});
