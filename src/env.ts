import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

const positiveInteger = z.coerce.number().int().positive();

const serverSchema = z.object({
  DATABASE_URL: z.url(),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url().default("http://localhost:3000"),
  APP_URL: z.url(),
  PORT: positiveInteger.max(65535).default(3000),
  WORKER_POLL_MS: positiveInteger.default(1000),
  FORWARD_TIMEOUT_MS: positiveInteger.default(5000),
  RETRY_BASE_DELAY_MS: positiveInteger.default(5000),
  RETRY_MULTIPLIER: positiveInteger.default(4),
  RETRY_MAX_ATTEMPTS: positiveInteger.default(5),
  ALLOW_PRIVATE_FORWARD: z
    .enum(["true", "false"])
    .default("false")
    .transform((value: string): boolean => value === "true"),
  MAX_BODY_BYTES: positiveInteger.default(1048576),
  STALE_JOB_MS: positiveInteger.default(60000),
  SEED_DEMO_EMAIL: z.email().default("demo@webhook-inspector.local"),
  SEED_DEMO_PASSWORD: z.string().min(8).default("demo-password-2027"),
});

const clientSchema = z.object({
  VITE_APP_TITLE: z.string().min(1).optional(),
});

export type AppEnv = Readonly<
  z.infer<typeof serverSchema> & z.infer<typeof clientSchema>
>;

export const createAppEnv = (
  runtimeEnv: Record<string, string | undefined>,
  isServer: boolean = typeof window === "undefined",
): AppEnv =>
  createEnv({
    server: serverSchema.shape,
    clientPrefix: "VITE_",
    client: clientSchema.shape,
    runtimeEnv: {
      ...runtimeEnv,
      APP_URL:
        runtimeEnv.APP_URL ||
        runtimeEnv.BETTER_AUTH_URL ||
        "http://localhost:3000",
    },
    isServer,
    emptyStringAsUndefined: true,
    onValidationError: (): never => {
      throw new Error("Invalid environment variables");
    },
  });

export const env = createAppEnv(
  typeof window === "undefined" ? process.env : import.meta.env,
);
