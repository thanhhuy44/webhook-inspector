import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { tanstackStartCookies } from "better-auth/tanstack-start";

import { db } from "@/db";
import type { user } from "@/db/schema/user";
import { getOrCreateWorkspace } from "@/lib/workspaces";

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
  }),
  advanced: {
    database: {
      generateId: "uuid",
    },
  },
  emailAndPassword: {
    enabled: true,
  },
  databaseHooks: {
    user: {
      create: {
        after: async (
          createdUser: Pick<typeof user.$inferSelect, "id">,
        ): Promise<void> => {
          await getOrCreateWorkspace(createdUser.id);
        },
      },
    },
  },
  plugins: [tanstackStartCookies()],
});
