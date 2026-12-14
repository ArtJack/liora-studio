/**
 * Admin sign-in, run as it ships. It must fail closed: with TOTP_SECRET unset
 * the old code checked against an empty key, whose codes anyone can compute.
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { TOTP } from "otpauth";
import { loginAction, logoutAction } from "@/app/admin/login/actions";
import { SESSION_TTL_MS, verifySessionToken } from "@/lib/admin/session-token";
import { nextStubs, RedirectSignal, resetNextStubs } from "./helpers/next-stubs";

const SESSION = "test-session-secret-0123456789abcdef";
const TOTP_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

function form(code: string) {
  const data = new FormData();
  data.set("code", code);
  return data;
}

function liveCode(secret = TOTP_SECRET) {
  return new TOTP({ secret, algorithm: "SHA1", digits: 6, period: 30 }).generate();
}

/** A six-digit code that is valid in none of the three accepted 30-second steps. */
function wrongCode() {
  const totp = new TOTP({ secret: TOTP_SECRET, algorithm: "SHA1", digits: 6, period: 30 });
  const now = Date.now();
  const valid = new Set([-60_000, -30_000, 0, 30_000, 60_000].map((shift) => totp.generate({ timestamp: now + shift })));
  for (let n = 0; ; n += 1) {
    const candidate = String(n).padStart(6, "0");
    if (!valid.has(candidate)) return candidate;
  }
}

let logged: string[] = [];
const realError = console.error;

beforeEach(() => {
  process.env.ADMIN_SESSION_SECRET = SESSION;
  process.env.TOTP_SECRET = TOTP_SECRET;
  resetNextStubs();
  logged = [];
  console.error = (...args: unknown[]) => logged.push(args.join(" "));
});

afterEach(() => {
  console.error = realError;
  delete process.env.ADMIN_SESSION_SECRET;
  delete process.env.TOTP_SECRET;
});

test("the right code signs in with a fresh 12-hour session cookie", async () => {
  const before = Date.now();
  await assert.rejects(
    loginAction(null, form(liveCode())),
    (error) => error instanceof RedirectSignal && error.location === "/admin",
  );
  assert.equal(nextStubs.setCookies.length, 1);
  const [cookie] = nextStubs.setCookies;
  assert.equal(cookie.name, "admin_session");
  assert.equal(verifySessionToken(cookie.value, SESSION, Date.now()).ok, true);
  assert.equal(cookie.options.httpOnly, true);
  assert.equal(cookie.options.sameSite, "strict");
  assert.equal(cookie.options.path, "/");
  const expires = (cookie.options.expires as Date).getTime();
  assert.ok(expires >= before + SESSION_TTL_MS && expires <= Date.now() + SESSION_TTL_MS, "expires with the token");
});

test("a wrong code sets no cookie", async () => {
  assert.deepEqual(await loginAction(null, form(wrongCode())), { error: "Invalid code. Try again." });
  assert.deepEqual(await loginAction(null, new FormData()), { error: "Invalid code. Try again." });
  assert.deepEqual(nextStubs.setCookies, []);
});

test("with TOTP_SECRET unset, a code from an empty key is refused and the cause is logged", async () => {
  delete process.env.TOTP_SECRET;
  const emptyKeyCode = new TOTP({ secret: "", algorithm: "SHA1", digits: 6, period: 30 }).generate();
  assert.deepEqual(await loginAction(null, form(emptyKeyCode)), {
    error: "Admin sign-in is not configured on this server.",
  });
  assert.deepEqual(nextStubs.setCookies, []);
  assert.ok(logged.some((line) => line.includes("TOTP_SECRET is not set")), logged.join("\n"));
});

test("with ADMIN_SESSION_SECRET unset, even the right code is refused", async () => {
  delete process.env.ADMIN_SESSION_SECRET;
  assert.deepEqual(await loginAction(null, form(liveCode())), {
    error: "Admin sign-in is not configured on this server.",
  });
  assert.deepEqual(nextStubs.setCookies, []);
  assert.ok(logged.some((line) => line.includes("ADMIN_SESSION_SECRET is not set")), logged.join("\n"));
});

test("five wrong codes pause sign-in from that address, even for the right code", async () => {
  const warned: string[] = [];
  const realWarn = console.warn;
  console.warn = (...args: unknown[]) => warned.push(args.join(" "));
  try {
    resetNextStubs({ headers: { "x-real-ip": "203.0.113.7" } });
    for (let i = 0; i < 5; i += 1) {
      assert.deepEqual(await loginAction(null, form(wrongCode())), { error: "Invalid code. Try again." });
    }
    assert.deepEqual(await loginAction(null, form(liveCode())), { error: "Too many attempts. Try again in 15 minutes." });
    assert.deepEqual(nextStubs.setCookies, []);

    resetNextStubs({ headers: { "x-real-ip": "203.0.113.8" } });
    await assert.rejects(loginAction(null, form(liveCode())), RedirectSignal, "another address still signs in");
    assert.equal(nextStubs.setCookies.length, 1);
  } finally {
    console.warn = realWarn;
  }
  assert.ok(warned.some((line) => line.includes("sign-in paused")), "the pause is logged");
  assert.ok(!warned.some((line) => line.includes("203.0.113")), "the log does not carry the address");
});

test("sign-out deletes the cookie and goes to the sign-in page", async () => {
  resetNextStubs({ cookies: { admin_session: "anything" } });
  await assert.rejects(logoutAction(), (error) => error instanceof RedirectSignal && error.location === "/admin/login");
  assert.deepEqual(nextStubs.deletedCookies, ["admin_session"]);
});
