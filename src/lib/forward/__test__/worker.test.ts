// @vitest-environment node
import { and, asc, eq, sql } from "drizzle-orm";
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
import { endpoints, forwardAttempts, jobs } from "@/db/schema";
import { env } from "@/env";
import { runForwardOnce } from "@/lib/forward/worker";
import { resetTestDatabase } from "@/test/database";
import {
  createQueuedDeliveryFixture,
  type QueuedDeliveryFixture,
} from "@/test/fixtures";

const outboundFetch = vi.fn<typeof fetch>();

const storedAttemptAndJob = async (
  fixture: QueuedDeliveryFixture,
): Promise<{
  attempt: typeof forwardAttempts.$inferSelect;
  job: typeof jobs.$inferSelect;
}> => {
  const [attempt] = await db
    .select()
    .from(forwardAttempts)
    .where(eq(forwardAttempts.id, fixture.attempt.id));
  const [job] = await db.select().from(jobs).where(eq(jobs.id, fixture.job.id));
  if (!attempt || !job) {
    throw new Error("Worker fixture disappeared");
  }
  return { attempt, job };
};

const attemptsForDelivery = async (
  deliveryId: string,
): Promise<Array<typeof forwardAttempts.$inferSelect>> =>
  db
    .select()
    .from(forwardAttempts)
    .where(eq(forwardAttempts.deliveryId, deliveryId))
    .orderBy(asc(forwardAttempts.attemptNumber));

const jobsForDelivery = async (
  deliveryId: string,
): Promise<Array<typeof jobs.$inferSelect>> => {
  const rows = await db
    .select({ job: jobs })
    .from(jobs)
    .innerJoin(forwardAttempts, eq(jobs.attemptId, forwardAttempts.id))
    .where(eq(forwardAttempts.deliveryId, deliveryId))
    .orderBy(asc(forwardAttempts.attemptNumber));
  return rows.map((row): typeof jobs.$inferSelect => row.job);
};

describe("forward worker", () => {
  beforeEach(async () => {
    await resetTestDatabase();
    outboundFetch.mockReset();
    vi.stubGlobal("fetch", outboundFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    await resetTestDatabase();
    await db.$client.end();
  });

  it("forwards stored bytes and headers through a bounded 2xx attempt", async () => {
    const body = Buffer.from([0x00, 0xff, 0xc3, 0x28, 0x0a]);
    const fixture = await createQueuedDeliveryFixture({
      body,
      headers: {
        host: "ingest.local",
        connection: "keep-alive",
        "content-type": "application/octet-stream",
        "user-agent": "sender/2.0",
        "x-webhook-id": "spoofed",
        "x-webhook-signature": "sha256=original",
        "x-custom": "kept",
      },
    });
    const responseBody = "r".repeat(1000);
    outboundFetch.mockResolvedValue(
      new Response(responseBody, {
        status: 200,
        headers: { "content-type": "text/plain" },
      }),
    );

    const processed = await runForwardOnce();

    expect(processed).toBe(1);
    expect(outboundFetch).toHaveBeenCalledOnce();
    const [url, init] = outboundFetch.mock.calls[0] ?? [];
    expect(url).toBe("https://1.1.1.1/webhooks");
    expect(init?.method).toBe("POST");
    expect(init?.redirect).toBe("manual");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(Buffer.from(init?.body as Uint8Array)).toEqual(body);
    const sentHeaders = new Headers(init?.headers);
    expect(sentHeaders.get("content-type")).toBe("application/octet-stream");
    expect(sentHeaders.get("x-webhook-signature")).toBe("sha256=original");
    expect(sentHeaders.get("x-custom")).toBe("kept");
    expect(sentHeaders.get("user-agent")).toBe("webhook-inspector/1.0");
    expect(sentHeaders.get("x-webhook-id")).toBe(fixture.delivery.id);
    expect(sentHeaders.get("x-webhook-attempt")).toBe("1");
    expect(sentHeaders.get("x-webhook-replay")).toBe("false");
    expect(sentHeaders.get("host")).toBeNull();
    expect(sentHeaders.get("connection")).toBeNull();

    const { attempt, job } = await storedAttemptAndJob(fixture);
    expect(attempt).toMatchObject({
      status: "succeeded",
      responseStatus: 200,
      responseSnippet: "r".repeat(512),
      error: null,
    });
    expect(attempt.durationMs).toBeGreaterThanOrEqual(0);
    expect(attempt.startedAt).toBeInstanceOf(Date);
    expect(attempt.finishedAt).toBeInstanceOf(Date);
    expect(job).toMatchObject({ status: "done", lastError: null });
  });

  it("claims at most five due jobs per tick and leaves the rest queued", async () => {
    const fixtures = await Promise.all(
      Array.from({ length: 7 }, () => createQueuedDeliveryFixture()),
    );
    outboundFetch.mockImplementation(
      async (): Promise<Response> => new Response("ok", { status: 200 }),
    );

    expect(await runForwardOnce()).toBe(5);
    expect(outboundFetch).toHaveBeenCalledTimes(5);
    expect(
      await db
        .select()
        .from(jobs)
        .where(and(eq(jobs.status, "queued"))),
    ).toHaveLength(2);
    expect(
      await db
        .select()
        .from(jobs)
        .where(and(eq(jobs.status, "done"))),
    ).toHaveLength(5);
    expect(
      await db
        .select()
        .from(forwardAttempts)
        .where(eq(forwardAttempts.status, "succeeded")),
    ).toHaveLength(5);

    expect(await runForwardOnce()).toBe(2);
    expect(outboundFetch).toHaveBeenCalledTimes(7);
    expect(await db.select().from(jobs)).toHaveLength(7);
    expect(
      await db.select().from(jobs).where(eq(jobs.status, "done")),
    ).toHaveLength(7);
    expect(
      await db
        .select()
        .from(forwardAttempts)
        .where(eq(forwardAttempts.status, "succeeded")),
    ).toHaveLength(7);
    expect(
      fixtures.every((fixture): boolean => fixture.delivery.id.length > 0),
    ).toBe(true);
  });

  it("skips a locked queued job while another database transaction holds it", async () => {
    const lockedFixture = await createQueuedDeliveryFixture();
    const availableFixture = await createQueuedDeliveryFixture();
    outboundFetch.mockResolvedValue(new Response("ok", { status: 200 }));
    const waiter = {
      locked: (): void => {},
      release: (): void => {},
    };
    const lockedGate = new Promise<void>((resolve): void => {
      waiter.locked = resolve;
    });
    const releaseGate = new Promise<void>((resolve): void => {
      waiter.release = resolve;
    });
    const blocker = db.transaction(async (tx): Promise<void> => {
      await tx.execute(
        sql`select id from jobs where id = ${lockedFixture.job.id} for update`,
      );
      waiter.locked();
      await releaseGate;
    });

    let processed: number | undefined;
    try {
      await lockedGate;
      processed = await runForwardOnce();
    } finally {
      waiter.release();
      await blocker;
    }

    expect(processed).toBe(1);
    expect(outboundFetch).toHaveBeenCalledOnce();
    const { attempt: availableAttempt, job: availableJob } =
      await storedAttemptAndJob(availableFixture);
    expect(availableAttempt.status).toBe("succeeded");
    expect(availableJob.status).toBe("done");
    const { attempt: lockedAttempt, job: lockedJob } =
      await storedAttemptAndJob(lockedFixture);
    expect(lockedAttempt.status).toBe("pending");
    expect(lockedJob.status).toBe("queued");

    expect(await runForwardOnce()).toBe(1);
    expect(outboundFetch).toHaveBeenCalledTimes(2);
    expect((await storedAttemptAndJob(lockedFixture)).attempt.status).toBe(
      "succeeded",
    );
  });

  it.each([
    { label: "inactive endpoint", options: { active: false } },
    { label: "missing forward URL", options: { forwardUrl: null } },
  ])("fails permanently without a send for an $label", async ({ options }) => {
    const fixture = await createQueuedDeliveryFixture(options);

    expect(await runForwardOnce()).toBe(1);

    expect(outboundFetch).not.toHaveBeenCalled();
    const { attempt, job } = await storedAttemptAndJob(fixture);
    expect(attempt.status).toBe("failed");
    expect(attempt.error).toBe("endpoint_unavailable");
    expect(attempt.finishedAt).toBeInstanceOf(Date);
    expect(job.status).toBe("done");
    expect(job.lastError).toBe("endpoint_unavailable");
  });

  it("schedules a retry with exact backoff after 502 and succeeds on the next attempt", async () => {
    const fixture = await createQueuedDeliveryFixture();
    outboundFetch
      .mockResolvedValueOnce(new Response("Bad Gateway", { status: 502 }))
      .mockResolvedValueOnce(new Response('{"ok":true}', { status: 200 }));

    const startedAt = Date.now();
    expect(await runForwardOnce()).toBe(1);
    const finishedAt = Date.now();

    let attempts = await attemptsForDelivery(fixture.delivery.id);
    expect(attempts).toHaveLength(2);
    const [first, retry] = attempts;
    if (!first || !retry) {
      throw new Error("Expected initial and retry attempts");
    }
    expect(first).toMatchObject({
      attemptNumber: 1,
      retryCount: 0,
      trigger: "initial",
      status: "failed",
      responseStatus: 502,
      responseSnippet: "Bad Gateway",
      error: "http_502",
    });
    expect(first.chainId).toBe(first.id);
    expect(first.finishedAt).toBeInstanceOf(Date);
    expect(retry).toMatchObject({
      attemptNumber: 2,
      retryCount: 1,
      trigger: "retry",
      status: "pending",
      responseStatus: null,
      error: null,
      chainId: first.id,
    });

    let deliveryJobs = await jobsForDelivery(fixture.delivery.id);
    expect(deliveryJobs).toHaveLength(2);
    const firstJob = deliveryJobs.find(
      (job): boolean => job.attemptId === first.id,
    );
    expect(firstJob).toMatchObject({
      status: "done",
      lastError: "http_502",
    });
    const retryJob = deliveryJobs.find(
      (job): boolean => job.attemptId === retry.id,
    );
    if (!retryJob) {
      throw new Error("Expected a queued retry job");
    }
    expect(retryJob.status).toBe("queued");
    expect(retryJob.runAt.getTime()).toBeGreaterThanOrEqual(
      startedAt + 5000 - 100,
    );
    expect(retryJob.runAt.getTime()).toBeLessThanOrEqual(
      finishedAt + 5000 + 1000,
    );

    expect(await runForwardOnce()).toBe(0);
    expect(outboundFetch).toHaveBeenCalledTimes(1);

    await db
      .update(jobs)
      .set({ runAt: new Date(Date.now() - 1000) })
      .where(eq(jobs.id, retryJob.id));
    expect(await runForwardOnce()).toBe(1);
    expect(outboundFetch).toHaveBeenCalledTimes(2);
    attempts = await attemptsForDelivery(fixture.delivery.id);
    const completedRetry = attempts[1];
    expect(completedRetry).toMatchObject({
      status: "succeeded",
      responseStatus: 200,
      responseSnippet: '{"ok":true}',
      error: null,
    });
    expect(completedRetry?.durationMs).toBeGreaterThanOrEqual(0);
    expect(completedRetry?.finishedAt).toBeInstanceOf(Date);

    deliveryJobs = await jobsForDelivery(fixture.delivery.id);
    expect(
      deliveryJobs.find((job): boolean => job.attemptId === retry.id),
    ).toMatchObject({ status: "done", lastError: null });

    const secondHeaders = new Headers(
      outboundFetch.mock.calls[1]?.[1]?.headers,
    );
    expect(secondHeaders.get("x-webhook-id")).toBe(fixture.delivery.id);
    expect(secondHeaders.get("x-webhook-attempt")).toBe("2");
    expect(secondHeaders.get("x-webhook-replay")).toBe("false");
  });

  it.each([302, 404, 400])(
    "fails permanently without retry on HTTP %i",
    async (status: number) => {
      const fixture = await createQueuedDeliveryFixture();
      outboundFetch.mockResolvedValue(new Response(null, { status }));

      expect(await runForwardOnce()).toBe(1);

      expect(outboundFetch).toHaveBeenCalledOnce();
      const attempts = await attemptsForDelivery(fixture.delivery.id);
      expect(attempts).toHaveLength(1);
      expect(attempts[0]).toMatchObject({
        status: "failed",
        responseStatus: status,
        error: `http_${status}`,
        finishedAt: expect.any(Date),
      });
      const deliveryJobs = await jobsForDelivery(fixture.delivery.id);
      expect(deliveryJobs).toHaveLength(1);
      expect(deliveryJobs[0]).toMatchObject({
        status: "done",
        lastError: `http_${status}`,
      });
      expect(await runForwardOnce()).toBe(0);
      expect(outboundFetch).toHaveBeenCalledOnce();
    },
  );

  it.each([
    {
      label: "timeout",
      makeError: (): Error =>
        new DOMException(
          "The operation was aborted due to timeout",
          "TimeoutError",
        ),
      expectedError: "timeout",
    },
    {
      label: "network error",
      makeError: (): Error =>
        new Error(`connect ECONNREFUSED 1.1.1.1:443 ${"x".repeat(600)}`),
      expectedPrefix: "network_error: connect ECONNREFUSED",
    },
  ])(
    "schedules a retry after $label",
    async ({ makeError, expectedError, expectedPrefix }) => {
      const fixture = await createQueuedDeliveryFixture();
      outboundFetch.mockRejectedValueOnce(makeError());
      const startedAt = Date.now();

      expect(await runForwardOnce()).toBe(1);

      const attempts = await attemptsForDelivery(fixture.delivery.id);
      expect(attempts).toHaveLength(2);
      const first = attempts[0];
      if (!first) {
        throw new Error("Expected a failed first attempt");
      }
      expect(first.status).toBe("failed");
      expect(first.responseStatus).toBeNull();
      if (expectedError) {
        expect(first.error).toBe(expectedError);
      }
      if (expectedPrefix) {
        expect(first.error?.startsWith(expectedPrefix)).toBe(true);
        expect(first.error?.length).toBeLessThanOrEqual(500);
      }
      const deliveryJobs = await jobsForDelivery(fixture.delivery.id);
      expect(
        deliveryJobs.find((job): boolean => job.attemptId === first.id),
      ).toMatchObject({ status: "done", lastError: first.error });
      const retryJob = deliveryJobs.find(
        (job): boolean => job.attemptId === attempts[1]?.id,
      );
      expect(retryJob?.status).toBe("queued");
      expect(retryJob?.runAt.getTime()).toBeGreaterThanOrEqual(
        startedAt + 5000 - 100,
      );
    },
  );

  it("stops after the configured maximum attempts including the initial send", async () => {
    const fixture = await createQueuedDeliveryFixture();
    outboundFetch.mockImplementation(
      async (): Promise<Response> => new Response("error", { status: 500 }),
    );

    for (let cycle = 0; cycle < 5; cycle += 1) {
      const before = Date.now();
      expect(await runForwardOnce()).toBe(1);
      const after = Date.now();
      const attempts = await attemptsForDelivery(fixture.delivery.id);
      expect(attempts).toHaveLength(cycle < 4 ? cycle + 2 : 5);
      const current = attempts[cycle];
      if (!current) {
        throw new Error("Expected current attempt");
      }
      expect(current).toMatchObject({
        attemptNumber: cycle + 1,
        retryCount: cycle,
        trigger: cycle === 0 ? "initial" : "retry",
        status: "failed",
        responseStatus: 500,
        error: "http_500",
        chainId: fixture.attempt.id,
      });
      const deliveryJobs = await jobsForDelivery(fixture.delivery.id);
      expect(deliveryJobs).toHaveLength(attempts.length);
      expect(
        deliveryJobs.find((job): boolean => job.attemptId === current.id),
      ).toMatchObject({ status: "done", lastError: "http_500" });

      if (cycle < 4) {
        const next = attempts[cycle + 1];
        if (!next) {
          throw new Error("Expected scheduled retry attempt");
        }
        expect(next).toMatchObject({
          attemptNumber: cycle + 2,
          retryCount: cycle + 1,
          trigger: "retry",
          status: "pending",
        });
        const nextJob = deliveryJobs.find(
          (job): boolean => job.attemptId === next.id,
        );
        if (!nextJob) {
          throw new Error("Expected scheduled retry job");
        }
        expect(nextJob.status).toBe("queued");
        const expectedDelay = 5000 * 4 ** cycle;
        expect(nextJob.runAt.getTime()).toBeGreaterThanOrEqual(
          before + expectedDelay - 100,
        );
        expect(nextJob.runAt.getTime()).toBeLessThanOrEqual(
          after + expectedDelay + 1000,
        );
        await db
          .update(jobs)
          .set({ runAt: new Date(Date.now() - 1000) })
          .where(eq(jobs.id, nextJob.id));
      }
    }

    expect(outboundFetch).toHaveBeenCalledTimes(5);
    const finalAttempts = await attemptsForDelivery(fixture.delivery.id);
    expect(finalAttempts).toHaveLength(5);
    const finalJobs = await jobsForDelivery(fixture.delivery.id);
    expect(finalJobs).toHaveLength(5);
    expect(finalJobs.every((job): boolean => job.status === "done")).toBe(true);
    expect(await runForwardOnce()).toBe(0);
    expect(outboundFetch).toHaveBeenCalledTimes(5);
  });

  it.each([
    { url: "http://127.0.0.1:8080/admin", code: "blocked_url" },
    { url: "http://[::ffff:127.0.0.1]/hook", code: "blocked_url" },
    { url: "http://[::1]/hook", code: "blocked_url" },
    { url: "http://user:pass@1.1.1.1/hook", code: "invalid_url" },
    { url: "ftp://1.1.1.1/hook", code: "invalid_url" },
  ])(
    "blocks unsafe forward URL $url at send time without retry",
    async ({ url, code }) => {
      const fixture = await createQueuedDeliveryFixture();
      await db
        .update(endpoints)
        .set({ forwardUrl: url })
        .where(eq(endpoints.id, fixture.endpoint.id));

      expect(await runForwardOnce()).toBe(1);

      expect(outboundFetch).not.toHaveBeenCalled();
      const attempts = await attemptsForDelivery(fixture.delivery.id);
      expect(attempts).toHaveLength(1);
      expect(attempts[0]).toMatchObject({
        status: "failed",
        error: code,
        responseStatus: null,
        responseSnippet: null,
        durationMs: null,
        finishedAt: expect.any(Date),
      });
      const { job } = await storedAttemptAndJob(fixture);
      expect(job).toMatchObject({ status: "done", lastError: code });
      expect(await runForwardOnce()).toBe(0);
      expect(await attemptsForDelivery(fixture.delivery.id)).toHaveLength(1);
      expect(outboundFetch).not.toHaveBeenCalled();
    },
  );

  it("reclaims and re-executes a stale running job", async () => {
    const fixture = await createQueuedDeliveryFixture();
    const staleAt = new Date(Date.now() - env.STALE_JOB_MS - 1000);
    await db
      .update(jobs)
      .set({ status: "running", lockedAt: staleAt })
      .where(eq(jobs.id, fixture.job.id));
    await db
      .update(forwardAttempts)
      .set({ status: "running", startedAt: staleAt })
      .where(eq(forwardAttempts.id, fixture.attempt.id));
    outboundFetch.mockResolvedValue(new Response("ok", { status: 200 }));

    expect(await runForwardOnce()).toBe(1);

    expect(outboundFetch).toHaveBeenCalledOnce();
    const [attempt] = await attemptsForDelivery(fixture.delivery.id);
    expect(attempt).toMatchObject({ status: "succeeded", responseStatus: 200 });
    expect(attempt?.startedAt?.getTime()).toBe(staleAt.getTime());
    const { job } = await storedAttemptAndJob(fixture);
    expect(job.status).toBe("done");
  });

  it("does not reclaim a fresh running job", async () => {
    const fixture = await createQueuedDeliveryFixture();
    const freshAt = new Date();
    await db
      .update(jobs)
      .set({ status: "running", lockedAt: freshAt })
      .where(eq(jobs.id, fixture.job.id));
    await db
      .update(forwardAttempts)
      .set({ status: "running", startedAt: freshAt })
      .where(eq(forwardAttempts.id, fixture.attempt.id));
    outboundFetch.mockResolvedValue(new Response("ok", { status: 200 }));

    expect(await runForwardOnce()).toBe(0);

    expect(outboundFetch).not.toHaveBeenCalled();
    const { attempt, job } = await storedAttemptAndJob(fixture);
    expect(attempt.status).toBe("running");
    expect(job.status).toBe("running");
  });

  it("marks replay roots and their retries with X-Webhook-Replay true", async () => {
    const fixture = await createQueuedDeliveryFixture();
    await db
      .update(forwardAttempts)
      .set({ trigger: "replay" })
      .where(eq(forwardAttempts.id, fixture.attempt.id));
    outboundFetch
      .mockResolvedValueOnce(new Response("Bad Gateway", { status: 502 }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));

    expect(await runForwardOnce()).toBe(1);
    const firstHeaders = new Headers(outboundFetch.mock.calls[0]?.[1]?.headers);
    expect(firstHeaders.get("x-webhook-replay")).toBe("true");
    expect(firstHeaders.get("x-webhook-attempt")).toBe("1");

    const attempts = await attemptsForDelivery(fixture.delivery.id);
    const retry = attempts[1];
    if (!retry) {
      throw new Error("Expected replay retry");
    }
    expect(retry).toMatchObject({
      trigger: "retry",
      chainId: fixture.attempt.id,
      attemptNumber: 2,
    });
    const retryJob = (await jobsForDelivery(fixture.delivery.id)).find(
      (job): boolean => job.attemptId === retry.id,
    );
    if (!retryJob) {
      throw new Error("Expected replay retry job");
    }
    await db
      .update(jobs)
      .set({ runAt: new Date(Date.now() - 1000) })
      .where(eq(jobs.id, retryJob.id));
    expect(await runForwardOnce()).toBe(1);
    const secondHeaders = new Headers(
      outboundFetch.mock.calls[1]?.[1]?.headers,
    );
    expect(secondHeaders.get("x-webhook-replay")).toBe("true");
    expect(secondHeaders.get("x-webhook-attempt")).toBe("2");
  });

  it("keeps attempt numbering monotonic when replay interleaves a retry chain", async () => {
    const fixture = await createQueuedDeliveryFixture();
    outboundFetch
      .mockResolvedValueOnce(new Response("bad", { status: 502 }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }))
      .mockResolvedValueOnce(new Response("bad", { status: 500 }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));

    expect(await runForwardOnce()).toBe(1);
    const rootId = fixture.attempt.id;
    const replayId = crypto.randomUUID();
    await db.insert(forwardAttempts).values({
      id: replayId,
      chainId: replayId,
      deliveryId: fixture.delivery.id,
      workspaceId: fixture.workspace.id,
      endpointId: fixture.endpoint.id,
      attemptNumber: 3,
      retryCount: 0,
      trigger: "replay",
      status: "pending",
    });
    await db.insert(jobs).values({
      attemptId: replayId,
      runAt: new Date(Date.now() - 1000),
    });

    expect(await runForwardOnce()).toBe(1);
    let attempts = await attemptsForDelivery(fixture.delivery.id);
    expect(attempts.map((attempt): number => attempt.attemptNumber)).toEqual([
      1, 2, 3,
    ]);
    expect(attempts[1]?.status).toBe("pending");
    expect(attempts[2]?.status).toBe("succeeded");

    const originalRetryJob = (await jobsForDelivery(fixture.delivery.id)).find(
      (job): boolean => job.attemptId === attempts[1]?.id,
    );
    if (!originalRetryJob) {
      throw new Error("Expected original retry job");
    }
    await db
      .update(jobs)
      .set({ runAt: new Date(Date.now() - 1000) })
      .where(eq(jobs.id, originalRetryJob.id));

    expect(await runForwardOnce()).toBe(1);
    attempts = await attemptsForDelivery(fixture.delivery.id);
    expect(attempts.map((attempt): number => attempt.attemptNumber)).toEqual([
      1, 2, 3, 4,
    ]);
    expect(attempts[3]).toMatchObject({
      attemptNumber: 4,
      retryCount: 2,
      trigger: "retry",
      status: "pending",
      chainId: rootId,
    });
    const interleavedRetryJob = (
      await jobsForDelivery(fixture.delivery.id)
    ).find((job): boolean => job.attemptId === attempts[3]?.id);
    if (!interleavedRetryJob) {
      throw new Error("Expected interleaved retry job");
    }
    await db
      .update(jobs)
      .set({ runAt: new Date(Date.now() - 1000) })
      .where(eq(jobs.id, interleavedRetryJob.id));

    expect(await runForwardOnce()).toBe(1);
    attempts = await attemptsForDelivery(fixture.delivery.id);
    expect(attempts[3]).toMatchObject({
      status: "succeeded",
      responseStatus: 200,
    });

    const replayHeaders = new Headers(
      outboundFetch.mock.calls[1]?.[1]?.headers,
    );
    expect(replayHeaders.get("x-webhook-attempt")).toBe("3");
    expect(replayHeaders.get("x-webhook-replay")).toBe("true");
    const retryHeaders = new Headers(outboundFetch.mock.calls[3]?.[1]?.headers);
    expect(retryHeaders.get("x-webhook-attempt")).toBe("4");
    expect(retryHeaders.get("x-webhook-replay")).toBe("false");
    const finalJobs = await jobsForDelivery(fixture.delivery.id);
    expect(finalJobs.every((job): boolean => job.status === "done")).toBe(true);
  });

  it("skips an overlapping tick while one is in flight", async () => {
    await createQueuedDeliveryFixture();
    const waiter = {
      entered: (): void => {},
      release: (): void => {},
    };
    const entered = new Promise<void>((resolve): void => {
      waiter.entered = resolve;
    });
    const gate = new Promise<void>((resolve): void => {
      waiter.release = resolve;
    });
    outboundFetch.mockImplementation(async (): Promise<Response> => {
      waiter.entered();
      await gate;
      return new Response("ok", { status: 200 });
    });

    const first = runForwardOnce();
    await entered;
    expect(await runForwardOnce()).toBe(0);
    waiter.release();
    expect(await first).toBe(1);
    expect(outboundFetch).toHaveBeenCalledOnce();
  });
});
