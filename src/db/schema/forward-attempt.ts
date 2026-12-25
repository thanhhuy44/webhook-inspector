import {
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { deliveries } from "./delivery";
import { endpoints } from "./endpoint";
import { workspaces } from "./workspace";

export const attemptTriggerEnum = pgEnum("attempt_trigger", [
  "initial",
  "replay",
  "retry",
]);

export const attemptStatusEnum = pgEnum("attempt_status", [
  "pending",
  "running",
  "succeeded",
  "failed",
]);

export const forwardAttempts = pgTable(
  "forward_attempts",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn((): string => crypto.randomUUID()),
    chainId: uuid("chain_id").notNull(),
    deliveryId: uuid("delivery_id")
      .notNull()
      .references(() => deliveries.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    endpointId: uuid("endpoint_id")
      .notNull()
      .references(() => endpoints.id, { onDelete: "cascade" }),
    attemptNumber: integer("attempt_number").notNull(),
    retryCount: integer("retry_count").default(0).notNull(),
    trigger: attemptTriggerEnum("trigger").notNull(),
    status: attemptStatusEnum("status").default("pending").notNull(),
    responseStatus: integer("response_status"),
    responseSnippet: text("response_snippet"),
    error: text("error"),
    durationMs: integer("duration_ms"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    index("attempts_workspace_status_idx").on(table.workspaceId, table.status),
    uniqueIndex("attempts_delivery_number_idx").on(
      table.deliveryId,
      table.attemptNumber,
    ),
  ],
);

export type ForwardAttempt = typeof forwardAttempts.$inferSelect;
export type NewForwardAttempt = typeof forwardAttempts.$inferInsert;
