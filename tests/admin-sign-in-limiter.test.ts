/**
 * The cap on failed admin sign-in codes, with its clock passed in.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { clientAddress, DEFAULT_SIGN_IN_LIMITS, SignInLimiter } from "@/lib/admin/sign-in-limiter";

const limits = { perClient: 3, perInstance: 5, windowMs: 1000 };

test("the shipped limits: five per address and fifty per instance in fifteen minutes", () => {
  assert.deepEqual(DEFAULT_SIGN_IN_LIMITS, { perClient: 5, perInstance: 50, windowMs: 15 * 60 * 1000 });
});

test("an address is paused at its limit and let back in when its oldest failure leaves the window", () => {
  const limiter = new SignInLimiter(limits);
  for (const at of [0, 100, 200]) {
    assert.deepEqual(limiter.check("a", at), { ok: true });
    limiter.recordFailure("a", at);
  }
  assert.deepEqual(limiter.check("a", 300), { ok: false, retryAfterMs: 700 });
  assert.deepEqual(limiter.check("b", 300), { ok: true }, "another address is not paused");
  assert.deepEqual(limiter.check("a", 999), { ok: false, retryAfterMs: 1 });
  assert.deepEqual(limiter.check("a", 1000), { ok: true });
});

test("a success clears that address's failures only", () => {
  const limiter = new SignInLimiter(limits);
  for (const at of [0, 1, 2]) limiter.recordFailure("a", at);
  for (const at of [0, 1, 2]) limiter.recordFailure("b", at);
  limiter.recordSuccess("a");
  assert.deepEqual(limiter.check("a", 3), { ok: true });
  assert.equal(limiter.check("b", 3).ok, false);
});

test("the per-instance cap pauses every address, the admin's included, until failures age out", () => {
  const limiter = new SignInLimiter(limits);
  ["a", "b", "c", "d", "e"].forEach((client, i) => limiter.recordFailure(client, i * 10));
  assert.deepEqual(limiter.check("admin", 50), { ok: false, retryAfterMs: 950 });
  assert.deepEqual(limiter.check("admin", 1000), { ok: true }, "the oldest failure has left the window");
});

test("the address is the one the host reports, else unknown", () => {
  assert.equal(clientAddress(new Headers({ "x-real-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.1" })), "203.0.113.7");
  assert.equal(clientAddress(new Headers({ "x-forwarded-for": " 198.51.100.1 , 10.0.0.1" })), "198.51.100.1");
  assert.equal(clientAddress(new Headers()), "unknown");
});
