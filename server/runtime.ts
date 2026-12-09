import type { AuthDeps } from "./auth-handlers";
import { DatabaseNotConfiguredError, database } from "./db";
import { catenaAudit } from "./audit-catena";
import { errorResponse } from "./http";
import { postgresStore } from "./postgres-store";

/*
 * Wires the handlers to the real database for the route files. Anything that
 * goes wrong underneath (no DATABASE_URL, the database unreachable) becomes a
 * 503, so the client can tell "accounts are down" apart from "wrong password"
 * and keep working from the browser's own copy.
 */

export function authDeps(): AuthDeps {
  return {
    store: postgresStore(database()),
    signupCode: process.env.LEXI_SIGNUP_CODE || undefined,
    audit: catenaAudit,
  };
}

export async function withAccounts(handler: (deps: AuthDeps) => Promise<Response>): Promise<Response> {
  try {
    return await handler(authDeps());
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return errorResponse(503, "unavailable", "Accounts are not set up on this server.");
    }
    console.error("Account request failed:", error instanceof Error ? error.message : error);
    return errorResponse(503, "unavailable", "The account server is not reachable right now.");
  }
}
