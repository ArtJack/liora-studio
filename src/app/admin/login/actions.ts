"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifyTotpCode } from "@/lib/admin-auth";
import { ADMIN_COOKIE, adminCookieOptions } from "@/lib/admin/guard";
import { issueSessionToken } from "@/lib/admin/session-token";
import { sessionSecret, totpSecret } from "@/lib/admin/settings";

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

  const code = formData.get("code");
  if (typeof code !== "string" || !verifyTotpCode(code.trim(), totp.value)) {
    return { error: "Invalid code. Try again." };
  }

  const { token, expiresAt } = issueSessionToken(session.value, Date.now());
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_COOKIE, token, adminCookieOptions(expiresAt));

  redirect("/admin");
}

export async function logoutAction() {
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_COOKIE);
  redirect("/admin/login");
}
