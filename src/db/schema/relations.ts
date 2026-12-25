import { relations } from "drizzle-orm";

import { account } from "./account";
import { session } from "./session";
import { user } from "./user";
import { workspaces } from "./workspace";

export const userRelations = relations(user, ({ many, one }) => ({
  sessions: many(session),
  accounts: many(account),
  workspace: one(workspaces),
}));

export const workspaceRelations = relations(workspaces, ({ one }) => ({
  owner: one(user, {
    fields: [workspaces.ownerUserId],
    references: [user.id],
  }),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id],
  }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id],
  }),
}));
