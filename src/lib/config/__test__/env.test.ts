import { afterEach, describe, expect, it, vi } from "vitest";

import { createAppEnv } from "@/env";

const requiredEnvironment = {
  DATABASE_URL:
    "postgresql://postgres:postgres@localhost/webhook_inspector_test",
  BETTER_AUTH_SECRET: "test-only-secret-at-least-thirty-two-characters",
  BETTER_AUTH_URL: "http://localhost:3001",
};

describe("application environment", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uses the specified worker limits and falls back to the auth origin", () => {
    const config = createAppEnv(requiredEnvironment, true);

    expect(config).toMatchObject({
      APP_URL: "http://localhost:3001",
      WORKER_POLL_MS: 1000,
      FORWARD_TIMEOUT_MS: 5000,
      RETRY_BASE_DELAY_MS: 5000,
      RETRY_MULTIPLIER: 4,
      RETRY_MAX_ATTEMPTS: 5,
      ALLOW_PRIVATE_FORWARD: false,
      MAX_BODY_BYTES: 1048576,
      STALE_JOB_MS: 60000,
      SEED_DEMO_EMAIL: "demo@webhook-inspector.local",
      SEED_DEMO_PASSWORD: "demo-password-2027",
    });
  });

  it("parses overrides without treating the string false as true", () => {
    const config = createAppEnv(
      {
        ...requiredEnvironment,
        APP_URL: "https://hooks.example.com",
        WORKER_POLL_MS: "250",
        ALLOW_PRIVATE_FORWARD: "false",
      },
      true,
    );

    expect(config.APP_URL).toBe("https://hooks.example.com");
    expect(config.WORKER_POLL_MS).toBe(250);
    expect(config.ALLOW_PRIVATE_FORWARD).toBe(false);
  });

  it.each([
    { WORKER_POLL_MS: "0" },
    { FORWARD_TIMEOUT_MS: "-1" },
    { RETRY_MAX_ATTEMPTS: "1.5" },
    { MAX_BODY_BYTES: "unbounded" },
    { ALLOW_PRIVATE_FORWARD: "yes" },
    { DATABASE_URL: "not-a-url" },
    { BETTER_AUTH_SECRET: "" },
  ])("rejects invalid server configuration: %j", (override) => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect(() =>
      createAppEnv({ ...requiredEnvironment, ...override }, true),
    ).toThrow("Invalid environment variables");
  });

  it("prevents client access to server secrets", () => {
    const config = createAppEnv({ VITE_APP_TITLE: "Webhook Inspector" }, false);

    expect(config.VITE_APP_TITLE).toBe("Webhook Inspector");
    expect(() => config.BETTER_AUTH_SECRET).toThrow();
  });
});
