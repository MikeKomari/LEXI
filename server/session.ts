import { createHash, randomBytes } from "node:crypto";

/*
 * A session is a random token in an HttpOnly cookie. The database keeps only
 * its SHA-256, so a leaked sessions table cannot be replayed as cookies, and
 * logging out deletes the row, which ends the session at once.
 */

export const SESSION_COOKIE = "lexi_session";
/*
 * Over HTTPS the cookie carries the __Host- prefix, which browsers only accept
 * from this exact host with Secure and Path=/, so a sibling subdomain cannot
 * plant a session of its own choosing. Plain-HTTP development keeps the bare name.
 */
export const SECURE_SESSION_COOKIE = `__Host-${SESSION_COOKIE}`;

export function sessionCookieName(secure: boolean): string {
  return secure ? SECURE_SESSION_COOKIE : SESSION_COOKIE;
}

export const SESSION_DAYS = 30;
const SESSION_SECONDS = SESSION_DAYS * 24 * 60 * 60;

export function createSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string): Buffer {
  return createHash("sha256").update(token).digest();
}

export function sessionExpiry(now: Date): Date {
  return new Date(now.getTime() + SESSION_SECONDS * 1000);
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim();
  }
  return undefined;
}

/** Secure cookies need HTTPS; plain-HTTP development on localhost still works. */
export function isSecureRequest(request: Request): boolean {
  const forwarded = request.headers.get("x-forwarded-proto");
  if (forwarded) return forwarded.split(",")[0]?.trim() === "https";
  return new URL(request.url).protocol === "https:";
}

/** The session token, read only under the name this request's scheme allows. */
export function readSessionToken(request: Request): string | undefined {
  return readCookie(request, sessionCookieName(isSecureRequest(request)));
}

function cookie(value: string, maxAge: number, secure: boolean): string {
  return [
    `${sessionCookieName(secure)}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

export function sessionCookie(token: string, secure: boolean): string {
  return cookie(token, SESSION_SECONDS, secure);
}

export function clearedSessionCookie(secure: boolean): string {
  return cookie("", 0, secure);
}
