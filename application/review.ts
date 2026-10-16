import type { LexiDatabase } from "./repositories";
import type { Concept, Example, LanguageEntry, ReviewState } from "@/domain/entities";
import type { EntityId } from "@/domain/ids";
import type { LanguageCode } from "@/domain/language";
import { nowIso } from "@/domain/ids";
import {
  newReviewState,
  scheduleReview,
  type ReviewRating,
} from "@/domain/review";

export type Clock = () => Date;

export type ReviewQueueItem = {
  entry: LanguageEntry;
  concept: Concept;
  reviewState: ReviewState;
  examples: readonly Example[];
};

export type LanguageReviewStats = {
  language: LanguageCode;
  total: number;
  due: number;
  learning: number;
  mastered: number;
};

export async function listReviewQueue(
  db: LexiDatabase,
  filter: { language?: LanguageCode | "all" } = {},
  options: { clock?: Clock } = {},
): Promise<ReviewQueueItem[]> {
  const at = nowIso(options.clock);

  return db.run(async (stores) => {
    const concepts = await stores.concepts.all();
    const entries = await stores.languageEntries.all();
    const examples = await stores.examples.all();
    const reviewStates = await stores.reviewStates.all();

    const conceptById = new Map<EntityId, Concept>();
    for (const concept of concepts) {
      if (concept.archivedAt === undefined) {
        conceptById.set(concept.id, concept);
      }
    }

    const stateByEntry = new Map<EntityId, ReviewState>();
    for (const state of reviewStates) {
      stateByEntry.set(state.languageEntryId, state);
    }

    const examplesByEntry = new Map<EntityId, Example[]>();
    for (const ex of examples) {
      if (ex.archivedAt === undefined) {
        const list = examplesByEntry.get(ex.languageEntryId) ?? [];
        list.push(ex);
        examplesByEntry.set(ex.languageEntryId, list);
      }
    }

    const activeLanguage = filter.language ?? "all";
    const items: ReviewQueueItem[] = [];

    for (const entry of entries) {
      if (entry.archivedAt !== undefined) continue;
      if (activeLanguage !== "all" && entry.language !== activeLanguage) continue;

      const concept = conceptById.get(entry.conceptId);
      if (!concept) continue;

      let state = stateByEntry.get(entry.id);
      if (!state) {
        state = newReviewState(entry.id, at);
      }

      items.push({
        entry,
        concept,
        reviewState: state,
        examples: examplesByEntry.get(entry.id) ?? [],
      });
    }

    // Sort queue: items due now first, then by repetitions (newest first)
    return items.sort((a, b) => {
      const aDue = a.reviewState.dueAt <= at ? 0 : 1;
      const bDue = b.reviewState.dueAt <= at ? 0 : 1;
      if (aDue !== bDue) return aDue - bDue;

      return a.reviewState.dueAt.localeCompare(b.reviewState.dueAt);
    });
  });
}

export async function recordReviewRating(
  db: LexiDatabase,
  languageEntryId: EntityId,
  rating: ReviewRating,
  options: { clock?: Clock } = {},
): Promise<ReviewState> {
  const at = nowIso(options.clock);

  return db.run(async (stores) => {
    const existing = await stores.reviewStates.find(languageEntryId);
    const current = existing ?? newReviewState(languageEntryId, at);

    const updated = scheduleReview(current, rating, at);
    await stores.reviewStates.put(updated);
    return updated;
  });
}

export async function reviewOverviewStats(
  db: LexiDatabase,
  options: { clock?: Clock } = {},
): Promise<Record<LanguageCode, LanguageReviewStats>> {
  const at = nowIso(options.clock);

  return db.run(async (stores) => {
    const entries = await stores.languageEntries.all();
    const reviewStates = await stores.reviewStates.all();

    const stateByEntry = new Map<EntityId, ReviewState>();
    for (const state of reviewStates) {
      stateByEntry.set(state.languageEntryId, state);
    }

    const result: Record<LanguageCode, LanguageReviewStats> = {
      zh: { language: "zh", total: 0, due: 0, learning: 0, mastered: 0 },
      ja: { language: "ja", total: 0, due: 0, learning: 0, mastered: 0 },
      ko: { language: "ko", total: 0, due: 0, learning: 0, mastered: 0 },
    };

    for (const entry of entries) {
      if (entry.archivedAt !== undefined) continue;
      const stats = result[entry.language];
      if (!stats) continue;

      stats.total += 1;
      const state = stateByEntry.get(entry.id);
      if (!state) {
        stats.due += 1;
      } else {
        if (state.dueAt <= at) stats.due += 1;
        if (state.status === "learning" || state.status === "relearning") stats.learning += 1;
        if (state.status === "mastered") stats.mastered += 1;
      }
    }

    return result;
  });
}
