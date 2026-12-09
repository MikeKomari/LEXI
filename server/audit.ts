/*
 * Security audit trail for the account routes (D-039).
 *
 * The handlers only know this small port, so tests pass a recorder and the
 * handlers never import the Catena SDK. `server/audit-catena.ts` is the real
 * sink, wired in `server/runtime.ts`.
 *
 * What an event may hold: the account id, the action, the outcome, a short
 * reason code, and the client address and user agent. Never a username typed
 * into a form, a password, a session token, a sign-up code or vocabulary data.
 */

export type AuditAction = "user.signup" | "user.login" | "user.logout";

export type AuditEvent = {
  action: AuditAction;
  /** The account id, or "unknown" when the attempt matched no account. */
  accountId: string;
  outcome: "success" | "failure";
  /** A short code such as "invalid_credentials" or "rate_limited". */
  reason?: string;
};

/** Records one event. Must never throw and never wait on the network. */
export type AuditSink = (event: AuditEvent, request: Request) => void;

/** What the request adds to an event: the client address and user agent. */
export function auditContext(request: Request) {
  const ip =
    request.headers.get("x-real-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    undefined;
  return {
    ip,
    user_agent: request.headers.get("user-agent") || undefined,
    request_id: request.headers.get("x-vercel-id") || undefined,
  };
}
