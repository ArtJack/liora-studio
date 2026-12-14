/**
 * POST /api/upload: before the 2026-12 lock-down anyone could store a
 * public file, SVG included, named with whatever extension they sent.
 *
 * The shipped route is checked for the refusals: it answers before it reaches
 * the store, so nothing leaves the machine. The handler, given the shared fake
 * store, is checked for what an admin's upload does.
 */
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, test } from "node:test";
import { POST } from "@/app/api/upload/route";
import { issueSessionToken, SESSION_TTL_MS } from "@/lib/admin/session-token";
import { handleImageUpload, MAX_IMAGE_BYTES } from "@/lib/images/upload-image";
import { FakeImageStore } from "./fakes/image-store";
import { HTML, JPEG, PNG, SVG } from "./fixtures/images";

const SECRET = "test-session-secret-0123456789abcdef";
const OLD_FORGERY = createHmac("sha256", "fallback").update("admin:authenticated").digest("hex");

function session(issuedAt = Date.now()) {
  return issueSessionToken(SECRET, issuedAt).token;
}

function upload(file: File | null, cookie?: string): Request {
  const form = new FormData();
  if (file) form.set("file", file);
  return new Request("https://liora.test/api/upload", {
    method: "POST",
    body: form,
    headers: cookie ? { cookie: `admin_session=${cookie}` } : {},
  });
}

const png = () => new File([PNG], "ring.png", { type: "image/png" });

beforeEach(() => {
  process.env.ADMIN_SESSION_SECRET = SECRET;
});

afterEach(() => {
  delete process.env.ADMIN_SESSION_SECRET;
});

test("the shipped route refuses an upload with no session, a forged one or an expired one", async () => {
  const expired = session(Date.now() - SESSION_TTL_MS - 1000);
  for (const cookie of [undefined, OLD_FORGERY, expired]) {
    const response = await POST(upload(png(), cookie));
    assert.equal(response.status, 401, String(cookie));
  }
});

test("without a session nothing reaches the store", async () => {
  const store = new FakeImageStore();
  assert.equal((await handleImageUpload(upload(png()), store)).status, 401);
  assert.deepEqual(store.calls, []);
});

test("with a session an image is stored, typed and named by its bytes", async () => {
  const store = new FakeImageStore();
  const response = await handleImageUpload(upload(png(), session()), store, 1_700_000_000_000);
  assert.equal(response.status, 200);
  assert.equal(store.calls.length, 1);
  const [call] = store.calls;
  assert.match(call.pathname, /^products\/1700000000000-[0-9a-f]{8}\.png$/);
  assert.equal(call.contentType, "image/png");
  assert.deepEqual(call.bytes, PNG);
  assert.deepEqual(await response.json(), { url: `https://images.test/${call.pathname}` });
});

test("the extension comes from the bytes, not from the name or type sent", async () => {
  const store = new FakeImageStore();
  const disguised = new File([JPEG], "payload.svg", { type: "image/svg+xml" });
  assert.equal((await handleImageUpload(upload(disguised, session()), store)).status, 200);
  assert.match(store.calls[0].pathname, /\.jpg$/);
  assert.equal(store.calls[0].contentType, "image/jpeg");
});

test("SVG, and a script sent as a PNG, are refused even from the admin", async () => {
  const store = new FakeImageStore();
  for (const file of [
    new File([SVG], "logo.svg", { type: "image/svg+xml" }),
    new File([HTML], "photo.png", { type: "image/png" }),
  ]) {
    const response = await handleImageUpload(upload(file, session()), store);
    assert.equal(response.status, 400, file.name);
    assert.match((await response.json()).error, /SVG is not accepted/);
  }
  assert.deepEqual(store.calls, []);
});

test("a missing, empty or oversized file is refused", async () => {
  const store = new FakeImageStore();
  const oversized = new File([new Uint8Array(MAX_IMAGE_BYTES + 1)], "big.png", { type: "image/png" });
  for (const [file, message] of [
    [null, "No file provided"],
    [new File([], "empty.png", { type: "image/png" }), "File is empty"],
    [oversized, "File too large. Maximum size is 10MB"],
  ] as const) {
    const response = await handleImageUpload(upload(file, session()), store);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: message });
  }
  assert.deepEqual(store.calls, []);
});

test("when the store refuses, the admin gets a 502 and the cause is logged", async () => {
  const cause = new Error("store unavailable");
  const logged: unknown[][] = [];
  const realError = console.error;
  console.error = (...args: unknown[]) => logged.push(args);
  try {
    const response = await handleImageUpload(upload(png(), session()), new FakeImageStore({ refuse: cause }));
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: "The image could not be stored. Try again." });
  } finally {
    console.error = realError;
  }
  assert.ok(logged.some((args) => args.includes(cause)), "the store's error is logged");
});
