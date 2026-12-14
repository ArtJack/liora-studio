/**
 * The TOTP check against RFC 6238 Appendix B (SHA-1 rows, last 6 digits of
 * the 8-digit values), and its refusals.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { totpUri, verifyTotpCode } from "@/lib/admin-auth";

const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // "12345678901234567890"

const RFC_ROWS: [number, string][] = [
  [59, "287082"],
  [1111111109, "081804"],
  [1111111111, "050471"],
  [1234567890, "005924"],
  [2000000000, "279037"],
];

test("the RFC 6238 SHA-1 vectors verify at their times", () => {
  for (const [seconds, code] of RFC_ROWS) {
    assert.equal(verifyTotpCode(code, RFC_SECRET, seconds * 1000), true, `${seconds}s ${code}`);
  }
});

test("one 30-second step of drift either side passes, two do not", () => {
  const [seconds, code] = RFC_ROWS[1];
  assert.equal(verifyTotpCode(code, RFC_SECRET, (seconds + 30) * 1000), true);
  assert.equal(verifyTotpCode(code, RFC_SECRET, (seconds - 30) * 1000), true);
  assert.equal(verifyTotpCode(code, RFC_SECRET, (seconds + 90) * 1000), false);
  assert.equal(verifyTotpCode(code, RFC_SECRET, (seconds - 90) * 1000), false);
});

test("a code for another secret, or not six digits, is refused", () => {
  const [seconds, code] = RFC_ROWS[2];
  assert.equal(verifyTotpCode(code, "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP", seconds * 1000), false);
  for (const junk of ["", "12345", "1234567", "05047a", " 050471"]) {
    assert.equal(verifyTotpCode(junk, RFC_SECRET, seconds * 1000), false, JSON.stringify(junk));
  }
});

test("the setup URI carries the issuer and the secret for the authenticator app", () => {
  const uri = new URL(totpUri(RFC_SECRET));
  assert.equal(uri.protocol, "otpauth:");
  assert.equal(uri.searchParams.get("secret"), RFC_SECRET);
  assert.equal(uri.searchParams.get("issuer"), "LIORA STUDIO");
  assert.equal(uri.searchParams.get("digits"), "6");
  assert.equal(uri.searchParams.get("period"), "30");
});
