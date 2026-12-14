/**
 * The one admin check, as the route handlers, Server Actions and the proxy
 * use it. The proxy is loaded as it ships.
 */
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, test } from "node:test";
import { NextRequest } from "next/server";
import { adminDenial, checkAdminSession, requireAdminAction } from "@/lib/admin/guard";
import { issueSessionToken, SESSION_TTL_MS } from "@/lib/admin/session-token";
import { proxy } from "@/proxy";
import { nextStubs, RedirectSignal, resetNextStubs } from "./helpers/next-stubs";

const SECRET = "test-session-secret-0123456789abcdef";
const OLD_FORGERY = createHmac("sha256", "fallback").update("admin:authenticated").digest("hex");

function adminCookie(secret = SECRET, issuedAt = Date.now()) {
  return issueSessionToken(secret, issuedAt).token;
}

function request(cookie?: string) {
  return new Request("https://liora.test/api/products/abc", {
    method: "DELETE",
    headers: cookie === undefined ? {} : { cookie: `theme=dark; admin_session=${cookie}` },
  });
}

beforeEach(() => {
  process.env.ADMIN_SESSION_SECRET = SECRET;
  resetNextStubs();
});

afterEach(() => {
  delete process.env.ADMIN_SESSION_SECRET;
});

test("route handlers: a valid session passes", () => {
  assert.equal(adminDenial(request(adminCookie())), null);
});

test("route handlers: no session, the old forged cookie, another secret's token, or an expired one get 401", async () => {
  const expired = adminCookie(SECRET, Date.now() - SESSION_TTL_MS - 1000);
  for (const cookie of [undefined, "", OLD_FORGERY, adminCookie("another-session-secret-0123456789abcd"), expired]) {
    const refusal = adminDenial(request(cookie));
    assert.ok(refusal, String(cookie));
    assert.equal(refusal.status, 401);
    assert.match((await refusal.json()).error, /Sign in again/);
  }
});

test("route handlers: with no secret configured, even the old forged cookie gets 503", async () => {
  delete process.env.ADMIN_SESSION_SECRET;
  const errors: unknown[] = [];
  const realError = console.error;
  console.error = (...args: unknown[]) => errors.push(args.join(" "));
  try {
    const refusal = adminDenial(request(OLD_FORGERY));
    assert.equal(refusal?.status, 503);
    assert.equal(checkAdminSession(OLD_FORGERY).ok, false);
  } finally {
    console.error = realError;
  }
  assert.ok(errors.some((line) => String(line).includes("ADMIN_SESSION_SECRET is not set")), "the refusal is logged with its cause");
});

test("Server Actions: no session is sent to sign in", async () => {
  await assert.rejects(requireAdminAction(), (error) => error instanceof RedirectSignal && error.location === "/admin/login");
  resetNextStubs({ cookies: { admin_session: OLD_FORGERY } });
  await assert.rejects(requireAdminAction(), RedirectSignal);
});

test("Server Actions: a valid session passes", async () => {
  resetNextStubs({ cookies: { admin_session: adminCookie() } });
  await requireAdminAction();
  assert.deepEqual(nextStubs.setCookies, []);
});

function proxied(path: string, cookie?: string) {
  return proxy(new NextRequest(`https://liora.test${path}`, { headers: cookie ? { cookie: `admin_session=${cookie}` } : {} }));
}

test("proxy: admin pages redirect to sign-in without a valid session", () => {
  for (const cookie of [undefined, OLD_FORGERY, adminCookie("another-session-secret-0123456789abcd")]) {
    const response = proxied("/admin/products", cookie);
    assert.equal(response.status, 307, String(cookie));
    assert.equal(response.headers.get("location"), "https://liora.test/admin/login");
  }
});

test("proxy: a valid session and the sign-in page itself go through", () => {
  assert.equal(proxied("/admin/products", adminCookie()).headers.get("x-middleware-next"), "1");
  assert.equal(proxied("/admin/login").headers.get("x-middleware-next"), "1");
  assert.equal(proxied("/admin/login/setup").status, 307);
});
