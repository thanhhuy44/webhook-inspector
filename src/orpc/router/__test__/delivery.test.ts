// @vitest-environment node
import { createRouterClient } from "@orpc/server";
import { and, eq } from "drizzle-orm";
import { Buffer } from "node:buffer";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { db } from "@/db";
import {
  deliveries,
  forwardAttempts,
  jobs,
  type NewDelivery,
  type NewForwardAttempt,
} from "@/db/schema";
import router from "@/orpc/router";
import { createAuthenticatedTestSession } from "@/test/auth";
import { resetTestDatabase } from "@/test/database";

const clientFor = (headers: Headers) =>
  createRouterClient(router, {
    context: () => ({ headers }),
  });

const insertDelivery = async (values: NewDelivery): Promise<string> => {
  const [row] = await db
    .insert(deliveries)
    .values(values)
    .returning({ id: deliveries.id });
  if (!row) {
    throw new Error("Delivery fixture was not created");
  }
  return row.id;
};

const insertAttempt = async (
  values: Omit<NewForwardAttempt, "id" | "chainId">,
): Promise<void> => {
  const id = crypto.randomUUID();
  await db.insert(forwardAttempts).values({ id, chainId: id, ...values });
};

describe("delivery P0 procedures", () => {
  beforeEach(resetTestDatabase);
  afterAll(async () => {
    await resetTestDatabase();
    await db.$client.end();
  });

  it("lists deliveries newest first with derived latest-attempt forward status", async () => {
    const session = await createAuthenticatedTestSession();
    const client = clientFor(session.headers);
    const endpoint = await client.endpoint.create({
      name: "Delivery endpoint",
      forwardUrl: "https://receiver.example.com/webhook",
    });
    const base = {
      endpointId: endpoint.id,
      workspaceId: session.workspace.id,
      headers: { "content-type": "application/json" },
      body: Buffer.from('{"ok":true}'),
      bodyText: '{"ok":true}',
      contentType: "application/json",
      bodySize: 11,
      signatureStatus: "valid" as const,
    };
    const newest = await insertDelivery({
      ...base,
      receivedAt: new Date("2026-12-24T12:00:03.000Z"),
      createdAt: new Date("2026-12-24T12:00:03.000Z"),
    });
    const middle = await insertDelivery({
      ...base,
      receivedAt: new Date("2026-12-24T12:00:02.000Z"),
      createdAt: new Date("2026-12-24T12:00:02.000Z"),
      signatureStatus: "invalid",
    });
    const oldest = await insertDelivery({
      ...base,
      receivedAt: new Date("2026-12-24T12:00:01.000Z"),
      createdAt: new Date("2026-12-24T12:00:01.000Z"),
      signatureStatus: "missing",
    });
    await insertAttempt({
      deliveryId: newest,
      endpointId: endpoint.id,
      workspaceId: session.workspace.id,
      attemptNumber: 1,
      retryCount: 0,
      trigger: "initial",
      status: "failed",
      responseStatus: 500,
      error: "http_500",
      finishedAt: new Date("2026-12-24T12:00:04.000Z"),
    });
    await insertAttempt({
      deliveryId: newest,
      endpointId: endpoint.id,
      workspaceId: session.workspace.id,
      attemptNumber: 2,
      retryCount: 1,
      trigger: "retry",
      status: "succeeded",
      responseStatus: 200,
      responseSnippet: '{"ok":true}',
      finishedAt: new Date("2026-12-24T12:00:05.000Z"),
    });
    await insertAttempt({
      deliveryId: middle,
      endpointId: endpoint.id,
      workspaceId: session.workspace.id,
      attemptNumber: 1,
      trigger: "initial",
      status: "failed",
      responseStatus: 404,
      error: "http_404",
      finishedAt: new Date("2026-12-24T12:00:06.000Z"),
    });

    const firstPage = await client.delivery.list({
      endpointId: endpoint.id,
      page: 1,
      limit: 2,
    });

    expect(firstPage.pagination).toEqual({ page: 1, limit: 2, total: 3 });
    expect(firstPage.data.map((item) => item.id)).toEqual([newest, middle]);
    expect(firstPage.data[0]).toMatchObject({
      forwardStatus: "succeeded",
      latestAttemptNumber: 2,
      latestResponseStatus: 200,
      signatureStatus: "valid",
    });
    expect(firstPage.data[1]).toMatchObject({
      forwardStatus: "failed",
      latestAttemptNumber: 1,
      latestResponseStatus: 404,
      signatureStatus: "invalid",
    });
    expect(firstPage.data[0]).not.toHaveProperty("secret");

    const secondPage = await client.delivery.list({
      endpointId: endpoint.id,
      page: 2,
      limit: 2,
    });
    expect(secondPage.data).toHaveLength(1);
    expect(secondPage.data[0]).toMatchObject({
      id: oldest,
      forwardStatus: "not_forwarded",
      latestAttemptNumber: null,
      latestResponseStatus: null,
      signatureStatus: "missing",
    });
  });

  it("gets the exact text body, headers, endpoint summary and ordered attempts", async () => {
    const session = await createAuthenticatedTestSession();
    const client = clientFor(session.headers);
    const endpoint = await client.endpoint.create({
      name: "Inspect delivery",
      forwardUrl: "https://receiver.example.com/inspect",
    });
    const body = '{\r\n  "event": "ping"\r\n}\n';
    const deliveryId = await insertDelivery({
      endpointId: endpoint.id,
      workspaceId: session.workspace.id,
      headers: {
        "content-type": "application/json",
        "x-webhook-signature": `sha256=${"a".repeat(64)}`,
        "x-custom": "first, second",
      },
      body: Buffer.from(body),
      bodyText: body,
      contentType: "application/json",
      bodySize: Buffer.byteLength(body),
      signatureStatus: "valid",
      signatureHeader: `sha256=${"a".repeat(64)}`,
      receivedAt: new Date("2026-12-24T11:00:00.000Z"),
    });
    await insertAttempt({
      deliveryId,
      endpointId: endpoint.id,
      workspaceId: session.workspace.id,
      attemptNumber: 2,
      retryCount: 1,
      trigger: "retry",
      status: "succeeded",
      responseStatus: 200,
      responseSnippet: "ok",
      durationMs: 15,
      startedAt: new Date("2026-12-24T11:00:02.000Z"),
      finishedAt: new Date("2026-12-24T11:00:02.015Z"),
    });
    await insertAttempt({
      deliveryId,
      endpointId: endpoint.id,
      workspaceId: session.workspace.id,
      attemptNumber: 1,
      retryCount: 0,
      trigger: "initial",
      status: "failed",
      responseStatus: 502,
      error: "http_502",
      durationMs: 20,
      startedAt: new Date("2026-12-24T11:00:01.000Z"),
      finishedAt: new Date("2026-12-24T11:00:01.020Z"),
    });

    const found = await client.delivery.get({ id: deliveryId });

    expect(found).toMatchObject({
      id: deliveryId,
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-webhook-signature": `sha256=${"a".repeat(64)}`,
        "x-custom": "first, second",
      },
      bodyText: body,
      isBinary: false,
      contentType: "application/json",
      bodySize: Buffer.byteLength(body),
      signatureStatus: "valid",
      receivedAt: "2026-12-24T11:00:00.000Z",
    });
    expect(found).not.toHaveProperty("bodyBase64");
    expect(found).not.toHaveProperty("secret");
    expect(found.endpoint).toEqual({
      id: endpoint.id,
      name: "Inspect delivery",
      slug: endpoint.slug,
      forwardUrl: "https://receiver.example.com/inspect",
      active: true,
    });
    expect("secret" in found.endpoint).toBe(false);
    expect(found.attempts.map((attempt) => attempt.attemptNumber)).toEqual([
      1, 2,
    ]);
    expect(found.attempts[0]).toMatchObject({
      trigger: "initial",
      status: "failed",
      responseStatus: 502,
      error: "http_502",
      durationMs: 20,
      finishedAt: "2026-12-24T11:00:01.020Z",
    });
    expect(found.attempts[1]).toMatchObject({
      trigger: "retry",
      status: "succeeded",
      responseStatus: 200,
      responseSnippet: "ok",
      durationMs: 15,
    });
  });

  it("returns base64 only for a binary delivery body", async () => {
    const session = await createAuthenticatedTestSession();
    const client = clientFor(session.headers);
    const endpoint = await client.endpoint.create({ name: "Binary target" });
    const body = Buffer.from([0x00, 0xff, 0xc3, 0x28, 0x0a]);
    const deliveryId = await insertDelivery({
      endpointId: endpoint.id,
      workspaceId: session.workspace.id,
      headers: { "content-type": "application/octet-stream" },
      body,
      bodyText: null,
      isBinary: true,
      contentType: "application/octet-stream",
      bodySize: body.byteLength,
      signatureStatus: "missing",
    });

    const found = await client.delivery.get({ id: deliveryId });

    expect(found.isBinary).toBe(true);
    expect(found.bodyText).toBeNull();
    expect(found.bodyBase64).toBe(body.toString("base64"));
    expect(found.attempts).toEqual([]);
  });

  it("creates a fresh replay chain with monotonic attempt numbers and queued jobs", async () => {
    const session = await createAuthenticatedTestSession();
    const client = clientFor(session.headers);
    const endpoint = await client.endpoint.create({
      name: "Replay target",
      forwardUrl: "https://receiver.example.com/replay",
    });
    const deliveryId = await insertDelivery({
      endpointId: endpoint.id,
      workspaceId: session.workspace.id,
      headers: { "content-type": "application/json" },
      body: Buffer.from('{"replay":true}'),
      bodyText: '{"replay":true}',
      contentType: "application/json",
      bodySize: 15,
      signatureStatus: "valid",
    });
    await insertAttempt({
      deliveryId,
      endpointId: endpoint.id,
      workspaceId: session.workspace.id,
      attemptNumber: 1,
      retryCount: 0,
      trigger: "initial",
      status: "failed",
      responseStatus: 404,
      error: "http_404",
      finishedAt: new Date("2026-12-24T10:00:00.000Z"),
    });

    const firstReplay = await client.delivery.replay({ deliveryId });
    const secondReplay = await client.delivery.replay({ deliveryId });

    expect(firstReplay.attemptNumber).toBe(2);
    expect(secondReplay.attemptNumber).toBe(3);
    expect(firstReplay.attemptId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    const replayAttempts = await db
      .select()
      .from(forwardAttempts)
      .where(
        and(
          eq(forwardAttempts.deliveryId, deliveryId),
          eq(forwardAttempts.trigger, "replay"),
        ),
      );
    expect(replayAttempts).toHaveLength(2);
    expect(
      replayAttempts
        .map((attempt) => ({
          number: attempt.attemptNumber,
          retryCount: attempt.retryCount,
          status: attempt.status,
        }))
        .sort((a, b) => a.number - b.number),
    ).toEqual([
      { number: 2, retryCount: 0, status: "pending" },
      { number: 3, retryCount: 0, status: "pending" },
    ]);
    const queuedJobs = await db
      .select()
      .from(jobs)
      .where(eq(jobs.status, "queued"));
    expect(queuedJobs).toHaveLength(2);
    expect(queuedJobs.every((job) => job.runAt instanceof Date)).toBe(true);
    expect(
      queuedJobs.every(
        (job) =>
          job.attemptId === firstReplay.attemptId ||
          job.attemptId === secondReplay.attemptId,
      ),
    ).toBe(true);
  });
});
