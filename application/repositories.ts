import type {
  CaptureItem,
  Concept,
  Example,
  LanguageEntry,
  LegacyFieldSet,
  List,
  ListMembership,
  Relationship,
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
}

export interface ReviewStateRepository {
  all(): Promise<ReviewState[]>;
  find(languageEntryId: EntityId): Promise<ReviewState | undefined>;
  forEntries(languageEntryIds: readonly EntityId[]): Promise<ReviewState[]>;
  put(state: ReviewState): Promise<ReviewState>;
  putMany(states: readonly ReviewState[]): Promise<ReviewState[]>;
  remove(languageEntryId: EntityId): Promise<void>;
}

export interface ListMembershipRepository {
  forList(listId: EntityId): Promise<ListMembership[]>;
  put(membership: ListMembership): Promise<ListMembership>;
  putMany(memberships: readonly ListMembership[]): Promise<ListMembership[]>;
  remove(listId: EntityId, targetId: EntityId): Promise<void>;
}

export interface LegacyFieldSetRepository {
  all(): Promise<LegacyFieldSet[]>;
  find(recordId: EntityId): Promise<LegacyFieldSet | undefined>;
  put(fieldSet: LegacyFieldSet): Promise<LegacyFieldSet>;
  putMany(fieldSets: readonly LegacyFieldSet[]): Promise<LegacyFieldSet[]>;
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
};

export interface LexiDatabase {
  run<T>(work: (stores: LexiStores) => Promise<T>): Promise<T>;
  clear(): Promise<void>;
  close(): void;
}

export interface OpenOptions {
  name?: string;
  factory?: IDBFactory;
}

export const DEFAULT_DATABASE_NAME = "lexi";
