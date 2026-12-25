import {
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { Buffer } from "node:buffer";

import { endpoints } from "./endpoint";
import { workspaces } from "./workspace";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: (): string => "bytea",
  toDriver: (value: Buffer): Buffer => value,
  fromDriver: (value: Buffer): Buffer => value,
});

export const signatureStatusEnum = pgEnum("signature_status", [
  "valid",
  "invalid",
  "missing",
]);

export const deliveries = pgTable(
  "deliveries",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn((): string => crypto.randomUUID()),
    endpointId: uuid("endpoint_id")
      .notNull()
      .references(() => endpoints.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    method: text("method").default("POST").notNull(),
    headers: jsonb("headers").$type<Record<string, string>>().notNull(),
    body: bytea("body").notNull(),
    bodyText: text("body_text"),
    isBinary: boolean("is_binary").default(false).notNull(),
    contentType: text("content_type"),
    bodySize: integer("body_size").notNull(),
    signatureStatus: signatureStatusEnum("signature_status").notNull(),
    signatureHeader: text("signature_header"),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("deliveries_endpoint_received_idx").on(
      table.endpointId,
      table.receivedAt.desc(),
    ),
    index("deliveries_workspace_received_idx").on(
      table.workspaceId,
      table.receivedAt.desc(),
    ),
  ],
);

export type Delivery = typeof deliveries.$inferSelect;
export type NewDelivery = typeof deliveries.$inferInsert;
