// Stand-ins for next/headers, next/cache and next/navigation in `node --test`
// (tests/helpers/route-hooks.mjs routes those imports here). The real ones
// throw outside a Next request. A test sets the incoming cookies and headers
// with `resetNextStubs`, then reads what the code set, revalidated or
// redirected to from `nextStubs`.

type CookieOptions = Record<string, unknown>;

type StubState = {
  cookies: Map<string, string>;
  headers: Headers;
  setCookies: { name: string; value: string; options: CookieOptions }[];
  deletedCookies: string[];
  revalidated: string[];
};

export const nextStubs: StubState = {
  cookies: new Map(),
  headers: new Headers(),
  setCookies: [],
  deletedCookies: [],
  revalidated: [],
};

export function resetNextStubs(incoming: { cookies?: Record<string, string>; headers?: Record<string, string> } = {}) {
  nextStubs.cookies = new Map(Object.entries(incoming.cookies ?? {}));
  nextStubs.headers = new Headers(incoming.headers ?? {});
  nextStubs.setCookies = [];
  nextStubs.deletedCookies = [];
  nextStubs.revalidated = [];
}

/** The error Next's redirect() throws; `digest` carries the target. */
export class RedirectSignal extends Error {
  readonly digest: string;
  readonly location: string;

  constructor(location: string) {
    super(`NEXT_REDIRECT ${location}`);
    this.digest = `NEXT_REDIRECT;replace;${location};307;`;
    this.location = location;
  }
}

// next/headers
export async function cookies() {
  return {
    get(name: string) {
      const value = nextStubs.cookies.get(name);
      return value === undefined ? undefined : { name, value };
    },
    set(name: string, value: string, options: CookieOptions = {}) {
      nextStubs.cookies.set(name, value);
      nextStubs.setCookies.push({ name, value, options });
    },
    delete(name: string) {
      nextStubs.cookies.delete(name);
      nextStubs.deletedCookies.push(name);
    },
  };
}

export async function headers() {
  return nextStubs.headers;
}

// next/cache
export function revalidateTag(tag: string) {
  nextStubs.revalidated.push(`tag:${tag}`);
}

export function revalidatePath(path: string) {
  nextStubs.revalidated.push(`path:${path}`);
}

export function unstable_cache<T extends (...args: never[]) => unknown>(fn: T): T {
  return fn;
}

// next/navigation
export function redirect(location: string): never {
  throw new RedirectSignal(location);
}

export function notFound(): never {
  throw new Error("NEXT_NOT_FOUND");
}
