import { eq } from "drizzle-orm";

import { db } from "@/db";
import { type Workspace, workspaces } from "@/db/schema/workspace";

export const getOrCreateWorkspace = async (
  userId: string,
): Promise<Workspace> => {
  const [created] = await db
    .insert(workspaces)
    .values({ ownerUserId: userId, name: "Personal workspace" })
    .onConflictDoNothing({ target: workspaces.ownerUserId })
    .returning();

  if (created) {
    return created;
  }

  const [existing] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.ownerUserId, userId))
    .limit(1);
  if (!existing) {
    throw new Error("Workspace provisioning failed");
  }
  return existing;
};
