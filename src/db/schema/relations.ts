import { relations } from "drizzle-orm";

import { account } from "./account";
import { deliveries } from "./delivery";
import { endpoints } from "./endpoint";
import { forwardAttempts } from "./forward-attempt";
import { jobs } from "./job";
import { session } from "./session";
import { user } from "./user";
import { workspaces } from "./workspace";

export const userRelations = relations(user, ({ many, one }) => ({
  sessions: many(session),
  accounts: many(account),
  workspace: one(workspaces),
}));

export const workspaceRelations = relations(workspaces, ({ many, one }) => ({
  owner: one(user, {
    fields: [workspaces.ownerUserId],
    references: [user.id],
  }),
  endpoints: many(endpoints),
  deliveries: many(deliveries),
  attempts: many(forwardAttempts),
}));

export const endpointRelations = relations(endpoints, ({ many, one }) => ({
  workspace: one(workspaces, {
    fields: [endpoints.workspaceId],
    references: [workspaces.id],
  }),
  deliveries: many(deliveries),
  attempts: many(forwardAttempts),
}));

export const deliveryRelations = relations(deliveries, ({ many, one }) => ({
  workspace: one(workspaces, {
    fields: [deliveries.workspaceId],
    references: [workspaces.id],
  }),
  endpoint: one(endpoints, {
    fields: [deliveries.endpointId],
    references: [endpoints.id],
  }),
  attempts: many(forwardAttempts),
}));

export const attemptRelations = relations(forwardAttempts, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [forwardAttempts.workspaceId],
    references: [workspaces.id],
  }),
  endpoint: one(endpoints, {
    fields: [forwardAttempts.endpointId],
    references: [endpoints.id],
  }),
  delivery: one(deliveries, {
    fields: [forwardAttempts.deliveryId],
    references: [deliveries.id],
  }),
  job: one(jobs),
}));

export const jobRelations = relations(jobs, ({ one }) => ({
  attempt: one(forwardAttempts, {
    fields: [jobs.attemptId],
    references: [forwardAttempts.id],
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
