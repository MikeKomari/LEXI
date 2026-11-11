import type { Pool } from "pg";
import type { Account, AccountStore, Snapshot, StoredAccount } from "./store";

/** Postgres error code for a unique constraint violation. */
const UNIQUE_VIOLATION = "23505";

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === UNIQUE_VIOLATION;
}

export function postgresStore(pool: Pool): AccountStore {
  return {
    async createAccount(username, passwordHash) {
      try {
        const result = await pool.query<Account>(
          `INSERT INTO lexi.accounts (username, password_hash) VALUES ($1, $2)
           RETURNING id, username`,
          [username, passwordHash],
        );
        return result.rows[0] ?? null;
      } catch (error) {
        if (isUniqueViolation(error)) return null;
        throw error;
      }
    },

    async findAccount(username) {
      const result = await pool.query<StoredAccount>(
        `SELECT id, username, password_hash AS "passwordHash" FROM lexi.accounts WHERE username = $1`,
        [username],
      );
      return result.rows[0];
    },

    async createSession(tokenHash, accountId, expiresAt) {
      await pool.query(
        `INSERT INTO lexi.sessions (token_hash, account_id, expires_at) VALUES ($1, $2, $3)`,
        [tokenHash, accountId, expiresAt],
      );
    },

    async findSession(tokenHash, now) {
      const result = await pool.query<Account>(
        `SELECT a.id, a.username
           FROM lexi.sessions s JOIN lexi.accounts a ON a.id = s.account_id
          WHERE s.token_hash = $1 AND s.expires_at > $2`,
        [tokenHash, now],
      );
      return result.rows[0];
    },

    async deleteSession(tokenHash) {
      await pool.query(`DELETE FROM lexi.sessions WHERE token_hash = $1`, [tokenHash]);
    },

    async deleteExpiredSessions(accountId, now) {
      await pool.query(`DELETE FROM lexi.sessions WHERE account_id = $1 AND expires_at <= $2`, [accountId, now]);
    },

    async readSnapshot(accountId, knownRevision = -1) {
      // data::text hands the JSON straight back, without parsing it here only to serialise it again.
      const result = await pool.query<{ revision: string; data: string | null }>(
        `SELECT revision, CASE WHEN revision = $2 THEN NULL ELSE data::text END AS data
           FROM lexi.snapshots WHERE account_id = $1`,
        [accountId, knownRevision],
      );
      const row = result.rows[0];
      if (!row) return { revision: 0 };
      const snapshot: Snapshot = { revision: Number(row.revision) };
      if (row.data !== null) snapshot.data = row.data;
      return snapshot;
    },

    async writeSnapshot(accountId, baseRevision, data) {
      // Each branch is one statement, so the revision check and the write are atomic
      // even through PgBouncer's transaction pooling.
      const result =
        baseRevision === 0
          ? await pool.query<{ revision: string }>(
              `INSERT INTO lexi.snapshots (account_id, revision, data) VALUES ($1, 1, $2::jsonb)
               ON CONFLICT (account_id) DO NOTHING RETURNING revision`,
              [accountId, data],
            )
          : await pool.query<{ revision: string }>(
              `UPDATE lexi.snapshots SET data = $3::jsonb, revision = revision + 1, updated_at = now()
                WHERE account_id = $1 AND revision = $2 RETURNING revision`,
              [accountId, baseRevision, data],
            );
      const written = result.rows[0];
      if (written) return { ok: true, revision: Number(written.revision) };
      const current = await pool.query<{ revision: string }>(
        `SELECT revision FROM lexi.snapshots WHERE account_id = $1`,
        [accountId],
      );
      return { ok: false, revision: Number(current.rows[0]?.revision ?? 0) };
    },

    async hitRateLimit(bucket, windowSeconds, now) {
      // One statement, so concurrent attempts cannot both read the old count.
      // Inside SET, `a.` names the row as it was before this update.
      const result = await pool.query<{ count: number; window_start: Date }>(
        `INSERT INTO lexi.auth_attempts AS a (bucket, window_start, count) VALUES ($1, $2, 1)
         ON CONFLICT (bucket) DO UPDATE SET
           count = CASE WHEN a.window_start <= $2::timestamptz - make_interval(secs => $3::double precision)
                        THEN 1 ELSE a.count + 1 END,
           window_start = CASE WHEN a.window_start <= $2::timestamptz - make_interval(secs => $3::double precision)
                               THEN $2::timestamptz ELSE a.window_start END
         RETURNING count, window_start`,
        [bucket, now, windowSeconds],
      );
      const row = result.rows[0]!;
      // Keep the table small: about one attempt in a hundred clears windows over a day old.
      // Not awaited: housekeeping must never delay or fail the log in it rides on.
      if (Math.random() < 0.01) {
        pool
          .query(`DELETE FROM lexi.auth_attempts WHERE window_start < $1`, [new Date(now.getTime() - PRUNE_AFTER_MS)])
          .catch((error: unknown) =>
            console.error("Pruning auth_attempts failed:", error instanceof Error ? error.message : error),
          );
      }
      return { count: row.count, resetAt: new Date(row.window_start.getTime() + windowSeconds * 1000) };
    },
  };
}

/** Longer than any window in server/rate-limit.ts, so pruning never cuts one short. */
const PRUNE_AFTER_MS = 24 * 60 * 60 * 1000;
