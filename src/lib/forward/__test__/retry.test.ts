// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  calculateRetryDelayMs,
  type RetryPolicy,
  shouldRetry,
} from "@/lib/forward/retry";

describe("retry policy", () => {
  const policy: RetryPolicy = {
    baseDelayMs: 5000,
    multiplier: 4,
    maxAttempts: 5,
  };

  it("calculates exact exponential backoff by retry count", () => {
    expect(calculateRetryDelayMs(0, policy)).toBe(5000);
    expect(calculateRetryDelayMs(1, policy)).toBe(20000);
    expect(calculateRetryDelayMs(2, policy)).toBe(80000);
    expect(calculateRetryDelayMs(3, policy)).toBe(320000);
    expect(calculateRetryDelayMs(4, policy)).toBe(1280000);
  });

  it("supports a custom base, multiplier and attempt cap", () => {
    const custom: RetryPolicy = {
      baseDelayMs: 100,
      multiplier: 2,
      maxAttempts: 3,
    };
    expect(calculateRetryDelayMs(0, custom)).toBe(100);
    expect(calculateRetryDelayMs(1, custom)).toBe(200);
    expect(calculateRetryDelayMs(2, custom)).toBe(400);
    expect(shouldRetry(0, custom)).toBe(true);
    expect(shouldRetry(1, custom)).toBe(true);
    expect(shouldRetry(2, custom)).toBe(false);
  });

  it("stops after the configured number of attempts including the initial one", () => {
    expect(policy.maxAttempts).toBe(5);
    expect(shouldRetry(0, policy)).toBe(true);
    expect(shouldRetry(1, policy)).toBe(true);
    expect(shouldRetry(2, policy)).toBe(true);
    expect(shouldRetry(3, policy)).toBe(true);
    expect(shouldRetry(4, policy)).toBe(false);
  });

  it("uses the environment defaults when policy is omitted", () => {
    expect(calculateRetryDelayMs(0)).toBe(5000);
    expect(calculateRetryDelayMs(1)).toBe(20000);
    expect(shouldRetry(3)).toBe(true);
    expect(shouldRetry(4)).toBe(false);
  });

  it.each([-1, 1.5, NaN])("rejects invalid retry count %s", (retryCount) => {
    expect(() => calculateRetryDelayMs(retryCount)).toThrow(RangeError);
    expect(() => shouldRetry(retryCount)).toThrow(RangeError);
  });
});
