import type { RemoteSnapshot, SyncRemote } from "@/application/sync";

/*
 * The browser's side of /api/auth and /api/sync. Every call resolves to a plain result
 * rather than throwing on a 4xx, so the forms can show the server's message
 * next to the field it names.
 */

export type AccountInfo = {
  id: string;
  username: string;
};

export type SessionInfo = {
  account: AccountInfo | null;
  signupCodeRequired: boolean;
};

export type AuthField = "username" | "password" | "code";

export type AuthResult =
  | { ok: true; account: AccountInfo }
  | { ok: false; message: string; field?: AuthField };

type ErrorBody = { error?: { code?: string; message?: string }; field?: AuthField };

const UNREACHABLE = "Could not reach the account server. Check your connection and try again.";

/** Thrown when the account server cannot answer at all (offline, 5xx). */
export class AccountServerError extends Error {
  constructor(message = UNREACHABLE) {
    super(message);
    this.name = "AccountServerError";
  }
}

async function send(path: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(path, { credentials: "same-origin", cache: "no-store", ...init });
  } catch {
    throw new AccountServerError();
  }
}

async function readError(response: Response): Promise<ErrorBody> {
  try {
    return (await response.json()) as ErrorBody;
  } catch {
    return {};
  }
}

export async function fetchSession(): Promise<SessionInfo> {
  const response = await send("/api/auth/session");
  if (!response.ok) {
    throw new AccountServerError((await readError(response)).error?.message ?? UNREACHABLE);
  }
  return (await response.json()) as SessionInfo;
}

async function postCredentials(path: string, body: Record<string, string>): Promise<AuthResult> {
  let response: Response;
  try {
    response = await send(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (error) {
    return { ok: false, message: (error as Error).message };
  }
  if (response.ok) {
    const { account } = (await response.json()) as { account: AccountInfo };
    return { ok: true, account };
  }
  const { error, field } = await readError(response);
  return { ok: false, message: error?.message ?? UNREACHABLE, ...(field ? { field } : {}) };
}

export function register(username: string, password: string, code?: string): Promise<AuthResult> {
  return postCredentials("/api/auth/register", { username, password, ...(code ? { code } : {}) });
}

export function logIn(username: string, password: string): Promise<AuthResult> {
  return postCredentials("/api/auth/login", { username, password });
}

export async function logOut(): Promise<void> {
  const response = await send("/api/auth/logout", { method: "POST" });
  if (!response.ok) throw new AccountServerError((await readError(response)).error?.message);
}

/** The session ended (expired or logged out elsewhere) while syncing. */
export class SessionExpiredError extends Error {
  constructor() {
    super("Your session has ended. Log in again to keep syncing.");
    this.name = "SessionExpiredError";
  }
}

/** Gzips the upload where the browser can, which keeps a large vocabulary under the server's size limit. */
async function compress(text: string): Promise<{ body: BodyInit; type: string }> {
  if (typeof CompressionStream === "undefined") return { body: text, type: "application/json" };
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return { body: await new Response(stream).blob(), type: "application/gzip" };
}

/** Sent only where the browser can unzip a download; the server then answers with an application/gzip file. */
function canUnzip(): boolean {
  return typeof DecompressionStream !== "undefined";
}

/** Reads a pull: a gzip file (unzipped here) or plain JSON, whichever the server chose. */
async function readSnapshot(response: Response): Promise<RemoteSnapshot> {
  if (!(response.headers.get("content-type") ?? "").startsWith("application/gzip")) {
    return (await response.json()) as RemoteSnapshot;
  }
  if (!response.body || !canUnzip()) throw new AccountServerError("This browser cannot unzip the synced words.");
  const text = await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).text();
  return JSON.parse(text) as RemoteSnapshot;
}

export function httpSyncRemote(): SyncRemote {
  return {
    async pull(knownRevision) {
      const query = knownRevision === null ? "" : `?known=${knownRevision}`;
      const response = await send(`/api/sync${query}`, canUnzip() ? { headers: { "x-lexi-accept-gzip": "1" } } : {});
      if (response.status === 401) throw new SessionExpiredError();
      if (!response.ok) throw new AccountServerError((await readError(response)).error?.message);
      return readSnapshot(response);
    },

    async push(backup, baseRevision) {
      const { body, type } = await compress(JSON.stringify(backup));
      const response = await send("/api/sync", {
        method: "PUT",
        headers: { "content-type": type, "x-lexi-base-revision": String(baseRevision) },
        body,
      });
      if (response.status === 401) throw new SessionExpiredError();
      if (response.status === 409) {
        const { revision } = (await response.json()) as { revision: number };
        return { ok: false, revision };
      }
      if (!response.ok) throw new AccountServerError((await readError(response)).error?.message);
      const { revision } = (await response.json()) as { revision: number };
      return { ok: true, revision };
    },
  };
}
