/**
 * The admin session token. Before the 2026-12 lock-down the cookie was
 * a constant HMAC of TOTP_SECRET, or of the word "fallback" when that was
 * unset, so it never changed and could be computed without any secret.
 */
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { issueSessionToken, SESSION_TTL_MS, verifySessionToken } from "@/lib/admin/session-token";

const SECRET = "test-session-secret-0123456789abcdef";
const OTHER_SECRET = "another-session-secret-0123456789abcd";
const NOW = Date.UTC(2026, 11, 13, 12, 0, 0);
const NONCE = Buffer.alloc(16, 7);

test("a token issued with the secret verifies until it expires", () => {
  const { token, expiresAt } = issueSessionToken(SECRET, NOW, NONCE);
  assert.equal(expiresAt, NOW + 12 * 60 * 60 * 1000);
  assert.deepEqual(verifySessionToken(token, SECRET, NOW), { ok: true, expiresAt });
  assert.deepEqual(verifySessionToken(token, SECRET, expiresAt - 1), { ok: true, expiresAt });
  assert.deepEqual(verifySessionToken(token, SECRET, expiresAt), { ok: false, reason: "expired" });
});

test("each sign-in gets a different token", () => {
  const first = issueSessionToken(SECRET, NOW).token;
  const second = issueSessionToken(SECRET, NOW).token;
  assert.notEqual(first, second);
});

test("the old constant cookie is refused, with or without a secret behind it", () => {
  for (const key of ["fallback", SECRET]) {
    const old = createHmac("sha256", key).update("admin:authenticated").digest("hex");
    assert.deepEqual(verifySessionToken(old, SECRET, NOW), { ok: false, reason: "malformed" });
  }
});

test("a token signed with another secret is refused", () => {
  const { token } = issueSessionToken(OTHER_SECRET, NOW, NONCE);
  assert.deepEqual(verifySessionToken(token, SECRET, NOW), { ok: false, reason: "bad-signature" });
});

test("a token whose expiry was pushed later is refused", () => {
  const { token, expiresAt } = issueSessionToken(SECRET, NOW, NONCE);
  const extended = token.replace(`v1.${expiresAt}.`, `v1.${expiresAt + 60 * 60 * 1000}.`);
  assert.notEqual(extended, token);
  assert.deepEqual(verifySessionToken(extended, SECRET, NOW), { ok: false, reason: "bad-signature" });
});

test("changing any single character of a token makes it fail", () => {
  const { token } = issueSessionToken(SECRET, NOW, NONCE);
  for (let i = 0; i < token.length; i += 1) {
    for (const replacement of ["A", "0", "_"]) {
      if (token[i] === replacement) continue;
      const tampered = token.slice(0, i) + replacement + token.slice(i + 1);
      assert.equal(verifySessionToken(tampered, SECRET, NOW).ok, false, `position ${i} -> ${replacement}`);
    }
  }
});

test("a token that would outlive the session length is refused even when signed", () => {
  // Signed for a clock 13 hours ahead: valid signature, expiry too far away.
  const { token } = issueSessionToken(SECRET, NOW + SESSION_TTL_MS + 60 * 60 * 1000, NONCE);
  assert.deepEqual(verifySessionToken(token, SECRET, NOW), { ok: false, reason: "too-long" });
});

test("missing and malformed tokens are told apart", () => {
  assert.deepEqual(verifySessionToken(undefined, SECRET, NOW), { ok: false, reason: "missing" });
  assert.deepEqual(verifySessionToken("", SECRET, NOW), { ok: false, reason: "missing" });
  for (const junk of ["v1", "v1...", "v2.1.AAAAAAAAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "true", "admin"]) {
    assert.deepEqual(verifySessionToken(junk, SECRET, NOW), { ok: false, reason: "malformed" }, junk);
  }
});
