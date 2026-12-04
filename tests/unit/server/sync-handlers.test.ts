import { gunzipSync, gzipSync } from "node:zlib";
import { beforeEach, describe, expect, it } from "vitest";
import { handleRegister, type AuthDeps } from "@/server/auth-handlers";
import {
  ACCEPT_GZIP_HEADER,
  BASE_REVISION_HEADER,
  MAX_STORED_GZIP_BYTES,
  MAX_UPLOAD_BYTES,
  handlePull,
  handlePush,
} from "@/server/sync-handlers";
import { emptyBackup, type Backup } from "@/domain/backup";
import { CONCEPT } from "../../fixtures/vocabulary";
import { memoryStore } from "../../support/memory-store";

const ORIGIN = "https://lexi.example";
const BACKUP: Backup = { ...emptyBackup("2026-10-28T08:00:00.000Z", "0.1.0"), concepts: [CONCEPT] };

let deps: AuthDeps;
let snapshots: ReturnType<typeof memoryStore>["snapshots"];
let cookie: string;

beforeEach(async () => {
  const memory = memoryStore();
  deps = { store: memory.store };
  snapshots = memory.snapshots;
  const response = await handleRegister(
    new Request(`${ORIGIN}/api/auth/register`, {
      method: "POST",
      headers: { origin: ORIGIN, host: "lexi.example" },
      body: JSON.stringify({ username: "mike", password: "long enough" }),
    }),
    deps,
  );
  cookie = (response.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
});

function pull(query = "", headers: Record<string, string> = {}): Request {
  return new Request(`${ORIGIN}/api/sync${query}`, { headers: { cookie, ...headers } });
}

function push(body: BodyInit, base: string | null, headers: Record<string, string> = {}): Request {
  return new Request(`${ORIGIN}/api/sync`, {
    method: "PUT",
    headers: {
      cookie,
      origin: ORIGIN,
      host: "lexi.example",
      "content-type": "application/json",
      ...(base === null ? {} : { [BASE_REVISION_HEADER]: base }),
      ...headers,
    },
    body,
  });
}

describe("sync routes", () => {
  it("needs a session", async () => {
    cookie = "lexi_session=forged";
    expect((await handlePull(pull(), deps)).status).toBe(401);
    expect((await handlePush(push(JSON.stringify(BACKUP), "0"), deps)).status).toBe(401);
  });

  it("starts at revision 0 with no copy", async () => {
    expect(await (await handlePull(pull(), deps)).json()).toEqual({ revision: 0 });
  });

  it("stores a gzipped upload and hands it back, gzipped, to the next device", async () => {
    const concepts = Array.from({ length: 40 }, (_, index) => ({ ...CONCEPT, id: `cpt_${index}` }));
    const large: Backup = { ...BACKUP, concepts };
    const stored = await handlePush(
      push(gzipSync(JSON.stringify(large)), "0", { "content-type": "application/gzip" }),
      deps,
    );
    expect(stored.status).toBe(200);
    expect(await stored.json()).toEqual({ revision: 1 });

    const response = await handlePull(pull("", { [ACCEPT_GZIP_HEADER]: "1", "accept-encoding": "gzip, br" }), deps);
    // A gzip file, not Content-Encoding: the framework would compress an encoded JSON reply a second time.
    expect(response.headers.get("content-type")).toBe("application/gzip");
    expect(response.headers.get("content-encoding")).toBeNull();
    const body = JSON.parse(gunzipSync(Buffer.from(await response.arrayBuffer())).toString("utf8"));
    expect(body.revision).toBe(1);
    expect(body.snapshot.concepts).toEqual(concepts);
  });

  it("sends plain JSON to a browser that cannot unzip, whatever Accept-Encoding says", async () => {
    const concepts = Array.from({ length: 40 }, (_, index) => ({ ...CONCEPT, id: `cpt_${index}` }));
    await handlePush(push(JSON.stringify({ ...BACKUP, concepts }), "0"), deps);

    const response = await handlePull(pull("", { "accept-encoding": "gzip, br" }), deps);
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(response.headers.get("content-encoding")).toBeNull();
    expect((await response.json()).snapshot.concepts).toEqual(concepts);
  });

  it("sends only the revision when the device already holds it", async () => {
    await handlePush(push(JSON.stringify(BACKUP), "0"), deps);
    expect(await (await handlePull(pull("?known=1"), deps)).json()).toEqual({ revision: 1 });
    expect((await (await handlePull(pull("?known=0"), deps)).json()).snapshot).toBeDefined();
  });

  it("refuses an upload based on a revision that is no longer current", async () => {
    await handlePush(push(JSON.stringify(BACKUP), "0"), deps);
    const stale = await handlePush(push(JSON.stringify(emptyBackup(BACKUP.exportedAt, "0.1.0")), "0"), deps);
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ error: { code: "conflict" }, revision: 1 });
    expect(JSON.parse([...snapshots.values()][0]!.data).concepts).toEqual([CONCEPT]);
  });

  it("stores only copies that pass backup validation", async () => {
    const broken = { ...BACKUP, languageEntries: [{ id: "ent_x", conceptId: "cpt_missing" }] };
    const response = await handlePush(push(JSON.stringify(broken), "0"), deps);
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: { code: "invalid-backup" } });
    expect(snapshots.size).toBe(0);
  });

  it("rejects a missing base revision, bad JSON and bad gzip", async () => {
    expect((await handlePush(push(JSON.stringify(BACKUP), null), deps)).status).toBe(400);
    expect((await handlePush(push(JSON.stringify(BACKUP), "-1"), deps)).status).toBe(400);
    expect((await handlePush(push("{not json", "0"), deps)).status).toBe(400);
    expect((await handlePush(push("not gzip", "0", { "content-type": "application/gzip" }), deps)).status).toBe(400);
  });

  it("refuses oversized uploads and gzip bombs", async () => {
    const big = push("x".repeat(MAX_UPLOAD_BYTES + 1), "0");
    expect((await handlePush(big, deps)).status).toBe(413);

    const bomb = gzipSync(Buffer.alloc(20 * 1024 * 1024, 32));
    expect(bomb.length).toBeLessThan(MAX_UPLOAD_BYTES);
    const response = await handlePush(push(bomb, "0", { "content-type": "application/gzip" }), deps);
    expect(response.status).toBe(413);
  });

  it("refuses a chunked upload once it passes the limit, without a Content-Length to go on", async () => {
    const chunk = new Uint8Array(1024 * 1024).fill(120);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1;
        if (sent > 6) controller.close();
        else controller.enqueue(chunk);
      },
    });
    const request = new Request(`${ORIGIN}/api/sync`, {
      method: "PUT",
      headers: { cookie, origin: ORIGIN, host: "lexi.example", [BASE_REVISION_HEADER]: "0" },
      body,
      duplex: "half",
    } as RequestInit);
    expect((await handlePush(request, deps)).status).toBe(413);
    expect(sent).toBeLessThan(7);
  });

  it("refuses a valid copy too large to download again", async () => {
    // Random-ish text barely compresses, so a few MB of notes exceed the stored cap.
    const noise = Array.from({ length: 900_000 }, (_, index) => ((index * 2654435761) >>> 0).toString(36)).join("");
    const heavy: Backup = { ...BACKUP, concepts: [{ ...CONCEPT, notes: noise }] };
    const upload = gzipSync(JSON.stringify(heavy));
    expect(upload.length).toBeGreaterThan(MAX_STORED_GZIP_BYTES);
    expect(upload.length).toBeLessThan(MAX_UPLOAD_BYTES);
    const response = await handlePush(push(upload, "0", { "content-type": "application/gzip" }), deps);
    expect(response.status).toBe(413);
    expect(snapshots.size).toBe(0);
  });

  it("refuses an upload from another site", async () => {
    const response = await handlePush(push(JSON.stringify(BACKUP), "0", { origin: "https://evil.example" }), deps);
    expect(response.status).toBe(403);
    expect(snapshots.size).toBe(0);
  });
});
