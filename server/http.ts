/*
 * Small helpers shared by the account and sync route handlers. Every error
 * answers with the same `{ error: { code, message } }` shape so the client
 * has one thing to read.
 */

export type ErrorCode =
  | "bad-request"
  | "invalid-credentials"
  | "username-taken"
  | "signup-code"
  | "unauthenticated"
  | "forbidden"
  | "conflict"
  | "too-large"
  | "invalid-backup"
  | "unavailable";

export function json(body: unknown, status = 200, headers: HeadersInit = {}): Response {
  const response = Response.json(body, { status, headers });
  // Account and sync answers are per-person and must never be cached.
  response.headers.set("cache-control", "no-store");
  return response;
}

export function errorResponse(
  status: number,
  code: ErrorCode,
  message: string,
  extra: Record<string, unknown> = {},
): Response {
  return json({ error: { code, message }, ...extra }, status);
}

/**
 * Blocks cross-site form posts and fetches. SameSite=Lax cookies already keep
 * the session off them; this also stops another site logging a visitor in to
 * an account of its choosing. Browsers send Origin on every POST and PUT, so a
 * missing header means a non-browser client, which has no cookie to abuse.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (origin === null) return true;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function crossOriginResponse(): Response {
  return errorResponse(403, "forbidden", "This request came from another site.");
}

/** Reads a small JSON body, or returns undefined when it is missing, too big or not JSON. */
export async function readJsonBody(request: Request, maxBytes = 4096): Promise<unknown> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > maxBytes) return undefined;
  const text = await request.text();
  if (text.length > maxBytes) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}
