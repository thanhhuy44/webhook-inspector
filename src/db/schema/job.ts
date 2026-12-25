import {
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { forwardAttempts } from "./forward-attempt";

export const jobStatusEnum = pgEnum("job_status", [
  "queued",
  "running",
  "done",
]);

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn((): string => crypto.randomUUID()),
    attemptId: uuid("attempt_id")
      .notNull()
      .unique()
      .references(() => forwardAttempts.id, { onDelete: "cascade" }),
    status: jobStatusEnum("status").default("queued").notNull(),
    runAt: timestamp("run_at", { withTimezone: true }).defaultNow().notNull(),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate((): Date => new Date())
      .notNull(),
  },
  (table) => [index("jobs_status_run_at_idx").on(table.status, table.runAt)],
);

export type ForwardJob = typeof jobs.$inferSelect;
export type NewForwardJob = typeof jobs.$inferInsert;
