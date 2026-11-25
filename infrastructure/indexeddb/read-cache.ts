/*
 * Shares the big whole-store reads between read-only queries until the data
 * changes (TSD D-037).
 *
 * Most screens run several queries at once (the Dashboard runs about eight),
 * and each reads whole stores. The browser serves those reads one after
 * another, so at 7,000 words the same rows were fetched eight times over and
 * the Dashboard took about 5 s to show anything.
 *
 * How it stays correct:
 * - Only `all()` on the four large stores is shared, and only inside `read()`.
 *   Writes (`run`) always read live rows in their own transaction.
 * - The four stores are loaded together, in their own transaction, BEFORE the
 *   query's transaction opens. Inside the query every shared `all()` is then an
 *   already-settled promise, so the query's transaction never sits idle
 *   waiting on something outside it, which would let IndexedDB auto-commit it
 *   and make its next `find()` fail.
 * - Every write through this wrapper, every `invalidate()` (another tab wrote)
 *   and `clear()` drops the snapshot. A load that started before is never
 *   served afterwards.
 * - Shared rows are frozen, so a query that tried to edit one would throw
 *   instead of silently changing what other queries see.
 */
import type { ArchiveOptions, LexiDatabase, LexiStores } from "@/application/repositories";
import type { Concept, LanguageEntry, ListMembership, ReviewState } from "@/domain/entities";

type Snapshot = {
  concepts: readonly Concept[];
  languageEntries: readonly LanguageEntry[];
  reviewStates: readonly ReviewState[];
  listMemberships: readonly ListMembership[];
};

export type CachedDatabase = {
  db: LexiDatabase;
  /** Drops the shared snapshot. Call it when another tab reports a write. */
  invalidate(): void;
};

function frozen<T>(rows: T[]): readonly T[] {
  for (const row of rows) Object.freeze(row);
  return Object.freeze(rows);
}

function live<T extends { archivedAt?: string }>(rows: readonly T[], options?: ArchiveOptions): T[] {
  return options?.includeArchived ? [...rows] : rows.filter((row) => row.archivedAt === undefined);
}

export function withReadCache(database: LexiDatabase): CachedDatabase {
  let snapshot: Promise<Snapshot> | null = null;

  const invalidate = () => {
    snapshot = null;
  };

  function load(): Promise<Snapshot> {
    if (snapshot) return snapshot;
    const pending = database.read(async (stores) => {
      const [concepts, languageEntries, reviewStates, listMemberships] = await Promise.all([
        stores.concepts.all({ includeArchived: true }),
        stores.languageEntries.all({ includeArchived: true }),
        stores.reviewStates.all(),
        stores.listMemberships.all(),
      ]);
      return {
        concepts: frozen(concepts),
        languageEntries: frozen(languageEntries),
        reviewStates: frozen(reviewStates),
        listMemberships: frozen(listMemberships),
      };
    });
    snapshot = pending;
    // A failed load is not kept, so the next query tries again.
    pending.catch(() => {
      if (snapshot === pending) snapshot = null;
    });
    return pending;
  }

  function sharing(stores: LexiStores, shared: Snapshot): LexiStores {
    return {
      ...stores,
      concepts: { ...stores.concepts, all: async (options) => live(shared.concepts, options) },
      languageEntries: { ...stores.languageEntries, all: async (options) => live(shared.languageEntries, options) },
      reviewStates: { ...stores.reviewStates, all: async () => [...shared.reviewStates] },
      listMemberships: { ...stores.listMemberships, all: async () => [...shared.listMemberships] },
    };
  }

  const db: LexiDatabase = {
    ...database,
    async read(work) {
      const shared = await load();
      return database.read((stores) => work(sharing(stores, shared)));
    },
    async run(work) {
      // Dropped on both sides: a load that starts during the write is not kept either.
      invalidate();
      try {
        return await database.run(work);
      } finally {
        invalidate();
      }
    },
    async clear() {
      invalidate();
      try {
        await database.clear();
      } finally {
        invalidate();
      }
    },
  };

  return { db, invalidate };
}
