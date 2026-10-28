import type { Pool } from "pg";
import type { Account, AccountStore, StoredAccount } from "./store";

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
  };
}
