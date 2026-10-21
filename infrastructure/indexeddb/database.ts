import {
  DEFAULT_DATABASE_NAME,
  type ArchiveOptions,
  type EntityRepository,
  type LegacyFieldSetRepository,
  type LexiDatabase,
  type LexiStores,
  type ListMembershipRepository,
  type OpenOptions,
  type ReviewLogRepository,
  type ReviewStateRepository,
} from "@/application/repositories";
import type {
  CaptureItem,
  Concept,
  Example,
  LanguageEntry,
  LegacyFieldSet,
  List,
  ListMembership,
  Relationship,
  ReviewLogEntry,
  ReviewState,
} from "@/domain/entities";
import type { EntityId, IsoTimestamp } from "@/domain/ids";
import { DATABASE_VERSION, STORE_DEFINITIONS, STORE_NAMES } from "./schema";

type Archivable = { id: EntityId; archivedAt?: IsoTimestamp };

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("Transaction aborted"));
    tx.onerror = () => reject(tx.error ?? new Error("Transaction failed"));
  });
}

/*
 * Requests on one transaction run in the order they were made, so a batch can
 * be queued in one go and awaited together instead of one round trip at a time.
 */
async function putAll<T>(store: IDBObjectStore, rows: readonly T[]): Promise<T[]> {
  await Promise.all(rows.map((row) => request(store.put(row))));
  return [...rows];
}

function openDatabase(name: string, factory: IDBFactory, onBlocked?: () => void): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = factory.open(name, DATABASE_VERSION);

    open.onupgradeneeded = () => {
      const db = open.result;
      for (const definition of STORE_DEFINITIONS) {
        if (db.objectStoreNames.contains(definition.name)) continue;
        const store = db.createObjectStore(definition.name, { keyPath: definition.keyPath });
        for (const index of definition.indexes ?? []) {
          store.createIndex(index.name, index.keyPath);
        }
      }
    };

    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error ?? new Error("Could not open the database"));
    // Blocked is not failure: a tab on an older build still holds the database.
    // The open stays queued and succeeds once that tab closes, so wait for it.
    open.onblocked = () => onBlocked?.();
  });
}

async function clearStore(store: IDBObjectStore): Promise<void> {
  await request(store.clear());
}

async function readOne<T>(store: IDBObjectStore, key: IDBValidKey): Promise<T | undefined> {
  return request<T | undefined>(store.get(key) as IDBRequest<T | undefined>);
}

function entityRepository<T extends Archivable>(store: IDBObjectStore): EntityRepository<T> {
  async function readAll(): Promise<T[]> {
    return request<T[]>(store.getAll() as IDBRequest<T[]>);
  }

  function keep(rows: readonly T[], options?: ArchiveOptions): T[] {
    return options?.includeArchived ? [...rows] : rows.filter((row) => row.archivedAt === undefined);
  }

  return {
    async all(options) {
      return keep(await readAll(), options);
    },

    async find(id) {
      return readOne<T>(store, id);
    },

    async put(entity) {
      await request(store.put(entity));
      return entity;
    },

    async putMany(entities) {
      return putAll(store, entities);
    },

    async archive(id, at) {
      const existing = await readOne<T>(store, id);
      if (!existing) {
        throw new Error(`No record with id "${id}" to archive`);
      }
      await request(store.put({ ...existing, archivedAt: at, updatedAt: at }));
    },

    async restore(id) {
      const existing = await readOne<T>(store, id);
      if (!existing) {
        throw new Error(`No record with id "${id}" to restore`);
      }
      const { archivedAt: _archived, ...rest } = existing;
      await request(store.put(rest));
    },

    async count(options) {
      if (options?.includeArchived) {
        return request(store.count());
      }
      return keep(await readAll(), options).length;
    },

    async where(index, key) {
      return request<T[]>(store.index(index).getAll(key) as IDBRequest<T[]>);
    },

    clear() {
      return clearStore(store);
    },
  };
}

function reviewLogRepository(store: IDBObjectStore): ReviewLogRepository {
  return {
    async all() {
      return request<ReviewLogEntry[]>(store.getAll() as IDBRequest<ReviewLogEntry[]>);
    },

    async add(entry) {
      await request(store.put(entry));
      return entry;
    },

    async putMany(entries) {
      return putAll(store, entries);
    },

    async remove(id) {
      await request(store.delete(id));
    },

    async since(from) {
      const range = IDBKeyRange.lowerBound(from);
      return request<ReviewLogEntry[]>(
        store.index("byReviewedAt").getAll(range) as IDBRequest<ReviewLogEntry[]>,
      );
    },

    clear() {
      return clearStore(store);
    },
  };
}

function reviewStateRepository(store: IDBObjectStore): ReviewStateRepository {
  return {
    async all() {
      return request<ReviewState[]>(store.getAll() as IDBRequest<ReviewState[]>);
    },

    async find(languageEntryId) {
      return readOne<ReviewState>(store, languageEntryId);
    },

    async forEntries(languageEntryIds) {
      const found = await Promise.all(languageEntryIds.map((id) => readOne<ReviewState>(store, id)));
      return found.filter((state): state is ReviewState => state !== undefined);
    },

    async put(state) {
      await request(store.put(state));
      return state;
    },

    async putMany(states) {
      return putAll(store, states);
    },

    async remove(languageEntryId) {
      await request(store.delete(languageEntryId));
    },

    clear() {
      return clearStore(store);
    },
  };
}

function listMembershipRepository(store: IDBObjectStore): ListMembershipRepository {
  const byList = store.index("byList");

  return {
    async all() {
      return request<ListMembership[]>(store.getAll() as IDBRequest<ListMembership[]>);
    },

    async forList(listId) {
      return request<ListMembership[]>(byList.getAll(listId) as IDBRequest<ListMembership[]>);
    },

    async put(membership) {
      await request(store.put(membership));
      return membership;
    },

    async putMany(memberships) {
      return putAll(store, memberships);
    },

    async remove(listId, targetId) {
      await request(store.delete([listId, targetId]));
    },

    clear() {
      return clearStore(store);
    },
  };
}

function legacyFieldSetRepository(store: IDBObjectStore): LegacyFieldSetRepository {
  return {
    async all() {
      return request<LegacyFieldSet[]>(store.getAll() as IDBRequest<LegacyFieldSet[]>);
    },

    async find(recordId) {
      return readOne<LegacyFieldSet>(store, recordId);
    },

    async put(fieldSet) {
      await request(store.put(fieldSet));
      return fieldSet;
    },

    async putMany(fieldSets) {
      return putAll(store, fieldSets);
    },

    clear() {
      return clearStore(store);
    },
  };
}

function buildStores(tx: IDBTransaction): LexiStores {
  return {
    concepts: entityRepository<Concept>(tx.objectStore("concepts")),
    languageEntries: entityRepository<LanguageEntry>(tx.objectStore("languageEntries")),
    examples: entityRepository<Example>(tx.objectStore("examples")),
    relationships: entityRepository<Relationship>(tx.objectStore("relationships")),
    captureItems: entityRepository<CaptureItem>(tx.objectStore("captureItems")),
    lists: entityRepository<List>(tx.objectStore("lists")),
    reviewStates: reviewStateRepository(tx.objectStore("reviewStates")),
    listMemberships: listMembershipRepository(tx.objectStore("listMemberships")),
    legacyFieldSets: legacyFieldSetRepository(tx.objectStore("legacyFieldSets")),
    reviewLog: reviewLogRepository(tx.objectStore("reviewLog")),
  };
}

export async function openLexiDatabase(options: OpenOptions = {}): Promise<LexiDatabase> {
  const name = options.name ?? DEFAULT_DATABASE_NAME;
  const factory = options.factory ?? globalThis.indexedDB;

  if (!factory) {
    throw new Error("IndexedDB is not available. Pass a factory, or run in a browser.");
  }

  const db = await openDatabase(name, factory, options.onBlocked);
  const storeNames = [...STORE_NAMES];

  /*
   * Another tab running a newer build asks to upgrade the schema. Holding this
   * connection open would block that upgrade forever, so let it go; this tab
   * then needs a reload, which the next failed transaction will surface.
   */
  db.onversionchange = () => db.close();

  async function transact<T>(
    mode: IDBTransactionMode,
    work: (stores: LexiStores) => Promise<T>,
  ): Promise<T> {
    const tx = db.transaction(storeNames, mode);
    const done = transactionDone(tx);
    const stores = buildStores(tx);

    try {
      const result = await work(stores);
      await done;
      return result;
    } catch (error) {
      done.catch(() => undefined);
      try {
        tx.abort();
      } catch {
        // The transaction already finished; nothing to roll back.
      }
      throw error;
    }
  }

  return {
    run(work) {
      return transact("readwrite", work);
    },

    read(work) {
      return transact("readonly", work);
    },

    async clear() {
      const tx = db.transaction(storeNames, "readwrite");
      const done = transactionDone(tx);
      for (const storeName of storeNames) {
        tx.objectStore(storeName).clear();
      }
      await done;
    },

    close() {
      db.close();
    },
  };
}

export function deleteLexiDatabase(name: string, factory: IDBFactory = globalThis.indexedDB): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = factory.deleteDatabase(name);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error("Could not delete the database"));

    // onblocked must not be treated as completion. It means another connection is
    // still open, so the delete has not happened yet and is still queued: it fires
    // onsuccess once that connection closes. Resolving here would report a success
    // that never occurred and leave the delete pending, and the next open of the
    // same name would then block behind it and hang.
  });
}
