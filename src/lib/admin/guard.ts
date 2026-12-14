import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifySessionToken, type SessionCheck } from "./session-token";
import { sessionSecret } from "./settings";

// The one admin check. The proxy, the admin route handlers and every admin
// Server Action call it; none of them reads the cookie or the secret itself.
// A Server Action is a POST to whatever page uses it, so the proxy alone
// cannot cover one: each action calls requireAdminAction() first.

export const ADMIN_COOKIE = "admin_session";

export type AdminCheck = SessionCheck | { ok: false; reason: "not-configured" };

export function checkAdminSession(token: string | undefined, now: number = Date.now()): AdminCheck {
  const secret = sessionSecret();
  if (!secret.ok) {
    console.error(`[admin] refusing every admin request: ${secret.problem}`);
    return { ok: false, reason: "not-configured" };
  }
  return verifySessionToken(token, secret.value, now);
}

export function adminCookieOptions(expiresAt: number) {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expiresAt),
  };
}

function cookieFrom(header: string | null, name: string): string | undefined {
  for (const part of header?.split(";") ?? []) {
    const eq = part.indexOf("=");
    if (eq !== -1 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return undefined;
}

/** For route handlers: null when the caller is the admin, else the refusal to send. */
export function adminDenial(request: Request): Response | null {
  const check = checkAdminSession(cookieFrom(request.headers.get("cookie"), ADMIN_COOKIE));
  if (check.ok) return null;
  if (check.reason === "not-configured") {
    return Response.json({ error: "Admin access is not configured on this server." }, { status: 503 });
  }
  return Response.json({ error: "Your admin session is missing or has expired. Sign in again." }, { status: 401 });
}

/** For Server Actions: returns when the caller is the admin, else sends them to sign in. */
export async function requireAdminAction(): Promise<void> {
  const store = await cookies();
  if (!checkAdminSession(store.get(ADMIN_COOKIE)?.value).ok) redirect("/admin/login");
}
