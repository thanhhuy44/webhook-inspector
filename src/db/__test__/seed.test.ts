// @vitest-environment node
import { and, eq, inArray } from "drizzle-orm";
import { Buffer } from "node:buffer";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { db } from "@/db";
import {
  deliveries,
  endpoints,
  forwardAttempts,
  jobs,
  user,
  workspaces,
} from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { verifySignature } from "@/lib/webhooks/signature";
import { resetTestDatabase } from "@/test/database";

describe("demo database seed", () => {
  beforeEach(resetTestDatabase);
  afterAll(async () => {
    await resetTestDatabase();
    await db.$client.end();
  });

  it("creates complete demo data, recomputes signatures and is idempotent", async () => {
    const firstLogs: string[] = [];
    const secondLogs: string[] = [];

    const first = await seedDatabase({
      email: "seed-demo@example.com",
      password: "seed-password-123",
      appUrl: "https://demo.example.test/",
      log: (line: string): void => {
        firstLogs.push(line);
      },
    });

    expect(first.created).toBe(true);
    expect(first.endpointSecrets).toHaveLength(2);

    const [demoUser] = await db
      .select()
      .from(user)
      .where(eq(user.email, "seed-demo@example.com"));
    expect(demoUser?.emailVerified).toBe(true);

    const allWorkspaces = await db.select().from(workspaces);
    expect(allWorkspaces).toHaveLength(1);
    expect(allWorkspaces[0]?.ownerUserId).toBe(demoUser?.id);

    const seededEndpoints = await db
      .select()
      .from(endpoints)
      .where(eq(endpoints.workspaceId, allWorkspaces[0]?.id ?? ""));
    expect(seededEndpoints).toHaveLength(2);
    const demoEndpoint = seededEndpoints.find(
      (endpoint): boolean => endpoint.name === "Demo endpoint",
    );
    const noForwardEndpoint = seededEndpoints.find(
      (endpoint): boolean => endpoint.name === "No forward target",
    );
    expect(demoEndpoint).toMatchObject({
      forwardUrl: "https://demo.example.test/demo/receiver",
      active: true,
    });
    expect(noForwardEndpoint).toMatchObject({
      forwardUrl: null,
      active: true,
    });
    if (!demoEndpoint || !noForwardEndpoint) {
      throw new Error("Seed did not create both endpoints");
    }
    expect(firstLogs.join("\n")).toContain(demoEndpoint.secret);
    expect(firstLogs.join("\n")).toContain(noForwardEndpoint.secret);

    const allDeliveries = await db.select().from(deliveries);
    expect(allDeliveries).toHaveLength(12);
    const demoDeliveries = allDeliveries.filter(
      (delivery): boolean => delivery.endpointId === demoEndpoint.id,
    );
    const noForwardDeliveries = allDeliveries.filter(
      (delivery): boolean => delivery.endpointId === noForwardEndpoint.id,
    );
    expect(demoDeliveries).toHaveLength(10);
    expect(noForwardDeliveries).toHaveLength(2);
    expect(allDeliveries.every((delivery): boolean => !delivery.isBinary)).toBe(
      true,
    );

    const statusCounts = demoDeliveries.reduce<Record<string, number>>(
      (counts: Record<string, number>, delivery): Record<string, number> => ({
        ...counts,
        [delivery.signatureStatus]: (counts[delivery.signatureStatus] ?? 0) + 1,
      }),
      {},
    );
    expect(statusCounts).toEqual({ valid: 7, invalid: 2, missing: 1 });
    expect(
      new Set(noForwardDeliveries.map((delivery) => delivery.signatureStatus))
        .size,
    ).toBeGreaterThan(1);

    const endpointSecrets = new Map<string, string>([
      [demoEndpoint.id, demoEndpoint.secret],
      [noForwardEndpoint.id, noForwardEndpoint.secret],
    ]);
    for (const delivery of allDeliveries) {
      const secret = endpointSecrets.get(delivery.endpointId);
      if (!secret) {
        throw new Error("Delivery references unknown endpoint");
      }
      expect(
        verifySignature(secret, delivery.body, delivery.signatureHeader),
      ).toBe(delivery.signatureStatus);
      expect(delivery.headers["content-type"]).toBe(delivery.contentType);
      expect(delivery.headers["user-agent"]).toBeTruthy();
      if (delivery.signatureStatus === "missing") {
        expect(delivery.headers["x-webhook-signature"]).toBeUndefined();
        expect(delivery.signatureHeader).toBeNull();
      } else {
        expect(delivery.headers["x-webhook-signature"]).toBe(
          delivery.signatureHeader,
        );
      }
    }

    const allAttempts = await db.select().from(forwardAttempts);
    expect(allAttempts).toHaveLength(11);
    expect(
      allAttempts.every(
        (attempt): boolean =>
          (attempt.status === "succeeded" || attempt.status === "failed") &&
          attempt.finishedAt instanceof Date,
      ),
    ).toBe(true);
    expect(await db.select().from(jobs)).toHaveLength(0);

    const demoAttempts = allAttempts.filter(
      (attempt): boolean => attempt.endpointId === demoEndpoint.id,
    );
    const retryDeliveryIds = demoDeliveries
      .filter(
        (delivery): boolean =>
          demoAttempts.filter(
            (attempt): boolean => attempt.deliveryId === delivery.id,
          ).length === 2,
      )
      .map((delivery): string => delivery.id);
    expect(retryDeliveryIds).toHaveLength(1);
    const chain = demoAttempts
      .filter((attempt): boolean => attempt.deliveryId === retryDeliveryIds[0])
      .sort((left, right): number => left.attemptNumber - right.attemptNumber);
    expect(chain[0]).toMatchObject({
      attemptNumber: 1,
      trigger: "initial",
      retryCount: 0,
      status: "failed",
      responseStatus: 502,
      error: "http_502",
    });
    expect(chain[1]).toMatchObject({
      attemptNumber: 2,
      trigger: "retry",
      retryCount: 1,
      status: "succeeded",
      responseStatus: 200,
      error: null,
    });

    const notFoundAttempt = demoAttempts.find(
      (attempt): boolean =>
        attempt.status === "failed" && attempt.responseStatus === 404,
    );
    expect(notFoundAttempt?.error).toBe("http_404");

    const retryDelivery = demoDeliveries.find(
      (delivery): boolean => delivery.id === retryDeliveryIds[0],
    );
    const firstDemoAttempts = demoAttempts.filter(
      (attempt): boolean => attempt.deliveryId !== retryDelivery?.id,
    );
    expect(firstDemoAttempts).toHaveLength(9);
    expect(
      firstDemoAttempts.every(
        (attempt): boolean =>
          attempt.trigger === "initial" && attempt.attemptNumber === 1,
      ),
    ).toBe(true);

    const second = await seedDatabase({
      email: "seed-demo@example.com",
      password: "seed-password-123",
      appUrl: "https://demo.example.test/",
      log: (line: string): void => {
        secondLogs.push(line);
      },
    });
    expect(second.created).toBe(false);
    expect(second.endpointSecrets).toEqual([]);
    expect(secondLogs.join("\n")).not.toContain(demoEndpoint.secret);
    expect(secondLogs.join("\n")).not.toContain(noForwardEndpoint.secret);
    expect(await db.select().from(user)).toHaveLength(1);
    expect(await db.select().from(endpoints)).toHaveLength(2);
    expect(await db.select().from(deliveries)).toHaveLength(12);
    expect(await db.select().from(forwardAttempts)).toHaveLength(11);
    expect(await db.select().from(jobs)).toHaveLength(0);

    expect(
      await db
        .select()
        .from(deliveries)
        .where(
          and(
            inArray(
              deliveries.id,
              demoDeliveries.map((delivery) => delivery.id),
            ),
            eq(deliveries.signatureStatus, "valid"),
          ),
        ),
    ).toHaveLength(7);
    expect(
      demoDeliveries.find(
        (delivery): boolean =>
          delivery.bodyText?.includes("legacy sender") === true,
      )?.contentType,
    ).toBe("text/plain");
    expect(Buffer.isBuffer(demoDeliveries[0]?.body)).toBe(true);
  });
});
