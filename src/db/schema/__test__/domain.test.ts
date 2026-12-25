// @vitest-environment node
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { db } from "@/db";
import {
  deliveries,
  type Delivery,
  endpoints,
  type ForwardAttempt,
  forwardAttempts,
  type ForwardJob,
  jobs,
} from "@/db/schema";
import { resetTestDatabase } from "@/test/database";
import { createEndpointFixture, type EndpointFixture } from "@/test/fixtures";

const rawBody = Buffer.from([0x00, 0xff, 0xc3, 0x28, 0x0a]);

interface DeliveryFixture extends EndpointFixture {
  delivery: Delivery;
  attempt: ForwardAttempt;
  job: ForwardJob;
}

const createDeliveryFixture = async (): Promise<DeliveryFixture> => {
  const fixture = await createEndpointFixture();
  const [delivery] = await db
    .insert(deliveries)
    .values({
      workspaceId: fixture.workspace.id,
      endpointId: fixture.endpoint.id,
      headers: { "content-type": "application/octet-stream" },
      body: rawBody,
      bodyText: null,
      isBinary: true,
      contentType: "application/octet-stream",
      bodySize: 5,
      signatureStatus: "missing",
    })
    .returning();
  const attemptId = crypto.randomUUID();
  const [attempt] = await db
    .insert(forwardAttempts)
    .values({
      id: attemptId,
      chainId: attemptId,
      workspaceId: fixture.workspace.id,
      endpointId: fixture.endpoint.id,
      deliveryId: delivery.id,
      attemptNumber: 1,
      trigger: "initial",
      status: "pending",
    })
    .returning();
  const [job] = await db
    .insert(jobs)
    .values({ attemptId: attempt.id })
    .returning();

  return { ...fixture, delivery, attempt, job };
};

describe("webhook domain schema", () => {
  beforeEach(resetTestDatabase);
  afterAll(async () => {
    await resetTestDatabase();
    await db.$client.end();
  });

  it("round-trips exact binary bytes and the initial queue state", async () => {
    const fixture = await createDeliveryFixture();
    const [stored] = await db
      .select()
      .from(deliveries)
      .where(eq(deliveries.id, fixture.delivery.id));

    expect(Buffer.isBuffer(stored.body)).toBe(true);
    expect(stored.body).toEqual(rawBody);
    expect(stored.headers).toEqual({
      "content-type": "application/octet-stream",
    });
    expect(stored).toMatchObject({
      method: "POST",
      isBinary: true,
      bodyText: null,
      bodySize: 5,
      signatureStatus: "missing",
    });
    expect(fixture.endpoint.active).toBe(true);
    expect(fixture.attempt.retryCount).toBe(0);
    expect(fixture.job.status).toBe("queued");
    expect(fixture.job.runAt).toBeInstanceOf(Date);
  });

  it("enforces globally unique ingest slugs", async () => {
    const { endpoint } = await createEndpointFixture();

    await expect(
      db.insert(endpoints).values({
        workspaceId: endpoint.workspaceId,
        name: "Duplicate slug",
        slug: endpoint.slug,
        secret: endpoint.secret,
      }),
    ).rejects.toThrow();
  });

  it("enforces unique attempt numbers within each delivery", async () => {
    const fixture = await createDeliveryFixture();

    await expect(
      db.insert(forwardAttempts).values({
        id: crypto.randomUUID(),
        chainId: crypto.randomUUID(),
        workspaceId: fixture.workspace.id,
        endpointId: fixture.endpoint.id,
        deliveryId: fixture.delivery.id,
        attemptNumber: 1,
        trigger: "replay",
        status: "pending",
      }),
    ).rejects.toThrow();
  });

  it("allows only one durable job for an attempt", async () => {
    const fixture = await createDeliveryFixture();

    await expect(
      db.insert(jobs).values({ attemptId: fixture.attempt.id }),
    ).rejects.toThrow();
  });

  it("cascades delivery, attempt and job data when an endpoint is deleted", async () => {
    const fixture = await createDeliveryFixture();

    await db.delete(endpoints).where(eq(endpoints.id, fixture.endpoint.id));

    expect(await db.select().from(deliveries)).toHaveLength(0);
    expect(await db.select().from(forwardAttempts)).toHaveLength(0);
    expect(await db.select().from(jobs)).toHaveLength(0);
  });

  it("creates the requested composite indexes in PostgreSQL", async () => {
    const result = await db.execute<{
      indexname: string;
      indexdef: string;
    }>(sql`
      select indexname, indexdef from pg_indexes
      where schemaname = 'public'
    `);
    const indexes = Object.fromEntries(
      result.rows.map((row) => [row.indexname, row.indexdef]),
    );

    expect(indexes.endpoints_workspace_created_idx).toContain(
      "(workspace_id, created_at DESC",
    );
    expect(indexes.deliveries_endpoint_received_idx).toContain(
      "(endpoint_id, received_at DESC",
    );
    expect(indexes.deliveries_workspace_received_idx).toContain(
      "(workspace_id, received_at DESC",
    );
    expect(indexes.attempts_workspace_status_idx).toContain(
      "(workspace_id, status)",
    );
    expect(indexes.attempts_delivery_number_idx).toContain(
      "(delivery_id, attempt_number)",
    );
    expect(indexes.jobs_status_run_at_idx).toContain("(status, run_at)");
  });
});
