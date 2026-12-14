// Lets `node --test` import route handlers, Server Actions and the proxy as
// they ship.
//
//  - "@/x"                 -> <repo>/src/x(.ts|.tsx)
//  - "./x" in src/, tests/ -> the same file with its extension
//  - "next/server"         -> the real file (it works outside a request)
//  - "next/headers", "next/cache", "next/navigation" -> tests/helpers/next-stubs.ts.
//    Those three only work inside a Next request, so a test drives them
//    through the stand-in's cookie jar and recorder instead.
import { registerHooks } from "node:module";
import { existsSync, statSync } from "node:fs";
import { dirname, resolve as pathResolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = pathResolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SRC = pathResolve(ROOT, "src");
const TESTS = pathResolve(ROOT, "tests");
const NEXT_STUBS = pathToFileURL(pathResolve(TESTS, "helpers", "next-stubs.ts")).href;

function tryFile(base) {
  for (const ext of ["", ".ts", ".tsx", "/index.ts"]) {
    const candidate = base + ext;
    if (existsSync(candidate) && !statSync(candidate).isDirectory()) return candidate;
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (/^next\/(headers|cache|navigation)$/.test(specifier)) {
      return { url: NEXT_STUBS, shortCircuit: true };
    }
    if (specifier === "next/server") {
      const file = pathResolve(ROOT, "node_modules", "next", "server.js");
      return { url: pathToFileURL(file).href, shortCircuit: true };
    }
    if (specifier.startsWith("@/")) {
      const file = tryFile(pathResolve(SRC, specifier.slice(2)));
      if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
    }
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL?.startsWith("file:")
    ) {
      const parent = fileURLToPath(context.parentURL);
      if (parent.startsWith(SRC) || parent.startsWith(TESTS)) {
        const file = tryFile(pathResolve(dirname(parent), specifier));
        if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});
