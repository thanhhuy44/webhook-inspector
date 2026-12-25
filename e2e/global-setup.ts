import { execFileSync, type ExecFileSyncOptions } from "node:child_process";
import { Client } from "pg";

import { createE2eEnv, e2eDatabaseUrl } from "./config";

const verifyTestDatabase = (): void => {
  const pathname = new URL(e2eDatabaseUrl).pathname;
  if (!pathname.endsWith("_test")) {
    throw new Error(
      "E2E database URL must point to a database ending in _test",
    );
  }
};

const globalSetup = async (): Promise<void> => {
  verifyTestDatabase();
  const env = createE2eEnv();
  const options: ExecFileSyncOptions = {
    cwd: process.cwd(),
    env,
    stdio: ["ignore", "ignore", "inherit"],
  };
  execFileSync("bun", ["run", "db:migrate"], options);

  const client = new Client({ connectionString: e2eDatabaseUrl });
  await client.connect();
  try {
    await client.query('truncate table "user" restart identity cascade');
  } finally {
    await client.end();
  }

  execFileSync("bun", ["run", "db:seed"], options);
  console.log(
    `E2E database ready: ${new URL(e2eDatabaseUrl).pathname} migrated, reset and seeded.`,
  );
};

export default globalSetup;
