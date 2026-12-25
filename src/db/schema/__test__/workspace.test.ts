// @vitest-environment node
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { db } from "@/db";
import { user } from "@/db/schema";
import { workspaces } from "@/db/schema/workspace";
import { auth } from "@/lib/auth";
import { getOrCreateWorkspace } from "@/lib/workspaces";
import { createTestUser, resetTestDatabase } from "@/test/database";

describe("personal workspace provisioning", () => {
  beforeEach(resetTestDatabase);
  afterAll(async () => {
    await resetTestDatabase();
    await db.$client.end();
  });

  it("creates one workspace through the real email signup hook", async () => {
    const signup = await auth.api.signUpEmail({
      body: {
        email: "new-operator@example.com",
        password: "test-password-123",
        name: "New operator",
      },
    });

    const rows = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.ownerUserId, signup.user.id));

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      ownerUserId: signup.user.id,
      name: "Personal workspace",
      createdAt: expect.any(Date),
    });
    expect(rows[0]?.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it("returns the existing workspace without creating duplicates", async () => {
    const owner = await createTestUser();
    const first = await getOrCreateWorkspace(owner.id);
    const second = await getOrCreateWorkspace(owner.id);

    expect(second.id).toBe(first.id);
    expect(await db.select().from(workspaces)).toHaveLength(1);
  });

  it("keeps one workspace when provisioning requests race", async () => {
    const owner = await createTestUser();
    const results = await Promise.all(
      Array.from({ length: 8 }, () => getOrCreateWorkspace(owner.id)),
    );

    expect(new Set(results.map((workspace) => workspace.id)).size).toBe(1);
    expect(await db.select().from(workspaces)).toHaveLength(1);
  });

  it("cascades the personal workspace when its owner is deleted", async () => {
    const owner = await createTestUser();
    await getOrCreateWorkspace(owner.id);

    await db.delete(user).where(eq(user.id, owner.id));

    expect(await db.select().from(workspaces)).toHaveLength(0);
  });
});
