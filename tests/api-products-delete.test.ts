/**
 * DELETE /api/products/[id]: before the 2026-12 lock-down it deleted any
 * product for anyone. Run as it ships, on a throwaway SQLite file.
 */
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { issueSessionToken, SESSION_TTL_MS } from "@/lib/admin/session-token";
import { nextStubs, resetNextStubs } from "./helpers/next-stubs";
import { createTestDatabase } from "./helpers/test-db";

const SECRET = "test-session-secret-0123456789abcdef";
const OLD_FORGERY = createHmac("sha256", "fallback").update("admin:authenticated").digest("hex");

const db = await createTestDatabase();
process.env.DATABASE_URL = db.url;
const { prisma } = await import("@/lib/db");
const { DELETE } = await import("@/app/api/products/[id]/route");

let categoryId = "";
let made = 0;

before(async () => {
  categoryId = (await prisma.category.create({ data: { name: "Rings", slug: "rings" } })).id;
});

async function newProduct() {
  made += 1;
  const product = await prisma.product.create({
    data: { name: `Test Ring ${made}`, slug: `test-ring-${made}`, description: "Synthetic.", price: 120, categoryId },
  });
  return product.id;
}

after(async () => {
  await prisma.$disconnect();
  db.dispose();
});

beforeEach(() => {
  process.env.ADMIN_SESSION_SECRET = SECRET;
  resetNextStubs();
});

function remove(id: string, cookie?: string) {
  const request = new Request(`https://liora.test/api/products/${id}`, {
    method: "DELETE",
    headers: cookie ? { cookie: `admin_session=${cookie}` } : {},
  });
  return DELETE(request, { params: Promise.resolve({ id }) });
}

test("without a valid session the product stays", async () => {
  const productId = await newProduct();
  const expired = issueSessionToken(SECRET, Date.now() - SESSION_TTL_MS - 1000).token;
  const otherSecret = issueSessionToken("another-session-secret-0123456789abcd", Date.now()).token;
  for (const cookie of [undefined, OLD_FORGERY, expired, otherSecret]) {
    const response = await remove(productId, cookie);
    assert.equal(response.status, 401, String(cookie));
  }
  assert.equal(await prisma.product.count({ where: { id: productId } }), 1);
  assert.deepEqual(nextStubs.revalidated, []);
});

test("with no session secret configured the route answers 503 and the product stays", async () => {
  const productId = await newProduct();
  delete process.env.ADMIN_SESSION_SECRET;
  const realError = console.error;
  console.error = () => {};
  try {
    assert.equal((await remove(productId, OLD_FORGERY)).status, 503);
  } finally {
    console.error = realError;
  }
  assert.equal(await prisma.product.count({ where: { id: productId } }), 1);
});

test("the admin's session deletes the product and refreshes the admin cache", async () => {
  const productId = await newProduct();
  const response = await remove(productId, issueSessionToken(SECRET, Date.now()).token);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true });
  assert.equal(await prisma.product.count({ where: { id: productId } }), 0);
  assert.deepEqual(nextStubs.revalidated, ["tag:admin"]);
});

test("the admin deleting a product that is not there gets 404", async () => {
  const response = await remove("no-such-product", issueSessionToken(SECRET, Date.now()).token);
  assert.equal(response.status, 404);
});
