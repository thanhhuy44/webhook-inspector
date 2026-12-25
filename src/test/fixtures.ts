import { db } from "@/db";
import { type Endpoint, endpoints } from "@/db/schema/endpoint";
import type { user } from "@/db/schema/user";
import type { Workspace } from "@/db/schema/workspace";
import { generateSecret, generateSlug } from "@/lib/endpoints/ids";
import { getOrCreateWorkspace } from "@/lib/workspaces";
import { createTestUser } from "@/test/database";

export interface EndpointFixture {
  owner: typeof user.$inferSelect;
  workspace: Workspace;
  endpoint: Endpoint;
}

export const createEndpointFixture = async (): Promise<EndpointFixture> => {
  const owner = await createTestUser();
  const workspace = await getOrCreateWorkspace(owner.id);
  const [endpoint] = await db
    .insert(endpoints)
    .values({
      workspaceId: workspace.id,
      name: "Test endpoint",
      slug: generateSlug(),
      secret: generateSecret(),
    })
    .returning();

  return { owner, workspace, endpoint };
};
