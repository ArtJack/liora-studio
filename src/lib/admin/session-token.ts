import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Admin session token: `v1.<expiresAtMs>.<nonce>.<mac>`, where mac is
// HMAC-SHA256 over everything before it, keyed with ADMIN_SESSION_SECRET.
// Without the secret nobody can make a token, or change or extend one: every
// field is under the MAC. The nonce makes each sign-in's token unique, and the
// expiry bounds how long a copied cookie stays useful.

export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const CONTEXT = "liora-admin-session";
const TOKEN_SHAPE = /^v1\.(\d{1,16})\.[A-Za-z0-9_-]{22}\.([A-Za-z0-9_-]{43})$/;

export type SessionRefusal = "missing" | "malformed" | "bad-signature" | "expired" | "too-long";

export type SessionCheck = { ok: true; expiresAt: number } | { ok: false; reason: SessionRefusal };

function sign(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(`${CONTEXT}|${payload}`).digest("base64url");
}

export function issueSessionToken(
  secret: string,
  now: number,
  nonce: Buffer = randomBytes(16),
): { token: string; expiresAt: number } {
  const expiresAt = now + SESSION_TTL_MS;
  const payload = `v1.${expiresAt}.${nonce.toString("base64url")}`;
  return { token: `${payload}.${sign(secret, payload)}`, expiresAt };
}

export function verifySessionToken(token: string | undefined, secret: string, now: number): SessionCheck {
  if (!token) return { ok: false, reason: "missing" };
  const match = TOKEN_SHAPE.exec(token);
  if (!match) return { ok: false, reason: "malformed" };

  // Compare the canonical text of the MAC, so no second spelling of the same
  // bytes passes either.
  const expected = Buffer.from(sign(secret, token.slice(0, token.lastIndexOf("."))));
  const given = Buffer.from(match[2]);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return { ok: false, reason: "bad-signature" };
  }

  const expiresAt = Number(match[1]);
  if (expiresAt <= now) return { ok: false, reason: "expired" };
  if (expiresAt - now > SESSION_TTL_MS) return { ok: false, reason: "too-long" };
  return { ok: true, expiresAt };
}
