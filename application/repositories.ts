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

export type ArchiveOptions = {
  includeArchived?: boolean;
};

export interface EntityRepository<T> {
  all(options?: ArchiveOptions): Promise<T[]>;
  find(id: EntityId): Promise<T | undefined>;
  put(entity: T): Promise<T>;
  putMany(entities: readonly T[]): Promise<T[]>;
  archive(id: EntityId, at: IsoTimestamp): Promise<void>;
  restore(id: EntityId): Promise<void>;
  count(options?: ArchiveOptions): Promise<number>;
  /** Every record whose index value equals `key`, archived ones included. */
  where(index: string, key: IDBValidKey): Promise<T[]>;
  /** Deletes every record. Only a full restore should call this. */
  clear(): Promise<void>;
}

export interface ReviewStateRepository {
  all(): Promise<ReviewState[]>;
  find(languageEntryId: EntityId): Promise<ReviewState | undefined>;
  forEntries(languageEntryIds: readonly EntityId[]): Promise<ReviewState[]>;
  put(state: ReviewState): Promise<ReviewState>;
  putMany(states: readonly ReviewState[]): Promise<ReviewState[]>;
  remove(languageEntryId: EntityId): Promise<void>;
  clear(): Promise<void>;
}

export interface ListMembershipRepository {
  all(): Promise<ListMembership[]>;
  forList(listId: EntityId): Promise<ListMembership[]>;
  put(membership: ListMembership): Promise<ListMembership>;
  putMany(memberships: readonly ListMembership[]): Promise<ListMembership[]>;
  remove(listId: EntityId, targetId: EntityId): Promise<void>;
  clear(): Promise<void>;
}

export interface LegacyFieldSetRepository {
  all(): Promise<LegacyFieldSet[]>;
  find(recordId: EntityId): Promise<LegacyFieldSet | undefined>;
  put(fieldSet: LegacyFieldSet): Promise<LegacyFieldSet>;
  putMany(fieldSets: readonly LegacyFieldSet[]): Promise<LegacyFieldSet[]>;
  clear(): Promise<void>;
}

export interface ReviewLogRepository {
  all(): Promise<ReviewLogEntry[]>;
  add(entry: ReviewLogEntry): Promise<ReviewLogEntry>;
  putMany(entries: readonly ReviewLogEntry[]): Promise<ReviewLogEntry[]>;
  remove(id: EntityId): Promise<void>;
  /** Entries reviewed at or after `from`, oldest first. */
  since(from: IsoTimestamp): Promise<ReviewLogEntry[]>;
  clear(): Promise<void>;
}

export type LexiStores = {
  concepts: EntityRepository<Concept>;
  languageEntries: EntityRepository<LanguageEntry>;
  examples: EntityRepository<Example>;
  relationships: EntityRepository<Relationship>;
  captureItems: EntityRepository<CaptureItem>;
  lists: EntityRepository<List>;
  reviewStates: ReviewStateRepository;
  listMemberships: ListMembershipRepository;
  legacyFieldSets: LegacyFieldSetRepository;
  reviewLog: ReviewLogRepository;
};

export interface LexiDatabase {
  /** A readwrite transaction over every store. Use it for anything that writes. */
  run<T>(work: (stores: LexiStores) => Promise<T>): Promise<T>;
  /**
   * A readonly transaction. Readonly transactions run in parallel with each
   * other, where readwrite ones queue behind one another, so screens that only
   * list or count should use this. Writing inside it throws.
   */
  read<T>(work: (stores: LexiStores) => Promise<T>): Promise<T>;
  clear(): Promise<void>;
  close(): void;
}

export interface OpenOptions {
  name?: string;
  factory?: IDBFactory;
  /** Called when a schema upgrade waits on another open tab. Opening continues once that tab lets go. */
  onBlocked?: () => void;
}

export const DEFAULT_DATABASE_NAME = "lexi";
