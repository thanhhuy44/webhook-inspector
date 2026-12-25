// @vitest-environment node
import { createRouterClient } from "@orpc/server";
import { eq } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { db } from "@/db";
import { deliveries, endpoints, forwardAttempts, jobs } from "@/db/schema";
import { handleIngest } from "@/lib/ingest/handler";
import { signPayload } from "@/lib/webhooks/signature";
import router from "@/orpc/router";
import { createAuthenticatedTestSession } from "@/test/auth";
import { resetTestDatabase } from "@/test/database";

const clientFor = (headers: Headers) =>
  createRouterClient(router, {
    context: () => ({ headers }),
  });

describe("endpoint procedures", () => {
  beforeEach(resetTestDatabase);
  afterEach(() => {
    vi.restoreAllMocks();
  });
  afterAll(async () => {
    await resetTestDatabase();
    await db.$client.end();
  });

  it("creates a workspace endpoint with an unguessable slug, secret and ingest path", async () => {
    const session = await createAuthenticatedTestSession();
    const client = clientFor(session.headers);

    const created = await client.endpoint.create({
      name: "  Orders webhook  ",
      forwardUrl: "https://receiver.example.com/orders",
    });

    expect(created.name).toBe("Orders webhook");
    expect(created.slug).toMatch(/^[A-Za-z0-9]{24}$/);
    expect(created.secret).toMatch(/^whsec_[A-Za-z0-9_-]{43}$/);
    expect(created.secret).toHaveLength(49);
    expect(created.ingestPath).toBe(`/hooks/${created.slug}`);
    expect(created.forwardUrl).toBe("https://receiver.example.com/orders");
    expect(created.active).toBe(true);
    expect(created.deliveryCount).toBe(0);
    expect(created.attemptCount).toBe(0);
    expect(new Date(created.createdAt).toISOString()).toBe(created.createdAt);
    expect("workspaceId" in created).toBe(false);

    const [stored] = await db
      .select()
      .from(endpoints)
      .where(eq(endpoints.id, created.id));
    expect(stored).toMatchObject({
      workspaceId: session.workspace.id,
      slug: created.slug,
      secret: created.secret,
      active: true,
    });
  });

  it("lists only paginated endpoint summaries without secrets", async () => {
    const session = await createAuthenticatedTestSession();
    const client = clientFor(session.headers);
    const first = await client.endpoint.create({ name: "First endpoint" });
    const second = await client.endpoint.create({
      name: "Second endpoint",
      forwardUrl: "http://localhost:9000/hook",
    });

    const page = await client.endpoint.list({ page: 1, limit: 1 });

    expect(page.pagination).toEqual({ page: 1, limit: 1, total: 2 });
    expect(page.data).toHaveLength(1);
    expect("secret" in (page.data[0] ?? {})).toBe(false);
    expect(
      page.data[0]?.id === first.id || page.data[0]?.id === second.id,
    ).toBe(true);

    const fullPage = await client.endpoint.list({ page: 1, limit: 20 });
    expect(fullPage.data.map((item) => item.id).sort()).toEqual(
      [first.id, second.id].sort(),
    );
    expect(fullPage.data.every((item) => !("secret" in item))).toBe(true);
    expect(fullPage.data.find((item) => item.id === second.id)).toMatchObject({
      name: "Second endpoint",
      forwardUrl: "http://localhost:9000/hook",
      active: true,
    });
  });

  it("gets one workspace endpoint with its secret and ingest metadata", async () => {
    const session = await createAuthenticatedTestSession();
    const client = clientFor(session.headers);
    const created = await client.endpoint.create({ name: "Inspect me" });

    const found = await client.endpoint.get({ id: created.id });

    expect(found).toMatchObject({
      id: created.id,
      name: "Inspect me",
      slug: created.slug,
      secret: created.secret,
      ingestPath: `/hooks/${created.slug}`,
      deliveryCount: 0,
      attemptCount: 0,
      active: true,
      forwardUrl: null,
    });
  });

  it("updates only supplied fields and preserves the ingest URL and signing secret", async () => {
    const session = await createAuthenticatedTestSession();
    const client = clientFor(session.headers);
    const created = await client.endpoint.create({
      name: "Original",
      forwardUrl: "https://example.com/original",
    });

    const updated = await client.endpoint.update({
      id: created.id,
      name: "  Renamed  ",
      forwardUrl: null,
      active: false,
    });
    expect(updated).toMatchObject({
      id: created.id,
      name: "Renamed",
      forwardUrl: null,
      active: false,
      slug: created.slug,
      secret: created.secret,
      ingestPath: created.ingestPath,
    });
    expect(Date.parse(updated.updatedAt)).toBeGreaterThanOrEqual(
      Date.parse(created.updatedAt),
    );

    await client.endpoint.update({
      id: created.id,
      forwardUrl: "https://example.com/new-target",
    });
    const found = await client.endpoint.get({ id: created.id });
    expect(found).toMatchObject({
      name: "Renamed",
      active: false,
      forwardUrl: "https://example.com/new-target",
      secret: created.secret,
    });
  });

  it("rotates the secret for new ingests without rewriting stored verdicts or logging secrets", async () => {
    const session = await createAuthenticatedTestSession();
    const client = clientFor(session.headers);
    const created = await client.endpoint.create({ name: "Rotate me" });
    const body = Buffer.from('{"event":"rotate"}');
    const ingestWith = (secret: string): Promise<Response> =>
      handleIngest(
        new Request(`http://localhost${created.ingestPath}`, {
          method: "POST",
          body,
          headers: { "x-webhook-signature": signPayload(secret, body) },
        }),
        created.slug,
      );
    await ingestWith(created.secret);
    const log = vi.spyOn(console, "log");
    const warn = vi.spyOn(console, "warn");
    const error = vi.spyOn(console, "error");

    const rotated = await client.endpoint.rotateSecret({ id: created.id });
    expect(rotated.secret).toMatch(/^whsec_[A-Za-z0-9_-]{43}$/);
    expect(rotated.secret).not.toBe(created.secret);
    expect(rotated.slug).toBe(created.slug);
    expect((await ingestWith(created.secret)).status).toBe(202);
    expect((await ingestWith(rotated.secret)).status).toBe(202);
    const stored = await db
      .select()
      .from(deliveries)
      .where(eq(deliveries.endpointId, created.id))
      .orderBy(deliveries.receivedAt);
    expect(stored.map((row) => row.signatureStatus)).toEqual([
      "valid",
      "invalid",
      "valid",
    ]);
    expect((await client.endpoint.get({ id: created.id })).secret).toBe(
      rotated.secret,
    );
    expect(JSON.stringify((await client.endpoint.list({})).data)).not.toContain(
      rotated.secret,
    );
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it("deletes the endpoint and cascades its deliveries, attempts and queued jobs", async () => {
    const session = await createAuthenticatedTestSession();
    const client = clientFor(session.headers);
    const created = await client.endpoint.create({
      name: "Cascade",
      forwardUrl: "https://example.com/hook",
    });
    await handleIngest(
      new Request(`http://localhost${created.ingestPath}`, {
        method: "POST",
        body: "keep the exact bytes",
      }),
      created.slug,
    );
    expect(await db.select().from(jobs)).toHaveLength(1);

    expect(await client.endpoint.delete({ id: created.id })).toEqual({
      success: true,
    });
    expect(await db.select().from(endpoints)).toHaveLength(0);
    expect(await db.select().from(deliveries)).toHaveLength(0);
    expect(await db.select().from(forwardAttempts)).toHaveLength(0);
    expect(await db.select().from(jobs)).toHaveLength(0);
    await expect(client.endpoint.get({ id: created.id })).rejects.toMatchObject(
      {
        code: "NOT_FOUND",
        status: 404,
      },
    );
  });

  it("returns 404 for foreign and missing endpoints on every management operation", async () => {
    const owner = clientFor((await createAuthenticatedTestSession()).headers);
    const stranger = clientFor(
      (await createAuthenticatedTestSession()).headers,
    );
    const endpoint = await owner.endpoint.create({ name: "Private endpoint" });
    await stranger.endpoint.create({ name: "Other workspace" });

    for (const id of [endpoint.id, crypto.randomUUID()]) {
      for (const operation of [
        () => stranger.endpoint.get({ id }),
        () => stranger.endpoint.update({ id, name: "Stolen" }),
        () => stranger.endpoint.rotateSecret({ id }),
        () => stranger.endpoint.delete({ id }),
      ]) {
        await expect(operation()).rejects.toMatchObject({
          code: "NOT_FOUND",
          status: 404,
        });
      }
    }
    expect(
      (await stranger.endpoint.list({})).data.map((item) => item.name),
    ).toEqual(["Other workspace"]);
    expect(await owner.endpoint.get({ id: endpoint.id })).toMatchObject({
      name: "Private endpoint",
      secret: endpoint.secret,
    });
  });

  it("reports correlated delivery and attempt counts without counting another endpoint", async () => {
    const client = clientFor((await createAuthenticatedTestSession()).headers);
    const endpoint = await client.endpoint.create({
      name: "With traffic",
      forwardUrl: "https://example.com/hook",
    });
    const empty = await client.endpoint.create({ name: "No traffic" });
    await handleIngest(
      new Request("http://localhost/hook", {
        method: "POST",
        body: "one",
      }),
      endpoint.slug,
    );

    expect(await client.endpoint.get({ id: endpoint.id })).toMatchObject({
      deliveryCount: 1,
      attemptCount: 1,
    });
    const list = await client.endpoint.list({});
    expect(list.data.find((row) => row.id === endpoint.id)?.deliveryCount).toBe(
      1,
    );
    expect(list.data.find((row) => row.id === empty.id)?.deliveryCount).toBe(0);
  });

  it("treats an update with no changed fields as a scoped no-op", async () => {
    const client = clientFor((await createAuthenticatedTestSession()).headers);
    const endpoint = await client.endpoint.create({ name: "No-op" });
    expect(await client.endpoint.update({ id: endpoint.id })).toEqual(endpoint);
  });

  it("paginates endpoint name/slug search with literal wildcard characters", async () => {
    const client = clientFor((await createAuthenticatedTestSession()).headers);
    const first = await client.endpoint.create({ name: "100%_orders" });
    await client.endpoint.create({ name: "100xxorders" });
    const second = await client.endpoint.create({ name: "Other 100%_orders" });

    const page = await client.endpoint.list({ q: "100%_", limit: 1, page: 1 });
    const next = await client.endpoint.list({ q: "100%_", limit: 1, page: 2 });
    expect(page.pagination.total).toBe(2);
    expect([page.data[0]?.id, next.data[0]?.id].sort()).toEqual(
      [first.id, second.id].sort(),
    );
    expect((await client.endpoint.list({ q: first.slug })).data).toHaveLength(
      1,
    );
  });

  it.each([
    { name: "" },
    { name: "x".repeat(121) },
    { forwardUrl: "file:///etc/passwd" },
    { forwardUrl: "https://example.com/" + "x".repeat(2048) },
  ])(
    "rejects invalid updates without changing stored values: %j",
    async (input) => {
      const client = clientFor(
        (await createAuthenticatedTestSession()).headers,
      );
      const endpoint = await client.endpoint.create({ name: "Keep me" });
      await expect(
        client.endpoint.update({ id: endpoint.id, ...input }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST", status: 400 });
      expect((await client.endpoint.get({ id: endpoint.id })).name).toBe(
        "Keep me",
      );
    },
  );

  it("requires a session for endpoint queries and mutations", async () => {
    const client = clientFor(new Headers());
    const id = crypto.randomUUID();
    for (const operation of [
      () => client.endpoint.list({}),
      () => client.endpoint.get({ id }),
      () => client.endpoint.create({ name: "Unauthenticated" }),
      () => client.endpoint.update({ id, active: false }),
      () => client.endpoint.rotateSecret({ id }),
      () => client.endpoint.delete({ id }),
    ]) {
      await expect(operation()).rejects.toMatchObject({ status: 401 });
    }
  });

  it.each([
    { input: { name: "Bad URL", forwardUrl: "ftp://example.com/hook" } },
    { input: { name: "Relative URL", forwardUrl: "/webhook" } },
    { input: { name: "   " } },
    { input: { name: "x".repeat(121) } },
  ])("rejects invalid endpoint input: %j", async ({ input }) => {
    const session = await createAuthenticatedTestSession();
    const client = clientFor(session.headers);

    await expect(client.endpoint.create(input)).rejects.toThrow();
    expect(await db.select().from(endpoints)).toHaveLength(0);
  });
});
