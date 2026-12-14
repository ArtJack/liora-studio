import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { ADMIN_COOKIE, checkAdminSession } from "@/lib/admin/guard";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Allow the login page through
  if (pathname === "/admin/login") {
    return NextResponse.next();
  }

  // Check auth for all /admin/* routes. Server Actions and /api routes check
  // for themselves: this matcher does not cover them.
  if (!checkAdminSession(request.cookies.get(ADMIN_COOKIE)?.value).ok) {
    const loginUrl = new URL("/admin/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: "/admin/:path*",
};
