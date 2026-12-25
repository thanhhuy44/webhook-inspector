import { sql } from "drizzle-orm";

import { db } from "@/db";
import { user } from "@/db/schema";

type TestUser = typeof user.$inferSelect;

export const resetTestDatabase = async (): Promise<void> => {
  const databaseUrl = process.env.DATABASE_URL;
  if (
    !databaseUrl ||
    databaseUrl !== process.env.TEST_DATABASE_URL ||
    !new URL(databaseUrl).pathname.endsWith("_test")
  ) {
    throw new Error("Refusing to truncate a non-test database");
  }

  await db.execute(sql`truncate table "user" restart identity cascade`);
};

export const createTestUser = async (): Promise<TestUser> => {
  const id = crypto.randomUUID();
  const [created] = await db
    .insert(user)
    .values({
      id,
      name: "Test operator",
      email: `${id}@example.com`,
    })
    .returning();
  if (!created) {
    throw new Error("Test user was not created");
  }
  return created;
};
