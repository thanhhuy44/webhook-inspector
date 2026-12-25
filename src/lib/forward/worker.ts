import { eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { deliveries, endpoints, forwardAttempts, jobs } from "@/db/schema";
import { env } from "@/env";
import { buildForwardHeaders } from "@/lib/forward/build-headers";
import {
  type ForwardSendResult,
  sendForwardRequest,
} from "@/lib/forward/execute";

interface ClaimedJobRow extends Record<string, unknown> {
  id: string;
  attempt_id: string;
}

let tickRunning = false;
let pollTimer: ReturnType<typeof setInterval> | null = null;

const markJobDone = async (
  jobId: string,
  lastError: string | null,
): Promise<void> => {
  await db
    .update(jobs)
    .set({ status: "done", lockedAt: null, lastError })
    .where(eq(jobs.id, jobId));
};

const failUnavailableAttempt = async (
  attemptId: string,
  jobId: string,
): Promise<void> => {
  await db.transaction(async (tx): Promise<void> => {
    await tx
      .update(forwardAttempts)
      .set({
        status: "failed",
        error: "endpoint_unavailable",
        finishedAt: new Date(),
      })
      .where(eq(forwardAttempts.id, attemptId));
    await tx
      .update(jobs)
      .set({
        status: "done",
        lockedAt: null,
        lastError: "endpoint_unavailable",
      })
      .where(eq(jobs.id, jobId));
  });
};

const recordSendFailure = async (
  attemptId: string,
  jobId: string,
  input: {
    error: string;
    responseStatus: number | null;
    responseSnippet: string | null;
    durationMs: number | null;
  },
): Promise<void> => {
  await db.transaction(async (tx): Promise<void> => {
    await tx
      .update(forwardAttempts)
      .set({
        status: "failed",
        error: input.error,
        responseStatus: input.responseStatus,
        responseSnippet: input.responseSnippet,
        durationMs: input.durationMs,
        finishedAt: new Date(),
      })
      .where(eq(forwardAttempts.id, attemptId));
    await tx
      .update(jobs)
      .set({
        status: "done",
        lockedAt: null,
        lastError: input.error,
      })
      .where(eq(jobs.id, jobId));
  });
};

const recordSuccess = async (
  attemptId: string,
  jobId: string,
  input: {
    responseStatus: number;
    responseSnippet: string;
    durationMs: number;
  },
): Promise<void> => {
  await db.transaction(async (tx): Promise<void> => {
    await tx
      .update(forwardAttempts)
      .set({
        status: "succeeded",
        error: null,
        responseStatus: input.responseStatus,
        responseSnippet: input.responseSnippet,
        durationMs: input.durationMs,
        finishedAt: new Date(),
      })
      .where(eq(forwardAttempts.id, attemptId));
    await tx
      .update(jobs)
      .set({ status: "done", lockedAt: null, lastError: null })
      .where(eq(jobs.id, jobId));
  });
};

const processJob = async (claimed: ClaimedJobRow): Promise<void> => {
  const [attempt] = await db
    .select()
    .from(forwardAttempts)
    .where(eq(forwardAttempts.id, claimed.attempt_id))
    .limit(1);

  if (!attempt) {
    await markJobDone(claimed.id, null);
    return;
  }

  const [delivery] = await db
    .select()
    .from(deliveries)
    .where(eq(deliveries.id, attempt.deliveryId))
    .limit(1);
  const [endpoint] = await db
    .select()
    .from(endpoints)
    .where(eq(endpoints.id, attempt.endpointId))
    .limit(1);

  if (!delivery || !endpoint) {
    await markJobDone(claimed.id, null);
    return;
  }

  if (!endpoint.active || endpoint.forwardUrl === null) {
    await failUnavailableAttempt(attempt.id, claimed.id);
    return;
  }

  if (attempt.status === "pending") {
    await db
      .update(forwardAttempts)
      .set({ status: "running", startedAt: new Date() })
      .where(eq(forwardAttempts.id, attempt.id));
  }

  const headers = buildForwardHeaders(delivery.headers, {
    deliveryId: delivery.id,
    attemptNumber: attempt.attemptNumber,
    replay: attempt.trigger === "replay",
  });

  let result: ForwardSendResult;
  try {
    result = await sendForwardRequest(
      endpoint.forwardUrl,
      headers,
      delivery.body,
    );
  } catch (error) {
    const errorName = error instanceof Error ? error.name : "UnknownError";
    await recordSendFailure(attempt.id, claimed.id, {
      error: "internal_error",
      responseStatus: null,
      responseSnippet: null,
      durationMs: null,
    });
    console.error(`[forward-worker] Request failed: ${errorName}`);
    return;
  }

  if (result.responseStatus >= 200 && result.responseStatus <= 299) {
    await recordSuccess(attempt.id, claimed.id, {
      responseStatus: result.responseStatus,
      responseSnippet: result.responseSnippet,
      durationMs: result.durationMs,
    });
    return;
  }

  await recordSendFailure(attempt.id, claimed.id, {
    error: `http_${result.responseStatus}`,
    responseStatus: result.responseStatus,
    responseSnippet: result.responseSnippet,
    durationMs: result.durationMs,
  });
};

export const runForwardOnce = async (): Promise<number> => {
  if (tickRunning) {
    return 0;
  }
  tickRunning = true;

  try {
    const claimed = await db.execute<ClaimedJobRow>(sql`
      update jobs
      set status = 'running', locked_at = now(), updated_at = now()
      where id in (
        select id
        from jobs
        where status = 'queued' and run_at <= now()
        order by run_at
        for update skip locked
        limit 5
      )
      returning id, attempt_id
    `);

    for (const claimedJob of claimed.rows) {
      try {
        await processJob(claimedJob);
      } catch (error) {
        const errorName = error instanceof Error ? error.name : "UnknownError";
        console.error(`[forward-worker] Job processing failed: ${errorName}`);
        try {
          await recordSendFailure(claimedJob.attempt_id, claimedJob.id, {
            error: "internal_error",
            responseStatus: null,
            responseSnippet: null,
            durationMs: null,
          });
        } catch {
          console.error("[forward-worker] Could not record job failure.");
        }
      }
    }

    return claimed.rows.length;
  } finally {
    tickRunning = false;
  }
};

export const stopForwardWorker = (): void => {
  if (pollTimer !== null) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
};

export const startForwardWorker = (): (() => void) => {
  if (pollTimer !== null) {
    return stopForwardWorker;
  }

  const tick = (): void => {
    void runForwardOnce().catch((): void => {
      console.error("[forward-worker] Tick failed.");
    });
  };

  pollTimer = setInterval(tick, env.WORKER_POLL_MS);
  tick();
  return stopForwardWorker;
};
