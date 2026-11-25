import "fake-indexeddb/auto";
import { configure } from "@testing-library/dom";

// findBy and waitFor give up after one second by default, which a busy worker
// can exceed while a screen round-trips through fake-indexeddb.
configure({ asyncUtilTimeout: 5000 });

/*
 * Screens load the bundled word packs from /packs/… (TSD D-037). Tests have no
 * server, so those paths are read from public/ on disk; anything else goes to
 * the real fetch, which tests should not use.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const path = url.replace(/^https?:\/\/[^/]+/, "");
  if (path.startsWith("/packs/")) {
    try {
      const body = await readFile(join(process.cwd(), "public", path), "utf8");
      return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
    } catch {
      return new Response("Not found", { status: 404 });
    }
  }
  return realFetch(input, init);
}) as typeof fetch;
