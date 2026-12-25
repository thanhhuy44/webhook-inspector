import { sql } from "drizzle-orm";

import { db } from "@/db";

export const getHealth = async (): Promise<Response> => {
  try {
    await db.execute(sql`select 1`);
    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { ok: false },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
};
