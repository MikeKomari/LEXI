import { timingSafeEqual } from "node:crypto";
import { parseCredentials } from "@/domain/account";
import { crossOriginResponse, errorResponse, isSameOrigin, json, readJsonBody } from "./http";
import type { AuditEvent, AuditSink } from "./audit";
import { hashPassword, verifyAgainstDecoy, verifyPassword } from "./password";
import {
  LOGIN_PER_ADDRESS,
  LOGIN_PER_USERNAME,
  REGISTER_PER_ADDRESS,
  clientAddress,
  overLimit,
  tooManyAttempts,
} from "./rate-limit";
import {
  clearedSessionCookie,
  createSessionToken,
  hashSessionToken,
  isSecureRequest,
  readSessionToken,
  sessionCookie,
  sessionExpiry,
} from "./session";
import type { Account, AccountStore } from "./store";

/*
 * Register, log in, log out and "who am I". Each handler takes plain Web
 * Request objects and its dependencies, so the route files stay one line and
 * the tests drive these directly with an in-memory store.
 */

export type AuthDeps = {
  store: AccountStore;
  /** When set, registering needs this code. Leave unset for open sign-up. */
  signupCode?: string;
  now?: () => Date;
  /** Security audit trail (D-039). Optional, so accounts work without it. */
  audit?: AuditSink;
};

function audit(deps: AuthDeps, request: Request, event: AuditEvent): void {
  deps.audit?.(event, request);
}

function clock(deps: AuthDeps): Date {
  return deps.now ? deps.now() : new Date();
}

function sameCode(given: unknown, expected: string): boolean {
  if (typeof given !== "string") return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function startSession(request: Request, deps: AuthDeps, account: Account, status: number): Promise<Response> {
  const now = clock(deps);
  const token = createSessionToken();
  await deps.store.deleteExpiredSessions(account.id, now);
  await deps.store.createSession(hashSessionToken(token), account.id, sessionExpiry(now));
  return json({ account }, status, { "set-cookie": sessionCookie(token, isSecureRequest(request)) });
}

/** The account behind the request's session cookie, if any. */
export async function currentAccount(request: Request, deps: AuthDeps): Promise<Account | undefined> {
  const token = readSessionToken(request);
  if (!token) return undefined;
  return deps.store.findSession(hashSessionToken(token), clock(deps));
}

export async function handleRegister(request: Request, deps: AuthDeps): Promise<Response> {
  if (!isSameOrigin(request)) return crossOriginResponse();
  // Before hashing, so a flood of sign-ups costs no scrypt work and cannot fill the database.
  const wait = await overLimit(deps.store, REGISTER_PER_ADDRESS, clientAddress(request), clock(deps));
  if (wait !== undefined) {
    audit(deps, request, { action: "user.signup", accountId: "unknown", outcome: "failure", reason: "rate_limited" });
    return tooManyAttempts(wait);
  }
  const body = await readJsonBody(request);
  const credentials = parseCredentials(body);
  if (!credentials.ok) {
    return errorResponse(400, "bad-request", credentials.message, { field: credentials.field });
  }
  if (deps.signupCode && !sameCode((body as { code?: unknown }).code, deps.signupCode)) {
    audit(deps, request, { action: "user.signup", accountId: "unknown", outcome: "failure", reason: "signup_code" });
    return errorResponse(403, "signup-code", "That sign-up code is not right.", { field: "code" });
  }

  const { username, password } = credentials.value;
  const account = await deps.store.createAccount(username, await hashPassword(password));
  if (!account) {
    return errorResponse(409, "username-taken", "That username is taken.", { field: "username" });
  }
  const response = await startSession(request, deps, account, 201);
  audit(deps, request, { action: "user.signup", accountId: account.id, outcome: "success" });
  return response;
}

export async function handleLogin(request: Request, deps: AuthDeps): Promise<Response> {
  if (!isSameOrigin(request)) return crossOriginResponse();
  const now = clock(deps);
  const addressWait = await overLimit(deps.store, LOGIN_PER_ADDRESS, clientAddress(request), now);
  if (addressWait !== undefined) {
    audit(deps, request, { action: "user.login", accountId: "unknown", outcome: "failure", reason: "rate_limited" });
    return tooManyAttempts(addressWait);
  }

  const credentials = parseCredentials(await readJsonBody(request));
  // The account id goes in the event only when the username exists; the typed
  // username never does, since people sometimes type a password into it.
  const wrong = (accountId = "unknown") => {
    audit(deps, request, { action: "user.login", accountId, outcome: "failure", reason: "invalid_credentials" });
    return errorResponse(401, "invalid-credentials", "Wrong username or password.");
  };
  // A malformed username or password cannot match any account, so it gets the same answer.
  if (!credentials.ok) return wrong();

  const { username, password } = credentials.value;
  // Counted whether or not the account exists, before any hashing, so the answer and its timing stay the same.
  const usernameWait = await overLimit(deps.store, LOGIN_PER_USERNAME, username, now);
  if (usernameWait !== undefined) {
    audit(deps, request, { action: "user.login", accountId: "unknown", outcome: "failure", reason: "rate_limited" });
    return tooManyAttempts(usernameWait);
  }
  const stored = await deps.store.findAccount(username);
  const matches = stored
    ? await verifyPassword(password, stored.passwordHash)
    : await verifyAgainstDecoy(password);
  if (!stored || !matches) return wrong(stored?.id);

  // Recorded only once the session exists, so a database failure is not logged as a sign-in.
  const response = await startSession(request, deps, { id: stored.id, username: stored.username }, 200);
  audit(deps, request, { action: "user.login", accountId: stored.id, outcome: "success" });
  return response;
}

export async function handleLogout(request: Request, deps: AuthDeps): Promise<Response> {
  if (!isSameOrigin(request)) return crossOriginResponse();
  const token = readSessionToken(request);
  if (token) {
    const hash = hashSessionToken(token);
    const account = deps.audit ? await deps.store.findSession(hash, clock(deps)) : undefined;
    await deps.store.deleteSession(hash);
    if (account) audit(deps, request, { action: "user.logout", accountId: account.id, outcome: "success" });
  }
  return json({ account: null }, 200, { "set-cookie": clearedSessionCookie(isSecureRequest(request)) });
}

export async function handleSession(request: Request, deps: AuthDeps): Promise<Response> {
  const account = await currentAccount(request, deps);
  return json({ account: account ?? null, signupCodeRequired: Boolean(deps.signupCode) });
}
