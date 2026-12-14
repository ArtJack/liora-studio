/**
 * The admin secrets fail closed: a missing or weak secret is a named problem,
 * never a fallback, and a problem names the variable, never its value.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSessionSecret, parseTotpSecret } from "@/lib/admin/settings";

const SESSION = "test-session-secret-0123456789abcdef";
// RFC 6238 Appendix B's SHA-1 key, "12345678901234567890", in base32: 160 bits.
const TOTP = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

test("valid secrets pass, and the TOTP secret is normalized", () => {
  assert.deepEqual(parseSessionSecret({ ADMIN_SESSION_SECRET: SESSION, TOTP_SECRET: TOTP }), { ok: true, value: SESSION });
  assert.deepEqual(parseTotpSecret({ TOTP_SECRET: "gezd gnbv gy3t qojq gezd gnbv gy3t qojq" }), { ok: true, value: TOTP });
});

test("a missing session secret is a problem, not a fallback", () => {
  assert.deepEqual(parseSessionSecret({}), { ok: false, problem: "ADMIN_SESSION_SECRET is not set" });
  assert.deepEqual(parseSessionSecret({ ADMIN_SESSION_SECRET: "" }), { ok: false, problem: "ADMIN_SESSION_SECRET is not set" });
});

test("a short session secret is refused", () => {
  const result = parseSessionSecret({ ADMIN_SESSION_SECRET: "too-short-secret" });
  assert.deepEqual(result, { ok: false, problem: "ADMIN_SESSION_SECRET is shorter than 32 characters" });
});

test("the session secret may not reuse the TOTP secret", () => {
  const result = parseSessionSecret({ ADMIN_SESSION_SECRET: TOTP, TOTP_SECRET: TOTP.toLowerCase() });
  assert.deepEqual(result, { ok: false, problem: "ADMIN_SESSION_SECRET is the same as TOTP_SECRET" });
});

test("a missing, non-base32 or short TOTP secret is a problem", () => {
  assert.deepEqual(parseTotpSecret({}), { ok: false, problem: "TOTP_SECRET is not set" });
  assert.deepEqual(parseTotpSecret({ TOTP_SECRET: "fallback!" }), { ok: false, problem: "TOTP_SECRET is not base32" });
  // 25 base32 characters are 125 bits, under RFC 4226's 128.
  assert.deepEqual(parseTotpSecret({ TOTP_SECRET: TOTP.slice(0, 25) }), { ok: false, problem: "TOTP_SECRET is shorter than 128 bits" });
  assert.equal(parseTotpSecret({ TOTP_SECRET: TOTP.slice(0, 26) }).ok, true);
});

test("a problem never carries the secret's value", () => {
  const weak = "short-but-secret";
  const results = [
    parseSessionSecret({ ADMIN_SESSION_SECRET: weak }),
    parseTotpSecret({ TOTP_SECRET: weak }),
    parseTotpSecret({ TOTP_SECRET: "ABCDEFG" }),
  ];
  for (const result of results) {
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.ok(!result.problem.includes(weak), result.problem);
      assert.ok(!result.problem.includes("ABCDEFG"), result.problem);
    }
  }
});
