/**
 * No route handler takes a write from anyone but the admin (before the
 * 2026-12 lock-down, delete, upload, reviews, offers and views were all open).
 * Every route file under src/app is loaded as it ships; a new write method
 * fails this test until it refuses a visitor and is added to the list.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resetNextStubs } from "./helpers/next-stubs";
import { createTestDatabase } from "./helpers/test-db";

const APP_DIR = fileURLToPath(new URL("../src/app", import.meta.url));
const SRC_DIR = fileURLToPath(new URL("../src", import.meta.url));
const WRITE_METHODS = ["POST", "PUT", "PATCH", "DELETE"];

const db = await createTestDatabase();
process.env.DATABASE_URL = db.url;
process.env.ADMIN_SESSION_SECRET = "test-session-secret-0123456789abcdef";

after(() => db.dispose());

function files(dir: string, keep: (name: string) => boolean): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path, keep);
    return keep(entry.name) ? [path] : [];
  });
}

test("the only write routes are the admin's delete and upload, and both refuse a visitor", async () => {
  const writes: string[] = [];
  for (const file of files(APP_DIR, (name) => /^route\.[jt]sx?$/.test(name))) {
    const route = await import(pathToFileURL(file).href);
    const path = "/" + relative(APP_DIR, file).split(sep).slice(0, -1).join("/");
    for (const method of WRITE_METHODS) {
      if (typeof route[method] !== "function") continue;
      writes.push(`${method} ${path}`);
      resetNextStubs();
      const request = new Request(`https://liora.test${path}`, { method });
      const response: Response = await route[method](request, { params: Promise.resolve({ id: "any" }) });
      assert.equal(response.status, 401, `${method} ${path} must refuse a request without the admin session`);
    }
  }
  assert.deepEqual(writes.sort(), ["DELETE /api/products/[id]", "POST /api/upload"]);
});

test("every Server Action lives in a file-level \"use server\" module, where the action inventory finds it", () => {
  const inline = files(SRC_DIR, (name) => /\.[jt]sx?$/.test(name)).filter((file) => {
    const text = readFileSync(file, "utf8");
    const directives = text.match(/["']use server["']/g)?.length ?? 0;
    const fileLevel = /^\s*["']use server["']/.test(text) ? 1 : 0;
    return directives > fileLevel;
  });
  assert.deepEqual(inline.map((file) => relative(SRC_DIR, file)), []);
});
