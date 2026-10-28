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

/**
 * Reads the body, giving up (null) as soon as it passes `maxBytes`. It counts
 * bytes as they stream in, so a chunked request with no Content-Length cannot
 * make a self-hosted server buffer without limit.
 */
export async function readLimited(request: Request, maxBytes: number): Promise<Buffer | null> {
  if (Number(request.headers.get("content-length") ?? "0") > maxBytes) return null;
  if (!request.body) return Buffer.alloc(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** Reads a small JSON body, or returns undefined when it is missing, too big or not JSON. */
export async function readJsonBody(request: Request, maxBytes = 4096): Promise<unknown> {
  const bytes = await readLimited(request, maxBytes);
  if (bytes === null) return undefined;
  try {
    return JSON.parse(bytes.toString("utf8")) as unknown;
  } catch {
    return undefined;
  }
}
