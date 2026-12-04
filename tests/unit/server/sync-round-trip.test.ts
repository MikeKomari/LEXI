import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleRegister, type AuthDeps } from "@/server/auth-handlers";
import { BASE_REVISION_HEADER, handlePull, handlePush } from "@/server/sync-handlers";
import { httpSyncRemote } from "@/lib/account-client";
import { emptyBackup, type Backup } from "@/domain/backup";
import { CONCEPT } from "../../fixtures/vocabulary";
import { memoryStore } from "../../support/memory-store";

/*
 * The browser client against the real handlers, so the header the client
 * sends and the format the server answers in cannot drift apart. A first
 * pull on a new device is the case that carries the whole vocabulary.
 */

const ORIGIN = "https://lexi.example";
const concepts = Array.from({ length: 40 }, (_, index) => ({ ...CONCEPT, id: `cpt_${index}` }));
const LARGE: Backup = { ...emptyBackup("2026-10-28T08:00:00.000Z", "0.1.0"), concepts };

let deps: AuthDeps;
let cookie: string;
let lastPullHeaders: Headers | undefined;

beforeEach(async () => {
  deps = { store: memoryStore().store };
  const registered = await handleRegister(
    new Request(`${ORIGIN}/api/auth/register`, {
      method: "POST",
      headers: { origin: ORIGIN, host: "lexi.example" },
      body: JSON.stringify({ username: "mike", password: "long enough" }),
    }),
    deps,
  );
  cookie = (registered.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  await handlePush(
    new Request(`${ORIGIN}/api/sync`, {
      method: "PUT",
      headers: { cookie, origin: ORIGIN, host: "lexi.example", "content-type": "application/gzip", [BASE_REVISION_HEADER]: "0" },
      body: gzipSync(JSON.stringify(LARGE)),
    }),
    deps,
  );

  vi.stubGlobal("fetch", async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set("cookie", cookie);
    headers.set("accept-encoding", "gzip, deflate, br");
    lastPullHeaders = headers;
    return handlePull(new Request(`${ORIGIN}${path}`, { ...init, headers }), deps);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("first sync on a new device", () => {
  it("downloads the whole vocabulary as a gzip file and unzips it", async () => {
    const snapshot = await httpSyncRemote().pull(null);
    expect(lastPullHeaders?.get("x-lexi-accept-gzip")).toBe("1");
    expect(snapshot.revision).toBe(1);
    expect((snapshot.snapshot as Backup).concepts).toEqual(concepts);
  });

  it("falls back to plain JSON where the browser cannot unzip", async () => {
    vi.stubGlobal("DecompressionStream", undefined);
    const snapshot = await httpSyncRemote().pull(null);
    expect(lastPullHeaders?.has("x-lexi-accept-gzip")).toBe(false);
    expect((snapshot.snapshot as Backup).concepts).toEqual(concepts);
  });
});
