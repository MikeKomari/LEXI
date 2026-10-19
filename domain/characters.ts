import type { LanguageEntry } from "./entities";
import type { EntityId } from "./ids";

/*
 * Character links are derived, never stored. They are recomputed from the
 * written forms every time, so they cannot go stale, need no clean-up when a
 * word is edited, and never fill the relationships store with guesses.
 *
 * Only Chinese and Japanese entries contribute: Korean is written in Hangul,
 * and a shared syllable block says nothing about a shared root.
 */

const HAN = /\p{Script=Han}/u;

export function hanCharacters(text: string): string[] {
  return [...new Set([...text].filter((char) => HAN.test(char)))];
}

export type CharacterLink = {
  conceptId: EntityId;
  /** The Han characters both concepts use, in the order the source concept writes them. */
  shared: string[];
  /** The other concept's written forms, Chinese first. */
  forms: string[];
};

export type CharacterIndex = {
  byCharacter: ReadonlyMap<string, ReadonlySet<EntityId>>;
  charactersByConcept: ReadonlyMap<EntityId, readonly string[]>;
  formsByConcept: ReadonlyMap<EntityId, readonly string[]>;
};

const ORDER: Record<LanguageEntry["language"], number> = { zh: 0, ja: 1, ko: 2 };

export function buildCharacterIndex(entries: readonly LanguageEntry[]): CharacterIndex {
  const byCharacter = new Map<string, Set<EntityId>>();
  const charactersByConcept = new Map<EntityId, string[]>();
  const formsByConcept = new Map<EntityId, string[]>();

  const sorted = [...entries].sort((a, b) => ORDER[a.language] - ORDER[b.language]);

  for (const entry of sorted) {
    if (entry.archivedAt !== undefined) continue;

    const forms = formsByConcept.get(entry.conceptId) ?? [];
    if (!forms.includes(entry.writtenForm)) forms.push(entry.writtenForm);
    formsByConcept.set(entry.conceptId, forms);

    if (entry.language === "ko") continue;

    const own = charactersByConcept.get(entry.conceptId) ?? [];
    for (const char of hanCharacters(entry.writtenForm)) {
      if (!own.includes(char)) own.push(char);
      const owners = byCharacter.get(char) ?? new Set<EntityId>();
      owners.add(entry.conceptId);
      byCharacter.set(char, owners);
    }
    charactersByConcept.set(entry.conceptId, own);
  }

  return { byCharacter, charactersByConcept, formsByConcept };
}

/**
 * Concepts that share at least one Han character with `conceptId`, most shared
 * characters first. A character used by a large share of the vocabulary (的,
 * 人 and the like in a big list) links everything to everything, so characters
 * owned by more than `maxOwners` concepts are ignored.
 */
export function characterLinksFor(
  index: CharacterIndex,
  conceptId: EntityId,
  options: { limit?: number; maxOwners?: number } = {},
): CharacterLink[] {
  const limit = options.limit ?? 8;
  const maxOwners = options.maxOwners ?? 40;
  const sharedByConcept = new Map<EntityId, string[]>();

  for (const char of index.charactersByConcept.get(conceptId) ?? []) {
    const owners = index.byCharacter.get(char);
    if (!owners || owners.size > maxOwners) continue;
    for (const other of owners) {
      if (other === conceptId) continue;
      const shared = sharedByConcept.get(other) ?? [];
      shared.push(char);
      sharedByConcept.set(other, shared);
    }
  }

  return [...sharedByConcept.entries()]
    .map(([other, shared]) => ({
      conceptId: other,
      shared,
      forms: [...(index.formsByConcept.get(other) ?? [])],
    }))
    .sort((a, b) => b.shared.length - a.shared.length || (a.forms[0] ?? "").localeCompare(b.forms[0] ?? ""))
    .slice(0, limit);
}
