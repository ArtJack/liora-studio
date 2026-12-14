// The admin's two secrets, read from the environment and checked. A missing or
// weak secret is a named problem, never a fallback: until it is fixed nobody
// can sign in and no session passes. Problems name the variable, never a value.

export const MIN_SESSION_SECRET_LENGTH = 32;
// RFC 4226, section 4, R6: the shared secret is at least 128 bits.
export const MIN_TOTP_SECRET_BYTES = 16;

export type Setting = { ok: true; value: string } | { ok: false; problem: string };

type Env = Record<string, string | undefined>;

function normalizeBase32(raw: string): string {
  return raw.replace(/\s+/g, "").replace(/=+$/, "").toUpperCase();
}

export function parseTotpSecret(env: Env): Setting {
  if (!env.TOTP_SECRET) return { ok: false, problem: "TOTP_SECRET is not set" };
  const value = normalizeBase32(env.TOTP_SECRET);
  if (!/^[A-Z2-7]+$/.test(value)) return { ok: false, problem: "TOTP_SECRET is not base32" };
  if (Math.floor((value.length * 5) / 8) < MIN_TOTP_SECRET_BYTES) {
    return { ok: false, problem: `TOTP_SECRET is shorter than ${MIN_TOTP_SECRET_BYTES * 8} bits` };
  }
  return { ok: true, value };
}

export function parseSessionSecret(env: Env): Setting {
  const value = env.ADMIN_SESSION_SECRET;
  if (!value) return { ok: false, problem: "ADMIN_SESSION_SECRET is not set" };
  if (value.length < MIN_SESSION_SECRET_LENGTH) {
    return { ok: false, problem: `ADMIN_SESSION_SECRET is shorter than ${MIN_SESSION_SECRET_LENGTH} characters` };
  }
  if (env.TOTP_SECRET && normalizeBase32(value) === normalizeBase32(env.TOTP_SECRET)) {
    return { ok: false, problem: "ADMIN_SESSION_SECRET is the same as TOTP_SECRET" };
  }
  return { ok: true, value };
}

export function sessionSecret(): Setting {
  return parseSessionSecret(process.env);
}

export function totpSecret(): Setting {
  return parseTotpSecret(process.env);
}
