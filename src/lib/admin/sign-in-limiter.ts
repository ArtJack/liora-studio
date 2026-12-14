// A cap on failed admin sign-in codes. A six-digit code that is good for three
// 30-second steps can otherwise be guessed in about an hour of requests.
//
// The count lives in this server instance's memory, so it is a floor, not a
// wall: each new instance starts at zero, and a restart clears it. The
// per-instance cap bounds what a caller who rotates addresses can try, and
// it also means a flood of wrong codes pauses sign-in for everyone on that
// instance, the admin included, for up to one window. A rate-limit rule at
// the host's firewall is the stronger control.

export type SignInLimits = { perClient: number; perInstance: number; windowMs: number };

export const DEFAULT_SIGN_IN_LIMITS: SignInLimits = {
  perClient: 5,
  perInstance: 50,
  windowMs: 15 * 60 * 1000,
};

export type SignInGate = { ok: true } | { ok: false; retryAfterMs: number };

type Failure = { client: string; at: number };

export class SignInLimiter {
  readonly limits: SignInLimits;
  // Oldest first. Failures are only recorded while the gate is open, so this
  // holds at most `perInstance` entries inside the window.
  private failures: Failure[] = [];

  constructor(limits: SignInLimits = DEFAULT_SIGN_IN_LIMITS) {
    this.limits = limits;
  }

  check(client: string, now: number): SignInGate {
    this.forgetBefore(now - this.limits.windowMs);
    const mine = this.failures.filter((failure) => failure.client === client);
    const full =
      mine.length >= this.limits.perClient
        ? { failures: mine, limit: this.limits.perClient }
        : this.failures.length >= this.limits.perInstance
          ? { failures: this.failures, limit: this.limits.perInstance }
          : null;
    if (!full) return { ok: true };
    // The gate opens once enough of the oldest failures have left the window.
    const releasing = full.failures[full.failures.length - full.limit];
    return { ok: false, retryAfterMs: releasing.at + this.limits.windowMs - now };
  }

  recordFailure(client: string, now: number): void {
    this.forgetBefore(now - this.limits.windowMs);
    this.failures.push({ client, at: now });
  }

  recordSuccess(client: string): void {
    this.failures = this.failures.filter((failure) => failure.client !== client);
  }

  private forgetBefore(cutoff: number): void {
    this.failures = this.failures.filter((failure) => failure.at > cutoff);
  }
}

/** The caller's address as the host reports it (Vercel sets both headers itself). */
export function clientAddress(headers: Headers): string {
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || "unknown";
}
