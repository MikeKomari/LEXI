#!/usr/bin/env node
/*
 * Applies server/migrations/*.sql in name order, each in its own transaction,
 * and records them in lexi.schema_migrations so a second run does nothing.
 *
 * It connects with DIRECT_URL (lexi_owner through the SSH tunnel), never the
 * pooled DATABASE_URL: lexi_app has no DDL rights and PgBouncer's transaction
 * mode is no place for schema changes. See the db-project runbook, section 6.
 *
 *   db-tunnel -d && npm run db:migrate
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

const url = process.env.DIRECT_URL;
if (!url) {
  console.error("DIRECT_URL is not set. Add it to .env.local (see the db-project runbook).");
  process.exit(1);
}

// Same sslmode handling as server/db.ts: node-postgres would read `require` as full verification.
const parsed = new URL(url);
const mode = parsed.searchParams.get("sslmode") ?? "verify-full";
const rootCert = process.env.PGSSLROOTCERT ?? parsed.searchParams.get("sslrootcert");
parsed.searchParams.delete("sslmode");
parsed.searchParams.delete("sslrootcert");
const ssl =
  mode === "disable"
    ? false
    : mode === "require" || mode === "no-verify" || mode === "prefer"
      ? { rejectUnauthorized: false }
      : {
          rejectUnauthorized: true,
          ...(rootCert
            ? { ca: rootCert.includes("-----BEGIN") ? rootCert : readFileSync(rootCert, "utf8") }
            : {}),
        };

const directory = join(import.meta.dirname, "..", "server", "migrations");
const files = readdirSync(directory).filter((name) => name.endsWith(".sql")).sort();

const client = new pg.Client({ connectionString: parsed.toString(), ssl });
await client.connect();
try {
  await client.query(`CREATE TABLE IF NOT EXISTS lexi.schema_migrations (
    name       text        PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`);
  const done = new Set((await client.query("SELECT name FROM lexi.schema_migrations")).rows.map((row) => row.name));

  for (const name of files) {
    if (done.has(name)) continue;
    await client.query("BEGIN");
    try {
      await client.query(readFileSync(join(directory, name), "utf8"));
      await client.query("INSERT INTO lexi.schema_migrations (name) VALUES ($1)", [name]);
      await client.query("COMMIT");
      console.log(`applied ${name}`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw new Error(`${name} failed: ${error.message}`);
    }
  }
  console.log("Database is up to date.");
} finally {
  await client.end();
}
