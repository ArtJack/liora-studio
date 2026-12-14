import { TOTP } from "otpauth";

// The admin's sign-in code: TOTP (RFC 6238), 6 digits every 30 seconds, as an
// authenticator app shows it. The secret is TOTP_SECRET, checked by
// src/lib/admin/settings.ts before it gets here. There is no fallback: an
// empty key would make every code computable by anyone.

function totp(secret: string): TOTP {
  return new TOTP({
    issuer: "LIORA STUDIO",
    label: "Admin",
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret,
  });
}

/** True when `code` is the code for `now`, or for one 30-second step either side. */
export function verifyTotpCode(code: string, secret: string, now: number = Date.now()): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  return totp(secret).validate({ token: code, window: 1, timestamp: now }) !== null;
}

/** The otpauth:// URI the setup page shows as a QR code. */
export function totpUri(secret: string): string {
  return totp(secret).toString();
}
