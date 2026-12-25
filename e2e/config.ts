export const e2eBaseUrl = "http://127.0.0.1:3100";
export const e2eDatabaseUrl =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@127.0.0.1:55434/webhook_inspector_test";
export const e2eDemoEmail = "demo@webhook-inspector.local";
export const e2eDemoPassword = "demo-password-2027";
const e2eAuthSecret = "e2e-only-secret-at-least-thirty-two-characters";

export const createE2eEnv = (): Record<string, string> => {
  const base: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === "string") {
      base[key] = value;
    }
  }
  return {
    ...base,
    PORT: "3100",
    DATABASE_URL: e2eDatabaseUrl,
    TEST_DATABASE_URL: e2eDatabaseUrl,
    BETTER_AUTH_URL: e2eBaseUrl,
    APP_URL: e2eBaseUrl,
    BETTER_AUTH_SECRET: e2eAuthSecret,
    ALLOW_PRIVATE_FORWARD: "true",
    SEED_DEMO_EMAIL: e2eDemoEmail,
    SEED_DEMO_PASSWORD: e2eDemoPassword,
  };
};
