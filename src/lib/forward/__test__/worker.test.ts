// @vitest-environment node
import { and, eq, sql } from "drizzle-orm";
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
import { forwardAttempts, jobs } from "@/db/schema";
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

describe("forward worker P0", () => {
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
    expect(url).toBe("https://receiver.example.com/webhooks");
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
});
