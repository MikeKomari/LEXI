import type { LexiDatabase } from "./repositories";
import type { EntityId } from "@/domain/ids";
import { nowIso } from "@/domain/ids";
import { SUPPORTED_LANGUAGES, type LanguageCode } from "@/domain/language";
import type { ReviewState } from "@/domain/entities";
import { isDueReview, isNewCard } from "@/domain/review";
import type { Clock } from "./review";

export type LanguageSummary = {
  language: LanguageCode;
  /** Live entries in this language. */
  entries: number;
  /** Entries rated at least once. */
  reviewed: number;
  /** Studied cards due again now. */
  due: number;
  /** Cards never rated yet. */
  new: number;
  mastered: number;
  /** Share of concepts that have an entry in this language, 0 to 100. */
  coveragePercent: number;
  /** Share of this language's entries that have been reviewed at least once, 0 to 100. */
  inReviewPercent: number;
  /** Share of this language's entries that are due now, 0 to 100. */
  duePercent: number;
};

export type DashboardSummary = {
  /** Concepts with at least one live entry. Link placeholders are not counted. */
  concepts: number;
  /** Studied cards due again now, across languages. New cards are in `newCards`. */
  dueNow: number;
  newCards: number;
  captured: number;
  byLanguage: Record<LanguageCode, LanguageSummary>;
};

function percent(part: number, whole: number): number {
  return whole === 0 ? 0 : Math.round((part / whole) * 100);
}

export async function dashboardSummary(
  db: LexiDatabase,
  options: { clock?: Clock } = {},
): Promise<DashboardSummary> {
  const at = nowIso(options.clock);

  return db.read(async (stores) => {
    const [concepts, entries, states, captures] = await Promise.all([
      stores.concepts.all(),
      stores.languageEntries.all(),
      stores.reviewStates.all(),
      stores.captureItems.all(),
    ]);

    const liveConcepts = new Set(concepts.map((concept) => concept.id));
    const stateByEntry = new Map<EntityId, ReviewState>(states.map((state) => [state.languageEntryId, state]));

    const conceptsWithEntries = new Set<EntityId>();
    const conceptsByLanguage: Record<LanguageCode, Set<EntityId>> = { zh: new Set(), ja: new Set(), ko: new Set() };
    const counts: Record<LanguageCode, { entries: number; reviewed: number; due: number; new: number; mastered: number }> = {
      zh: { entries: 0, reviewed: 0, due: 0, new: 0, mastered: 0 },
      ja: { entries: 0, reviewed: 0, due: 0, new: 0, mastered: 0 },
      ko: { entries: 0, reviewed: 0, due: 0, new: 0, mastered: 0 },
    };

    for (const entry of entries) {
      if (!liveConcepts.has(entry.conceptId)) continue;
      conceptsWithEntries.add(entry.conceptId);
      conceptsByLanguage[entry.language].add(entry.conceptId);

      const row = counts[entry.language];
      row.entries += 1;
      const state = stateByEntry.get(entry.id);
      if (isDueReview(state, at)) row.due += 1;
      if (isNewCard(state)) row.new += 1;
      if (state?.lastReviewedAt) row.reviewed += 1;
      if (state?.status === "mastered") row.mastered += 1;
    }

    const conceptTotal = conceptsWithEntries.size;
    const byLanguage = Object.fromEntries(
      SUPPORTED_LANGUAGES.map((language) => {
        const row = counts[language];
        return [
          language,
          {
            language,
            ...row,
            coveragePercent: percent(conceptsByLanguage[language].size, conceptTotal),
            inReviewPercent: percent(row.reviewed, row.entries),
            duePercent: percent(row.due, row.entries),
          },
        ];
      }),
    ) as Record<LanguageCode, LanguageSummary>;

    return {
      concepts: conceptTotal,
      dueNow: SUPPORTED_LANGUAGES.reduce((sum, language) => sum + counts[language].due, 0),
      newCards: SUPPORTED_LANGUAGES.reduce((sum, language) => sum + counts[language].new, 0),
      captured: captures.filter((item) => item.status === "captured").length,
      byLanguage,
    };
  });
}
