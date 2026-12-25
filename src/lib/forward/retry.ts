import { env } from "@/env";

export interface RetryPolicy {
  baseDelayMs: number;
  multiplier: number;
  maxAttempts: number;
}

export const getDefaultRetryPolicy = (): RetryPolicy => ({
  baseDelayMs: env.RETRY_BASE_DELAY_MS,
  multiplier: env.RETRY_MULTIPLIER,
  maxAttempts: env.RETRY_MAX_ATTEMPTS,
});

const assertRetryCount = (retryCount: number): void => {
  if (!Number.isInteger(retryCount) || retryCount < 0) {
    throw new RangeError("retryCount must be a non-negative integer");
  }
};

export const calculateRetryDelayMs = (
  retryCount: number,
  policy: RetryPolicy = getDefaultRetryPolicy(),
): number => {
  assertRetryCount(retryCount);
  return policy.baseDelayMs * policy.multiplier ** retryCount;
};

export const shouldRetry = (
  retryCount: number,
  policy: RetryPolicy = getDefaultRetryPolicy(),
): boolean => {
  assertRetryCount(retryCount);
  return retryCount + 1 < policy.maxAttempts;
};
