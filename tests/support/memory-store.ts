import { randomUUID } from "node:crypto";
import type { Account, AccountStore, Snapshot, StoredAccount } from "@/server/store";

/** An in-memory AccountStore with the same uniqueness and expiry rules as the Postgres tables. */
export function memoryStore() {
  const accounts = new Map<string, StoredAccount>();
  const sessions = new Map<string, { accountId: string; expiresAt: Date }>();
  const snapshots = new Map<string, { revision: number; data: string }>();
  const attempts = new Map<string, { windowStart: Date; count: number }>();
  const key = (hash: Buffer) => hash.toString("hex");

  const store: AccountStore = {
    async createAccount(username, passwordHash) {
      if (accounts.has(username)) return null;
      const account: StoredAccount = { id: randomUUID(), username, passwordHash };
      accounts.set(username, account);
      return { id: account.id, username };
    },
    async findAccount(username) {
      return accounts.get(username);
    },
    async createSession(tokenHash, accountId, expiresAt) {
      sessions.set(key(tokenHash), { accountId, expiresAt });
    },
    async findSession(tokenHash, now) {
      const session = sessions.get(key(tokenHash));
      if (!session || session.expiresAt <= now) return undefined;
      const account = [...accounts.values()].find((entry) => entry.id === session.accountId);
      return account ? ({ id: account.id, username: account.username } satisfies Account) : undefined;
    },
    async deleteSession(tokenHash) {
      sessions.delete(key(tokenHash));
    },
    async deleteExpiredSessions(accountId, now) {
      for (const [id, session] of sessions) {
        if (session.accountId === accountId && session.expiresAt <= now) sessions.delete(id);
      }
    },
    async readSnapshot(accountId, knownRevision) {
      const stored = snapshots.get(accountId);
      if (!stored) return { revision: 0 };
      const snapshot: Snapshot = { revision: stored.revision };
      if (stored.revision !== knownRevision) snapshot.data = stored.data;
      return snapshot;
    },
    async writeSnapshot(accountId, baseRevision, data) {
      const current = snapshots.get(accountId)?.revision ?? 0;
      if (current !== baseRevision) return { ok: false, revision: current };
      snapshots.set(accountId, { revision: current + 1, data });
      return { ok: true, revision: current + 1 };
    },
    async hitRateLimit(bucket, windowSeconds, now) {
      const id = key(bucket);
      const windowMs = windowSeconds * 1000;
      const existing = attempts.get(id);
      const entry =
        existing && existing.windowStart.getTime() > now.getTime() - windowMs
          ? { windowStart: existing.windowStart, count: existing.count + 1 }
          : { windowStart: now, count: 1 };
      attempts.set(id, entry);
      return { count: entry.count, resetAt: new Date(entry.windowStart.getTime() + windowMs) };
    },
  };

  return { store, accounts, sessions, snapshots, attempts };
}
