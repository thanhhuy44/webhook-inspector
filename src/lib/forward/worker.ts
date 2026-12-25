import { eq, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  deliveries,
  endpoints,
  type ForwardAttempt,
  forwardAttempts,
  jobs,
} from "@/db/schema";
import { env } from "@/env";
import { nextAttemptNumber } from "@/lib/endpoints/ids";
import { buildForwardHeaders } from "@/lib/forward/build-headers";
import {
  type ForwardSendResult,
  sendForwardRequest,
} from "@/lib/forward/execute";
import { calculateRetryDelayMs, shouldRetry } from "@/lib/forward/retry";
import { assertSafeForwardUrl, ForwardUrlError } from "@/lib/http/guard";

interface ClaimedJobRow extends Record<string, unknown> {
  id: string;
  attempt_id: string;
}

interface FailureDetails {
  error: string;
  responseStatus: number | null;
  responseSnippet: string | null;
  durationMs: number | null;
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

const recordTerminalFailure = async (
  attemptId: string,
  jobId: string,
  input: FailureDetails,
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

const recordRetryableFailure = async (
  attempt: ForwardAttempt,
  jobId: string,
  input: FailureDetails,
): Promise<void> => {
  const canRetry = shouldRetry(attempt.retryCount);
  const retryDelayMs = canRetry
    ? calculateRetryDelayMs(attempt.retryCount)
    : null;
  const now = new Date();

  await db.transaction(async (tx): Promise<void> => {
    await tx
      .select({ id: deliveries.id })
      .from(deliveries)
      .where(eq(deliveries.id, attempt.deliveryId))
      .for("update");

    await tx
      .update(forwardAttempts)
      .set({
        status: "failed",
        error: input.error,
        responseStatus: input.responseStatus,
        responseSnippet: input.responseSnippet,
        durationMs: input.durationMs,
        finishedAt: now,
      })
      .where(eq(forwardAttempts.id, attempt.id));

    await tx
      .update(jobs)
      .set({
        status: "done",
        lockedAt: null,
        lastError: input.error,
      })
      .where(eq(jobs.id, jobId));

    if (!canRetry || retryDelayMs === null) {
      return;
    }

    const [latest] = await tx
      .select({
        maxAttemptNumber: sql<
          number | null
        >`max(${forwardAttempts.attemptNumber})`,
      })
      .from(forwardAttempts)
      .where(eq(forwardAttempts.deliveryId, attempt.deliveryId));
    const attemptNumber = nextAttemptNumber(latest?.maxAttemptNumber ?? null);
    const nextAttemptId = crypto.randomUUID();
    const [nextAttempt] = await tx
      .insert(forwardAttempts)
      .values({
        id: nextAttemptId,
        chainId: attempt.chainId,
        deliveryId: attempt.deliveryId,
        workspaceId: attempt.workspaceId,
        endpointId: attempt.endpointId,
        attemptNumber,
        retryCount: attempt.retryCount + 1,
        trigger: "retry",
        status: "pending",
        createdAt: now,
      })
      .returning({ id: forwardAttempts.id });

    if (!nextAttempt) {
      throw new Error("Retry attempt insert did not return an id");
    }

    await tx.insert(jobs).values({
      attemptId: nextAttempt.id,
      runAt: new Date(now.getTime() + retryDelayMs),
    });
  });
};

const errorNameOf = (error: unknown): string | null => {
  if (error instanceof Error) {
    return error.name;
  }
  if (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    typeof error.name === "string"
  ) {
    return error.name;
  }
  return null;
};

const classifyTransportError = (error: unknown): string => {
  const name = errorNameOf(error);
  if (name === "TimeoutError" || name === "AbortError") {
    return "timeout";
  }
  const message =
    error instanceof Error
      ? error.message.trim()
      : typeof error === "string"
        ? error.trim()
        : "";
  const safeMessage = message.length > 0 ? message : "Unknown network error";
  return `network_error: ${safeMessage}`.slice(0, 500);
};

const isReplayChain = async (attempt: ForwardAttempt): Promise<boolean> => {
  const [root] = await db
    .select({ trigger: forwardAttempts.trigger })
    .from(forwardAttempts)
    .where(eq(forwardAttempts.id, attempt.chainId))
    .limit(1);
  return (root?.trigger ?? attempt.trigger) === "replay";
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

  const forwardUrl = endpoint.forwardUrl;
  if (!endpoint.active || forwardUrl === null) {
    await recordTerminalFailure(attempt.id, claimed.id, {
      error: "endpoint_unavailable",
      responseStatus: null,
      responseSnippet: null,
      durationMs: null,
    });
    return;
  }

  if (attempt.status === "pending") {
    await db
      .update(forwardAttempts)
      .set({ status: "running", startedAt: new Date() })
      .where(eq(forwardAttempts.id, attempt.id));
  }

  try {
    await assertSafeForwardUrl(forwardUrl);
  } catch (error) {
    if (error instanceof ForwardUrlError) {
      await recordTerminalFailure(attempt.id, claimed.id, {
        error: error.code,
        responseStatus: null,
        responseSnippet: null,
        durationMs: null,
      });
      return;
    }
    throw error;
  }

  const replay = await isReplayChain(attempt);
  const headers = buildForwardHeaders(delivery.headers, {
    deliveryId: delivery.id,
    attemptNumber: attempt.attemptNumber,
    replay,
  });

  let result: ForwardSendResult;
  try {
    result = await sendForwardRequest(forwardUrl, headers, delivery.body);
  } catch (error) {
    await recordRetryableFailure(attempt, claimed.id, {
      error: classifyTransportError(error),
      responseStatus: null,
      responseSnippet: null,
      durationMs: null,
    });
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

  if (result.responseStatus >= 500) {
    await recordRetryableFailure(attempt, claimed.id, {
      error: `http_${result.responseStatus}`,
      responseStatus: result.responseStatus,
      responseSnippet: result.responseSnippet,
      durationMs: result.durationMs,
    });
    return;
  }

  await recordTerminalFailure(attempt.id, claimed.id, {
    error: `http_${result.responseStatus}`,
    responseStatus: result.responseStatus,
    responseSnippet: result.responseSnippet,
    durationMs: result.durationMs,
  });
};

const reclaimStaleJobs = async (): Promise<void> => {
  await db.execute(sql`
    update jobs
    set status = 'queued', locked_at = null, updated_at = now()
    where status = 'running'
      and locked_at is not null
      and locked_at < now() - (${env.STALE_JOB_MS}::int * interval '1 millisecond')
  `);
};

export const runForwardOnce = async (): Promise<number> => {
  if (tickRunning) {
    return 0;
  }
  tickRunning = true;

  try {
    await reclaimStaleJobs();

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
        const errorName = errorNameOf(error) ?? "UnknownError";
        console.error(`[forward-worker] Job processing failed: ${errorName}`);
        try {
          await recordTerminalFailure(claimedJob.attempt_id, claimedJob.id, {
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
