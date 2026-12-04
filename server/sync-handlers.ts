import { gunzipSync, gzipSync } from "node:zlib";
import { parseBackup } from "@/domain/backup";
import { currentAccount, type AuthDeps } from "./auth-handlers";
import { crossOriginResponse, errorResponse, isSameOrigin, json, readLimited } from "./http";

/*
 * GET and PUT /api/sync. The server keeps one copy of each account's
 * vocabulary, in the lexi-backup format, and a revision number. The browser
 * does all merging (application/sync.ts); the server only refuses a write
 * based on a revision that is no longer current, so nothing is overwritten
 * unseen.
 */

export const BASE_REVISION_HEADER = "x-lexi-base-revision";
/**
 * Sent by a browser that can unzip a download itself (DecompressionStream).
 * The pull then answers as an application/gzip file rather than with
 * Content-Encoding: gzip, because Next.js and hosting platforms compress
 * JSON responses again on the way out and the browser only undoes one layer.
 * Files of type application/gzip are left alone.
 */
export const ACCEPT_GZIP_HEADER = "x-lexi-accept-gzip";
/** Below Vercel's 4.5 MB request limit. Uploads are gzipped, so this holds a large vocabulary. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
/**
 * What an upload may expand to, which also defuses a gzip bomb. A vocabulary
 * of a few thousand words with examples and review history is well under it,
 * and the copies a request holds in memory while validating stay modest.
 */
export const MAX_SNAPSHOT_BYTES = 16 * 1024 * 1024;
/**
 * The largest stored copy, gzipped. Downloads go out gzipped against the same
 * 4.5 MB response cap, and Postgres prints jsonb with extra spaces, so this
 * leaves room: a copy that could be stored but not read back would lock every
 * device out of syncing.
 */
export const MAX_STORED_GZIP_BYTES = 3.5 * 1024 * 1024;

function notSignedIn(): Response {
  return errorResponse(401, "unauthenticated", "Log in to sync.");
}

/**
 * The stored copy, or only its revision when `?known=` already matches it.
 * The JSON text from the database is spliced in rather than parsed and
 * re-serialised, and gzipped here because Vercel caps function responses at
 * 4.5 MB before its own compression runs. It goes out as an application/gzip
 * file, never with Content-Encoding: gzip, which the framework would gzip a
 * second time (see ACCEPT_GZIP_HEADER).
 */
export async function handlePull(request: Request, deps: AuthDeps): Promise<Response> {
  const account = await currentAccount(request, deps);
  if (!account) return notSignedIn();

  const known = new URL(request.url).searchParams.get("known");
  const knownRevision = known !== null && /^\d+$/.test(known) ? Number(known) : undefined;
  const snapshot = await deps.store.readSnapshot(account.id, knownRevision);

  const body =
    snapshot.data === undefined
      ? JSON.stringify({ revision: snapshot.revision })
      : `{"revision":${snapshot.revision},"snapshot":${snapshot.data}}`;
  const cacheControl = { "cache-control": "no-store" };
  if (request.headers.get(ACCEPT_GZIP_HEADER) === "1" && body.length > 1024) {
    return new Response(gzipSync(body), { headers: { ...cacheControl, "content-type": "application/gzip" } });
  }
  return new Response(body, { headers: { ...cacheControl, "content-type": "application/json" } });
}

async function readUpload(request: Request): Promise<{ ok: true; text: string } | { ok: false; response: Response }> {
  const tooLarge = () => ({
    ok: false as const,
    response: errorResponse(413, "too-large", "This vocabulary is too large to sync in one piece."),
  });
  const bytes = await readLimited(request, MAX_UPLOAD_BYTES);
  if (bytes === null) return tooLarge();

  if (!(request.headers.get("content-type") ?? "").startsWith("application/gzip")) {
    return { ok: true, text: bytes.toString("utf8") };
  }
  try {
    return { ok: true, text: gunzipSync(bytes, { maxOutputLength: MAX_SNAPSHOT_BYTES }).toString("utf8") };
  } catch (error) {
    if (error instanceof RangeError) return tooLarge();
    return { ok: false, response: errorResponse(400, "bad-request", "The upload is not valid gzip.") };
  }
}

/** Stores a new copy if `x-lexi-base-revision` is still the current revision; 409 otherwise. */
export async function handlePush(request: Request, deps: AuthDeps): Promise<Response> {
  if (!isSameOrigin(request)) return crossOriginResponse();
  const account = await currentAccount(request, deps);
  if (!account) return notSignedIn();

  const base = request.headers.get(BASE_REVISION_HEADER) ?? "";
  if (!/^\d+$/.test(base)) {
    return errorResponse(400, "bad-request", `Send the revision this copy is based on in ${BASE_REVISION_HEADER}.`);
  }

  const upload = await readUpload(request);
  if (!upload.ok) return upload.response;
  let raw: unknown;
  try {
    raw = JSON.parse(upload.text);
  } catch {
    return errorResponse(400, "bad-request", "The upload is not valid JSON.");
  }
  // The browser is not trusted either: only a backup that passes the same checks as a restore is stored.
  const backup = parseBackup(raw);
  if (!backup.ok) {
    return errorResponse(422, "invalid-backup", "This copy of the vocabulary did not pass validation.", {
      issues: backup.issues.slice(0, 10),
    });
  }

  const data = JSON.stringify(backup.value);
  if (gzipSync(data).length > MAX_STORED_GZIP_BYTES) {
    return errorResponse(413, "too-large", "This vocabulary is too large to sync in one piece.");
  }
  const written = await deps.store.writeSnapshot(account.id, Number(base), data);
  if (!written.ok) {
    return errorResponse(409, "conflict", "Another device synced first.", { revision: written.revision });
  }
  return json({ revision: written.revision });
}
