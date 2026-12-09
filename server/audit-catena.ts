import "server-only";
import { after } from "next/server";
import { createAuditClient, type AuditClient } from "@mikekomari/catena";
import { auditContext, type AuditSink } from "./audit";

/*
 * Sends audit events to the owner's Catena server (D-039).
 *
 * Off unless CATENA_API_KEY and CATENA_ENDPOINT are both set. The client is
 * created on first use, not at import, because `next build` loads route
 * modules without secrets. `record` only queues; the batch is sent after the
 * response with `after()`, so a slow or down Catena never delays a sign-in.
 * If Catena stays down, the SDK keeps up to 10 000 events in memory and then
 * drops the oldest, logging the action name only.
 */

let client: AuditClient | null | undefined;

function getClient(): AuditClient | null {
  if (client !== undefined) return client;
  const apiKey = process.env.CATENA_API_KEY ?? "";
  const endpoint = process.env.CATENA_ENDPOINT ?? "";
  if (!apiKey || !endpoint) {
    client = null;
    return client;
  }
  try {
    client = createAuditClient({
      apiKey,
      endpoint,
      onDrop: (event, reason) => console.error(`[audit] dropped ${event.action}: ${reason}`),
    });
  } catch (error) {
    console.error(`[audit] disabled: ${error instanceof Error ? error.message : "bad configuration"}`);
    client = null;
  }
  return client;
}

export const catenaAudit: AuditSink = (event, request) => {
  const audit = getClient();
  if (!audit) return;
  try {
    audit.record({
      actor: { type: "user", id: event.accountId },
      action: event.action,
      target: { type: "account", id: event.accountId },
      outcome: event.outcome,
      context: auditContext(request),
      metadata: event.reason ? { reason: event.reason } : undefined,
    });
    after(() => audit.flush({ timeoutMs: 5000 }));
  } catch (error) {
    console.error(`[audit] not recorded ${event.action}: ${error instanceof Error ? error.message : "error"}`);
  }
};
