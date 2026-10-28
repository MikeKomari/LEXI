/*
 * The browser's side of /api/auth. Every call resolves to a plain result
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
