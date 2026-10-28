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

export interface AccountStore {
  /** Returns null when the username is already taken. */
  createAccount(username: string, passwordHash: string): Promise<Account | null>;
  findAccount(username: string): Promise<StoredAccount | undefined>;

  createSession(tokenHash: Buffer, accountId: string, expiresAt: Date): Promise<void>;
  /** The account behind an unexpired session. */
  findSession(tokenHash: Buffer, now: Date): Promise<Account | undefined>;
  deleteSession(tokenHash: Buffer): Promise<void>;
  deleteExpiredSessions(accountId: string, now: Date): Promise<void>;
}
