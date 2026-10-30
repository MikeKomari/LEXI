import { readFileSync } from "node:fs";
import { Pool, type PoolConfig } from "pg";

/*
 * The app reaches Postgres through PgBouncer in transaction mode (see the
 * db-project runbook). That rules out session state: every query names its
 * schema (`lexi.`) instead of relying on search_path, and nothing uses LISTEN,
 * advisory locks or named prepared statements.
 */

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super("DATABASE_URL is not set, so accounts and sync are switched off.");
    this.name = "DatabaseNotConfiguredError";
  }
}

/** PGSSLROOTCERT holds either the PEM text itself (Vercel) or a path to it (a laptop). */
function readCertificate(value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (value.includes("-----BEGIN")) return value.replace(/\\n/g, "\n");
  return readFileSync(value, "utf8");
}

/**
 * Turns a libpq-style URL into node-postgres options. `sslmode` and
 * `sslrootcert` are taken out and applied here, because node-postgres reads
 * `sslmode=require` as full verification and `sslrootcert` only as a file.
 *
 * - `verify-full` (the default): TLS, certificate checked against the CA and host.
 * - `require` / `no-verify`: TLS without checking who answers. Only for an SSH tunnel to localhost.
 * - `disable`: no TLS.
 */
export function connectionConfig(url: string, rootCertificate?: string): PoolConfig {
  const parsed = new URL(url);
  const mode = parsed.searchParams.get("sslmode") ?? "verify-full";
  const certificate = readCertificate(rootCertificate ?? parsed.searchParams.get("sslrootcert") ?? undefined);
  parsed.searchParams.delete("sslmode");
  parsed.searchParams.delete("sslrootcert");

  let ssl: PoolConfig["ssl"];
  if (mode === "disable") {
    ssl = false;
  } else if (mode === "require" || mode === "no-verify" || mode === "prefer") {
    ssl = { rejectUnauthorized: false };
  } else {
    ssl = { rejectUnauthorized: true, ...(certificate ? { ca: certificate } : {}) };
  }

  return {
    connectionString: parsed.toString(),
    ssl,
    // Serverless instances each hold their own pool, and the pooler in front
    // caps real connections anyway, so a few per instance is plenty.
    max: 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 8_000,
  };
}

const holder = globalThis as typeof globalThis & { lexiPool?: Pool };

/** One pool per server process, kept across hot reloads in development. */
export function database(): Pool {
  if (holder.lexiPool) return holder.lexiPool;
  const url = process.env.DATABASE_URL;
  if (!url) throw new DatabaseNotConfiguredError();

  const pool = new Pool(connectionConfig(url, process.env.PGSSLROOTCERT));
  // An idle client losing its connection must not take the server down with it.
  pool.on("error", (error) => console.error("Postgres pool error:", error.message));
  holder.lexiPool = pool;
  return pool;
}
