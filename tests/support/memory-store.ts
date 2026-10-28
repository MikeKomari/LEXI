import { randomUUID } from "node:crypto";
import type { Account, AccountStore, StoredAccount } from "@/server/store";

/** An in-memory AccountStore with the same uniqueness and expiry rules as the Postgres tables. */
export function memoryStore() {
  const accounts = new Map<string, StoredAccount>();
  const sessions = new Map<string, { accountId: string; expiresAt: Date }>();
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
  };

  return { store, accounts, sessions };
}
