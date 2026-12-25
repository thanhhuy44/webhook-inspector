import {
  boolean,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { workspaces } from "./workspace";

export const endpoints = pgTable(
  "endpoints",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn((): string => crypto.randomUUID()),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    secret: text("secret").notNull(),
    forwardUrl: text("forward_url"),
    active: boolean("active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate((): Date => new Date())
      .notNull(),
  },
  (table) => [
    index("endpoints_workspace_created_idx").on(
      table.workspaceId,
      table.createdAt.desc(),
    ),
  ],
);

export type Endpoint = typeof endpoints.$inferSelect;
export type NewEndpoint = typeof endpoints.$inferInsert;
