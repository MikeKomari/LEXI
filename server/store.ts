/*
 * What the account routes need from storage. The routes only see this
 * interface: Postgres implements it in production (server/postgres-store.ts)
 * and the tests use an in-memory copy, so the route behaviour is tested
 * without a database.
 */

export type Account = {
  id: string;
  username: string;
};

export type StoredAccount = Account & {
  passwordHash: string;
};

export type Snapshot = {
  /** 0 when the account has never synced. */
  revision: number;
  /** The backup as JSON text. Left out when the caller already holds this revision. */
  data?: string;
};

export type SnapshotWrite = { ok: true; revision: number } | { ok: false; revision: number };

export interface AccountStore {
  /** Returns null when the username is already taken. */
  createAccount(username: string, passwordHash: string): Promise<Account | null>;
  findAccount(username: string): Promise<StoredAccount | undefined>;

  createSession(tokenHash: Buffer, accountId: string, expiresAt: Date): Promise<void>;
  /** The account behind an unexpired session. */
  findSession(tokenHash: Buffer, now: Date): Promise<Account | undefined>;
  deleteSession(tokenHash: Buffer): Promise<void>;
  deleteExpiredSessions(accountId: string, now: Date): Promise<void>;

  readSnapshot(accountId: string, knownRevision?: number): Promise<Snapshot>;
  /**
   * Stores `data` only if the stored revision is still `baseRevision` (0 for
   * the first write). Otherwise nothing changes and the current revision comes
   * back with `ok: false`.
   */
  writeSnapshot(accountId: string, baseRevision: number, data: string): Promise<SnapshotWrite>;

  /**
   * Counts one attempt against `bucket` in a fixed window of `windowSeconds`,
   * starting a new window when the old one has ended. Returns the count
   * including this attempt and when the current window ends.
   */
  hitRateLimit(bucket: Buffer, windowSeconds: number, now: Date): Promise<RateLimitHit>;
}

export type RateLimitHit = { count: number; resetAt: Date };
