import type { LanguageEntry } from "./entities";
import type { EntityId } from "./ids";
import type { LanguageCode } from "./language";

export type SharedForm = { language: LanguageCode; writtenForm: string };

/*
 * Two words are possible duplicates when they hold the same written form in the
 * same language: 学生 twice in Chinese, say. Same meaning alone is not enough,
 * because near-synonyms are separate words with a link between them.
 */
function formKey(entry: Pick<LanguageEntry, "language" | "writtenForm">): string {
  return `${entry.language}\u0000${entry.writtenForm.trim()}`;
}

/**
 * For every concept that shares a written form with another, the forms it shares
 * and the concepts it shares them with. Pass live entries of live concepts only.
 */
export function findSharedForms(
  entries: readonly LanguageEntry[],
): Map<EntityId, { forms: SharedForm[]; others: Set<EntityId> }> {
  const byForm = new Map<string, { form: SharedForm; concepts: Set<EntityId> }>();
  for (const entry of entries) {
    const key = formKey(entry);
    const bucket = byForm.get(key);
    if (bucket) bucket.concepts.add(entry.conceptId);
    else
      byForm.set(key, {
        form: { language: entry.language, writtenForm: entry.writtenForm.trim() },
        concepts: new Set([entry.conceptId]),
      });
  }

  const result = new Map<EntityId, { forms: SharedForm[]; others: Set<EntityId> }>();
  for (const { form, concepts } of byForm.values()) {
    if (concepts.size < 2) continue;
    for (const conceptId of concepts) {
      const record = result.get(conceptId) ?? { forms: [], others: new Set<EntityId>() };
      record.forms.push(form);
      for (const other of concepts) if (other !== conceptId) record.others.add(other);
      result.set(conceptId, record);
    }
  }
  return result;
}
