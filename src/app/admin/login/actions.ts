"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { verifyTotpCode } from "@/lib/admin-auth";
import { ADMIN_COOKIE, adminCookieOptions } from "@/lib/admin/guard";
import { issueSessionToken } from "@/lib/admin/session-token";
import { sessionSecret, totpSecret } from "@/lib/admin/settings";
import { clientAddress, SignInLimiter } from "@/lib/admin/sign-in-limiter";

const signInLimiter = new SignInLimiter();

export async function loginAction(
  _prevState: { error?: string } | null,
  formData: FormData
) {
  const session = sessionSecret();
  const totp = totpSecret();
  if (!session.ok || !totp.ok) {
    const problems = [session, totp].flatMap((s) => (s.ok ? [] : [s.problem]));
    console.error(`[admin] sign-in refused: ${problems.join("; ")}`);
    return { error: "Admin sign-in is not configured on this server." };
  }

  const client = clientAddress(await headers());
  const now = Date.now();
  const gate = signInLimiter.check(client, now);
  if (!gate.ok) {
    console.warn("[admin] sign-in paused: too many wrong codes in the last 15 minutes");
    const minutes = Math.ceil(gate.retryAfterMs / 60_000);
    return { error: `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.` };
  }

  const code = formData.get("code");
  if (typeof code !== "string" || !verifyTotpCode(code.trim(), totp.value, now)) {
    signInLimiter.recordFailure(client, now);
    return { error: "Invalid code. Try again." };
  }
  signInLimiter.recordSuccess(client);

  const { token, expiresAt } = issueSessionToken(session.value, now);
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_COOKIE, token, adminCookieOptions(expiresAt));

  redirect("/admin");
}

export async function logoutAction() {
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_COOKIE);
  redirect("/admin/login");
}
