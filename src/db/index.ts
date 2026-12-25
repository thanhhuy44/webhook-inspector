import { drizzle } from "drizzle-orm/node-postgres";

import { env } from "@/env";

import * as schema from "./schema/index.ts";

// The browser never queries PostgreSQL; keep isomorphic imports inert in UI tests.
const databaseUrl =
  typeof window === "undefined"
    ? env.DATABASE_URL
    : "postgresql://localhost/unused";

export const db = drizzle(databaseUrl, { schema });
