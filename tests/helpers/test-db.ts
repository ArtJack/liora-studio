// A throwaway SQLite file with the app's migrations applied, so a test runs
// the real Prisma client and deletes the file afterwards. Set DATABASE_URL to
// `url` before the first import of "@/lib/db": the client reads it once.
import { createClient } from "@libsql/client";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const MIGRATIONS = fileURLToPath(new URL("../../prisma/migrations", import.meta.url));

export type TestDatabase = { url: string; dispose: () => void };

export async function createTestDatabase(): Promise<TestDatabase> {
  const dir = mkdtempSync(join(tmpdir(), "liora-test-db-"));
  const url = `file:${join(dir, "test.db")}`;
  const client = createClient({ url });
  try {
    const names = readdirSync(MIGRATIONS, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    for (const name of names) {
      await client.executeMultiple(readFileSync(join(MIGRATIONS, name, "migration.sql"), "utf8"));
    }
  } finally {
    client.close();
  }
  return { url, dispose: () => rmSync(dir, { recursive: true, force: true }) };
}
