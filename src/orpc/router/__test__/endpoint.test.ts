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
import { endpoints } from "@/db/schema";
import router from "@/orpc/router";
import { createAuthenticatedTestSession } from "@/test/auth";
import { resetTestDatabase } from "@/test/database";

const clientFor = (headers: Headers) =>
  createRouterClient(router, {
    context: () => ({ headers }),
  });

describe("endpoint P0 procedures", () => {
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
