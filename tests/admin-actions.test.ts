/**
 * The admin Server Actions. Before the 2026-12 lock-down they checked
 * nothing themselves and relied on the proxy alone, behind a cookie anyone
 * could forge. A Server Action is reachable by a direct POST, and Next asks
 * each one to verify auth itself. Run as they ship, on a throwaway SQLite
 * file.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { issueSessionToken } from "@/lib/admin/session-token";
import { nextStubs, RedirectSignal, resetNextStubs } from "./helpers/next-stubs";
import { createTestDatabase } from "./helpers/test-db";

const SECRET = "test-session-secret-0123456789abcdef";
const APP_DIR = fileURLToPath(new URL("../src/app", import.meta.url));

const db = await createTestDatabase();
process.env.DATABASE_URL = db.url;
process.env.ADMIN_SESSION_SECRET = SECRET;
const { prisma } = await import("@/lib/db");
const products = await import("@/app/admin/products/actions");
const offers = await import("@/app/admin/offers/actions");
const offerLink = await import("@/app/offer/[token]/actions");

const toSignIn = (error: unknown) => error instanceof RedirectSignal && error.location === "/admin/login";
const toProducts = (error: unknown) => error instanceof RedirectSignal && error.location === "/admin/products";

function asVisitor() {
  resetNextStubs();
}

function asAdmin() {
  resetNextStubs({ cookies: { admin_session: issueSessionToken(SECRET, Date.now()).token } });
}

let categoryId = "";
let made = 0;

before(async () => {
  categoryId = (await prisma.category.create({ data: { name: "Rings", slug: "rings" } })).id;
});

after(async () => {
  await prisma.$disconnect();
  db.dispose();
});

async function newProduct(name = "Test Ring") {
  made += 1;
  const product = await prisma.product.create({
    data: { name, slug: `test-ring-${made}`, description: "Synthetic.", price: 120, categoryId },
  });
  return product.id;
}

async function newOffer(status = "pending") {
  const offer = await prisma.offer.create({
    data: { productId: await newProduct(), customerName: "Test Buyer", customerEmail: "synthetic-buyer", offerPrice: 90, status },
  });
  return offer;
}

function productForm(name: string) {
  const form = new FormData();
  form.set("name", name);
  form.set("description", "Synthetic.");
  form.set("price", "150");
  form.set("categoryId", categoryId);
  form.set("inStock", "on");
  return form;
}

test("offer actions: a visitor is sent to sign in and the offer is unchanged", async () => {
  const { id } = await newOffer();
  asVisitor();
  await assert.rejects(offers.acceptOffer(id), toSignIn);
  await assert.rejects(offers.rejectOffer(id), toSignIn);
  await assert.rejects(offers.counterOffer(id, 80, "note"), toSignIn);
  const offer = await prisma.offer.findUniqueOrThrow({ where: { id } });
  assert.equal(offer.status, "pending");
  assert.equal(offer.counterPrice, null);
  assert.deepEqual(nextStubs.revalidated, []);
});

test("offer actions: the admin's session accepts, rejects and counters", async () => {
  asAdmin();
  const accepted = await newOffer();
  await offers.acceptOffer(accepted.id);
  assert.equal((await prisma.offer.findUniqueOrThrow({ where: { id: accepted.id } })).status, "accepted");

  const rejected = await newOffer();
  await offers.rejectOffer(rejected.id);
  assert.equal((await prisma.offer.findUniqueOrThrow({ where: { id: rejected.id } })).status, "rejected");

  const countered = await newOffer();
  await offers.counterOffer(countered.id, 80, " best we can do ");
  const after = await prisma.offer.findUniqueOrThrow({ where: { id: countered.id } });
  assert.deepEqual([after.status, after.counterPrice, after.adminNote], ["countered", 80, "best we can do"]);
});

test("product actions: a visitor can neither create nor change a product", async () => {
  const id = await newProduct("Original");
  const count = await prisma.product.count();
  asVisitor();
  await assert.rejects(products.createProduct(productForm("Injected")), toSignIn);
  await assert.rejects(products.updateProduct(id, productForm("Defaced")), toSignIn);
  assert.equal(await prisma.product.count(), count);
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id } })).name, "Original");
});

test("product actions: the admin's session creates and updates", async () => {
  asAdmin();
  await assert.rejects(products.createProduct(productForm("Created")), toProducts);
  assert.equal(await prisma.product.count({ where: { name: "Created" } }), 1);

  const id = await newProduct("Before");
  await assert.rejects(products.updateProduct(id, productForm("After")), toProducts);
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id } })).name, "After");
});

test("the offer link changes only an offer whose token it holds, and only from countered", async () => {
  asVisitor();
  const pending = await newOffer("pending");
  await assert.rejects(offerLink.respondToCounter("guessed-token", true), /cannot be updated/);
  await assert.rejects(offerLink.respondToCounter(pending.token, true), /cannot be updated/);
  assert.equal((await prisma.offer.findUniqueOrThrow({ where: { id: pending.id } })).status, "pending");

  const countered = await newOffer("countered");
  await offerLink.respondToCounter(countered.token, true);
  assert.equal((await prisma.offer.findUniqueOrThrow({ where: { id: countered.id } })).status, "counter_accepted");
});

function serverActionFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return serverActionFiles(path);
    return /\.tsx?$/.test(entry.name) && /^\s*["']use server["']/.test(readFileSync(path, "utf8")) ? [path] : [];
  });
}

test("every Server Action checks the admin session first, apart from sign-in and the offer link", async () => {
  // Sign-in is the way in; sign-out only clears the caller's own cookie; the
  // offer link is authorized by the offer's token (the test above).
  const open = new Set(["admin/login/actions.ts:loginAction", "admin/login/actions.ts:logoutAction", "offer/[token]/actions.ts:respondToCounter"]);
  const guarded: string[] = [];
  for (const file of serverActionFiles(APP_DIR)) {
    const actions = await import(pathToFileURL(file).href);
    for (const [name, action] of Object.entries(actions)) {
      const key = `${relative(APP_DIR, file)}:${name}`;
      if (open.has(key)) continue;
      asVisitor();
      await assert.rejects((action as () => Promise<unknown>)(), toSignIn, `${key} must call requireAdminAction() first`);
      guarded.push(key);
    }
  }
  assert.deepEqual(guarded.sort(), [
    "admin/offers/actions.ts:acceptOffer",
    "admin/offers/actions.ts:counterOffer",
    "admin/offers/actions.ts:rejectOffer",
    "admin/products/actions.ts:createProduct",
    "admin/products/actions.ts:updateProduct",
  ]);
});
