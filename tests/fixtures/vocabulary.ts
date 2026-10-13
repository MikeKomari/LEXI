import type { Concept, Example, LanguageEntry, List, ListMembership } from "@/domain/entities";

export const AT = "2026-10-11T09:00:00.000Z";
export const LATER = "2026-10-11T09:30:00.000Z";
export const DUE = "2026-10-12T09:00:00.000Z";

export const CONCEPT: Concept = {
  id: "cpt_tea",
  label: "tea",
  notes: "",
  tags: ["drink"],
  createdAt: AT,
  updatedAt: AT,
};

export const ENTRY_ZH: LanguageEntry = {
  id: "ent_zh_tea",
  conceptId: CONCEPT.id,
  language: "zh",
  writtenForm: "茶",
  reading: "chá",
  meaning: "tea",
  notes: "",
  createdAt: AT,
  updatedAt: AT,
};

export const ENTRY_JA: LanguageEntry = {
  id: "ent_ja_tea",
  conceptId: CONCEPT.id,
  language: "ja",
  writtenForm: "お茶",
  reading: "おちゃ",
  meaning: "tea",
  notes: "",
  createdAt: AT,
  updatedAt: AT,
};

export const ENTRY_KO: LanguageEntry = {
  id: "ent_ko_tea",
  conceptId: CONCEPT.id,
  language: "ko",
  writtenForm: "차",
  reading: "cha",
  meaning: "tea",
  notes: "",
  createdAt: AT,
  updatedAt: AT,
};

export const ENTRIES: readonly LanguageEntry[] = [ENTRY_ZH, ENTRY_JA, ENTRY_KO];

export const EXAMPLE_ZH: Example = {
  id: "exm_zh_tea_1",
  languageEntryId: ENTRY_ZH.id,
  text: "我要一杯茶。",
  translation: "I would like a cup of tea.",
  notes: "",
  position: 0,
  createdAt: AT,
  updatedAt: AT,
};

export const EXAMPLE_ZH_SECOND: Example = {
  id: "exm_zh_tea_2",
  languageEntryId: ENTRY_ZH.id,
  text: "这茶很香。",
  translation: "This tea smells good.",
  notes: "",
  position: 1,
  createdAt: AT,
  updatedAt: AT,
};

export const LIST: List = {
  id: "lst_drinks",
  name: "Drinks",
  description: "Everyday drinks",
  createdAt: AT,
  updatedAt: AT,
};

export const MEMBERSHIP: ListMembership = {
  listId: LIST.id,
  targetId: CONCEPT.id,
  targetType: "concept",
  position: 0,
};
