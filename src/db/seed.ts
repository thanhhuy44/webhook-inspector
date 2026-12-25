import { eq } from "drizzle-orm";
import { Buffer } from "node:buffer";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { db } from "@/db";
import {
  deliveries,
  endpoints,
  forwardAttempts,
  type NewForwardAttempt,
  user,
} from "@/db/schema";
import { env } from "@/env";
import { auth } from "@/lib/auth";
import { generateSecret, generateSlug } from "@/lib/endpoints/ids";
import { signPayload } from "@/lib/webhooks/signature";
import { getOrCreateWorkspace } from "@/lib/workspaces";

export interface SeedEndpointSecret {
  name: string;
  secret: string;
}

export interface SeedResult {
  created: boolean;
  endpointSecrets: SeedEndpointSecret[];
}

export interface SeedOptions {
  email?: string;
  password?: string;
  appUrl?: string;
  log?: (line: string) => void;
}

type SeedSignatureStatus = "valid" | "invalid" | "missing";
type SeedOutcome = "succeeded" | "retry_chain" | "not_found" | "not_forwarded";

interface SeedDeliverySpec {
  body: string;
  contentType: string;
  signature: SeedSignatureStatus;
  receivedAt: Date;
  outcome: SeedOutcome;
  durationMs?: number;
  userAgent?: string;
  customHeaders?: Record<string, string>;
}

const SUCCESS_SNIPPET = '{"ok":true,"received":true}';

const addMilliseconds = (date: Date, milliseconds: number): Date =>
  new Date(date.getTime() + milliseconds);

const buildDemoSpecs = (nowMs: number): SeedDeliverySpec[] => {
  const hoursAgo = (hours: number): Date =>
    new Date(nowMs - hours * 60 * 60 * 1000);

  return [
    {
      body: '{"event":"order.created","id":"ord_1001","amount":4200,"currency":"USD"}',
      contentType: "application/json",
      signature: "valid",
      receivedAt: hoursAgo(23),
      outcome: "succeeded",
      durationMs: 42,
      customHeaders: { "x-region": "us-east-1" },
    },
    {
      body: '{"event":"payment.succeeded","id":"pay_2002","amount":1999}',
      contentType: "application/json",
      signature: "valid",
      receivedAt: hoursAgo(21),
      outcome: "retry_chain",
      durationMs: 28,
      customHeaders: { "x-region": "eu-west-1" },
    },
    {
      body: '{"event":"order.failed","id":"ord_1003","reason":"missing_address"}',
      contentType: "application/json",
      signature: "valid",
      receivedAt: hoursAgo(19),
      outcome: "not_found",
      durationMs: 18,
    },
    {
      body: '{"event":"customer.created","id":"cus_1004","email":"buyer@example.com"}',
      contentType: "application/json",
      signature: "valid",
      receivedAt: hoursAgo(17),
      outcome: "succeeded",
      durationMs: 37,
      customHeaders: { "x-region": "ap-southeast-2" },
    },
    {
      body: '{"event":"subscription.updated","id":"sub_1005","plan":"pro"}',
      contentType: "application/json",
      signature: "valid",
      receivedAt: hoursAgo(15),
      outcome: "succeeded",
      durationMs: 44,
    },
    {
      body: '{"event":"invoice.paid","id":"inv_1006","amount":9900}',
      contentType: "application/json",
      signature: "valid",
      receivedAt: hoursAgo(13),
      outcome: "succeeded",
      durationMs: 31,
    },
    {
      body: "legacy sender notification\nstatus=ok\n",
      contentType: "text/plain",
      signature: "valid",
      receivedAt: hoursAgo(11),
      outcome: "succeeded",
      durationMs: 51,
      userAgent: "legacy-sender/0.9",
      customHeaders: { "x-legacy": "true" },
    },
    {
      body: '{"event":"order.shipped","id":"ord_1007","carrier":"demo-post"}',
      contentType: "application/json",
      signature: "invalid",
      receivedAt: hoursAgo(9),
      outcome: "succeeded",
      durationMs: 39,
    },
    {
      body: '{"event":"refund.created","id":"ref_1008","amount":1200}',
      contentType: "application/json",
      signature: "invalid",
      receivedAt: hoursAgo(7),
      outcome: "succeeded",
      durationMs: 33,
    },
    {
      body: '{"event":"ping","id":"ping_1009"}',
      contentType: "application/json",
      signature: "missing",
      receivedAt: hoursAgo(5),
      outcome: "succeeded",
      durationMs: 27,
    },
  ];
};

const buildNoForwardSpecs = (nowMs: number): SeedDeliverySpec[] => {
  const hoursAgo = (hours: number): Date =>
    new Date(nowMs - hours * 60 * 60 * 1000);

  return [
    {
      body: '{"event":"report.ready","id":"rep_2001"}',
      contentType: "application/json",
      signature: "valid",
      receivedAt: hoursAgo(4),
      outcome: "not_forwarded",
      customHeaders: { "x-report": "weekly" },
    },
    {
      body: "Manual replay candidate\nready=true\n",
      contentType: "text/plain",
      signature: "missing",
      receivedAt: hoursAgo(2),
      outcome: "not_forwarded",
    },
  ];
};

const hasExistingDemoUser = async (email: string): Promise<boolean> => {
  const [existing] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);
  return Boolean(existing);
};

export const seedDatabase = async (
  options: SeedOptions = {},
): Promise<SeedResult> => {
  const email = options.email ?? env.SEED_DEMO_EMAIL;
  const password = options.password ?? env.SEED_DEMO_PASSWORD;
  const appUrl = (options.appUrl ?? env.APP_URL).replace(/\/+$/, "");
  const log = options.log ?? console.log;

  if (await hasExistingDemoUser(email)) {
    log("Demo data already exists; seed skipped.");
    return { created: false, endpointSecrets: [] };
  }

  const signup = await auth.api.signUpEmail({
    body: { email, password, name: "Demo User" },
  });
  const userId = signup.user.id;

  try {
    await db
      .update(user)
      .set({ emailVerified: true })
      .where(eq(user.id, userId));
    const workspace = await getOrCreateWorkspace(userId);

    const nowMs = Date.now();
    const demoSecrets: SeedEndpointSecret[] = [];

    await db.transaction(async (tx): Promise<void> => {
      const [demoEndpoint] = await tx
        .insert(endpoints)
        .values({
          workspaceId: workspace.id,
          name: "Demo endpoint",
          slug: generateSlug(),
          secret: generateSecret(),
          forwardUrl: `${appUrl}/demo/receiver`,
          active: true,
        })
        .returning();
      const [noForwardEndpoint] = await tx
        .insert(endpoints)
        .values({
          workspaceId: workspace.id,
          name: "No forward target",
          slug: generateSlug(),
          secret: generateSecret(),
          forwardUrl: null,
          active: true,
        })
        .returning();

      if (!demoEndpoint || !noForwardEndpoint) {
        throw new Error("Seed endpoints were not created");
      }
      demoSecrets.push(
        { name: demoEndpoint.name, secret: demoEndpoint.secret },
        { name: noForwardEndpoint.name, secret: noForwardEndpoint.secret },
      );

      const attempts: NewForwardAttempt[] = [];

      const insertSeedDeliveries = async (
        endpointId: string,
        endpointSecret: string,
        specs: SeedDeliverySpec[],
      ): Promise<void> => {
        for (let index = 0; index < specs.length; index += 1) {
          const spec = specs[index];
          if (!spec) {
            continue;
          }
          const bodyBytes = Buffer.from(spec.body, "utf8");
          const signatureHeader =
            spec.signature === "valid"
              ? signPayload(endpointSecret, bodyBytes)
              : spec.signature === "invalid"
                ? `sha256=${"0".repeat(64)}`
                : null;
          const headers: Record<string, string> = {
            "content-type": spec.contentType,
            "user-agent": spec.userAgent ?? "demo-sender/1.0",
            "x-event-id": `evt_demo_${index + 1}`,
            "x-seed-source": "webhook-inspector-demo",
            ...spec.customHeaders,
            ...(signatureHeader
              ? { "x-webhook-signature": signatureHeader }
              : {}),
          };

          const [delivery] = await tx
            .insert(deliveries)
            .values({
              endpointId,
              workspaceId: workspace.id,
              method: "POST",
              headers,
              body: bodyBytes,
              bodyText: spec.body,
              isBinary: false,
              contentType: spec.contentType,
              bodySize: bodyBytes.byteLength,
              signatureStatus: spec.signature,
              signatureHeader,
              receivedAt: spec.receivedAt,
              createdAt: spec.receivedAt,
            })
            .returning({ id: deliveries.id });
          if (!delivery) {
            throw new Error("Seed delivery was not created");
          }

          if (spec.outcome === "not_forwarded") {
            continue;
          }

          const initialStartedAt = addMilliseconds(spec.receivedAt, 100);
          if (spec.outcome === "retry_chain") {
            const firstDuration = 35;
            const firstFinishedAt = addMilliseconds(
              initialStartedAt,
              firstDuration,
            );
            const rootAttemptId = crypto.randomUUID();
            attempts.push({
              id: rootAttemptId,
              chainId: rootAttemptId,
              deliveryId: delivery.id,
              workspaceId: workspace.id,
              endpointId,
              attemptNumber: 1,
              retryCount: 0,
              trigger: "initial",
              status: "failed",
              responseStatus: 502,
              responseSnippet: "Bad Gateway",
              error: "http_502",
              durationMs: firstDuration,
              createdAt: spec.receivedAt,
              startedAt: initialStartedAt,
              finishedAt: firstFinishedAt,
            });

            const retryStartedAt = addMilliseconds(firstFinishedAt, 5000);
            const retryDuration = spec.durationMs ?? 28;
            attempts.push({
              id: crypto.randomUUID(),
              chainId: rootAttemptId,
              deliveryId: delivery.id,
              workspaceId: workspace.id,
              endpointId,
              attemptNumber: 2,
              retryCount: 1,
              trigger: "retry",
              status: "succeeded",
              responseStatus: 200,
              responseSnippet: SUCCESS_SNIPPET,
              error: null,
              durationMs: retryDuration,
              createdAt: firstFinishedAt,
              startedAt: retryStartedAt,
              finishedAt: addMilliseconds(retryStartedAt, retryDuration),
            });
            continue;
          }

          if (spec.outcome === "not_found") {
            const notFoundDuration = spec.durationMs ?? 18;
            const attemptId = crypto.randomUUID();
            attempts.push({
              id: attemptId,
              chainId: attemptId,
              deliveryId: delivery.id,
              workspaceId: workspace.id,
              endpointId,
              attemptNumber: 1,
              retryCount: 0,
              trigger: "initial",
              status: "failed",
              responseStatus: 404,
              responseSnippet: "Not Found",
              error: "http_404",
              durationMs: notFoundDuration,
              createdAt: spec.receivedAt,
              startedAt: initialStartedAt,
              finishedAt: addMilliseconds(initialStartedAt, notFoundDuration),
            });
            continue;
          }

          const successDuration = spec.durationMs ?? 42;
          const attemptId = crypto.randomUUID();
          attempts.push({
            id: attemptId,
            chainId: attemptId,
            deliveryId: delivery.id,
            workspaceId: workspace.id,
            endpointId,
            attemptNumber: 1,
            retryCount: 0,
            trigger: "initial",
            status: "succeeded",
            responseStatus: 200,
            responseSnippet: SUCCESS_SNIPPET,
            error: null,
            durationMs: successDuration,
            createdAt: spec.receivedAt,
            startedAt: initialStartedAt,
            finishedAt: addMilliseconds(initialStartedAt, successDuration),
          });
        }
      };

      await insertSeedDeliveries(
        demoEndpoint.id,
        demoEndpoint.secret,
        buildDemoSpecs(nowMs),
      );
      await insertSeedDeliveries(
        noForwardEndpoint.id,
        noForwardEndpoint.secret,
        buildNoForwardSpecs(nowMs),
      );

      if (attempts.length > 0) {
        await tx.insert(forwardAttempts).values(attempts);
      }
    });

    log(`Demo login: ${email}`);
    for (const seededSecret of demoSecrets) {
      log(`${seededSecret.name} secret: ${seededSecret.secret}`);
    }
    log("Seed complete: 2 endpoints, 12 deliveries, 11 attempts.");

    return { created: true, endpointSecrets: demoSecrets };
  } catch (error) {
    await db.delete(user).where(eq(user.id, userId));
    throw error;
  }
};

const isDirectEntry =
  process.argv[1] !== undefined &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isDirectEntry) {
  try {
    await seedDatabase();
  } catch (error) {
    console.error(
      `Seed failed: ${error instanceof Error ? error.name : "UnknownError"}`,
    );
    process.exitCode = 1;
  } finally {
    await db.$client.end();
  }
}
