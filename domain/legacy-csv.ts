import type { ReviewStatus } from "./entities";
import { readCsv, writeCsv } from "./csv";
import { normalizePinyin } from "./pinyin";

/*
 * Maps the legacy 17-column vocabulary CSV (tests/fixtures/legacy-csv/SHAPE.md)
 * to drafts. Columns are found by header name, so a file with its columns in
 * another order still reads. Values are kept as written (TSD D-014); the only
 * conversion is numbered pinyin to tone marks (D-012), with the raw value kept.
 */

export const LEGACY_SOURCE = "legacy-csv";

export const LEGACY_COLUMNS = {
  hanzi: "汉字",
  pinyin: "Pinyin",
  meaning: "Meaning (EN)",
  partOfSpeech: "Part of Speech",
  example: "Example Sentence (Mandarin)",
  translation: "English Translation",
  grammar: "Grammar Notes",
  register: "Register / Tone",
  collocations: "Collocations",
  japanese: "Japanese Equivalent",
  japaneseReading: "Japanese Reading",
  korean: "Korean Equivalent",
  koreanReading: "Korean Reading",
  nuance: "Cross-language Nuance Notes",
  difficulty: "Difficulty Rating (1-5)",
  status: "Review Status",
  tags: "Tags",
} as const;

type ColumnKey = keyof typeof LEGACY_COLUMNS;

/** Columns whose values land in first-class fields. Every other column is kept as a legacy field. */
const MAPPED: ReadonlySet<ColumnKey> = new Set<ColumnKey>([
  "hanzi",
  "pinyin",
  "meaning",
  "example",
  "translation",
  "grammar",
  "collocations",
  "japanese",
  "japaneseReading",
  "korean",
  "koreanReading",
  "nuance",
  "status",
  "tags",
]);

export type LegacyEntryDraft = {
  writtenForm: string;
  reading: string;
  meaning: string;
  notes: string;
};

export type LegacyRowDraft = {
  /** 1-based line of the record in the file, header included, for messages. */
  line: number;
  label: string;
  conceptNotes: string;
  tags: string[];
  zh: LegacyEntryDraft;
  ja?: LegacyEntryDraft;
  ko?: LegacyEntryDraft;
  example?: { text: string; translation: string };
  status: ReviewStatus;
  collocations: string[];
  /** Unmapped columns and raw values that were converted, keyed by header. */
  legacyFields: Record<string, string>;
};

export type LegacyRowProblem = {
  line: number;
  message: string;
};

export type LegacyCsvReading = {
  rows: LegacyRowDraft[];
  problems: LegacyRowProblem[];
  /** Headers this importer does not know. Their values are kept as legacy fields. */
  unknownColumns: string[];
};

const STATUS_MAP: Record<string, ReviewStatus> = {
  "": "new",
  new: "new",
  learning: "learning",
  familiar: "familiar",
  review: "review",
  mastered: "mastered",
};

/** "a; b" or "to solve; resolve" → "to solve". A raw CC-CEDICT gloss keeps its first sense. */
export function labelFromMeaning(meaning: string, fallback: string): string {
  const first = meaning.split(/[;；]/)[0]?.trim() ?? "";
  if (!first) return fallback;
  return first.length > 60 ? `${first.slice(0, 59)}…` : first;
}

export function splitCollocations(value: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of value.split(/[/、]/)) {
    const trimmed = part.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

export function splitTags(value: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of value.split(/[,，、;]/)) {
    const trimmed = part.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

function isBlank(row: readonly string[]): boolean {
  return row.every((cell) => cell.trim() === "");
}

export function readLegacyCsv(text: string): LegacyCsvReading {
  const { rows } = readCsv(text);
  const problems: LegacyRowProblem[] = [];
  const header = rows[0]?.map((cell) => cell.trim()) ?? [];

  const columnIndex = new Map<ColumnKey, number>();
  for (const [key, name] of Object.entries(LEGACY_COLUMNS) as [ColumnKey, string][]) {
    const index = header.indexOf(name);
    if (index >= 0) columnIndex.set(key, index);
  }

  if (!columnIndex.has("hanzi")) {
    return {
      rows: [],
      problems: [
        {
          line: 1,
          message: `The header has no "${LEGACY_COLUMNS.hanzi}" column, so no row can be read as a word.`,
        },
      ],
      unknownColumns: [],
    };
  }

  const known = new Set<string>(Object.values(LEGACY_COLUMNS));
  const unknownColumns = header.filter((name) => name !== "" && !known.has(name));

  const drafts: LegacyRowDraft[] = [];

  rows.slice(1).forEach((row, offset) => {
    const line = offset + 2;
    if (isBlank(row)) return;

    if (row.length !== header.length) {
      problems.push({
        line,
        message: `Has ${row.length} fields where the header has ${header.length}. Check for an unquoted comma.`,
      });
      return;
    }

    const cell = (key: ColumnKey): string => {
      const index = columnIndex.get(key);
      return index === undefined ? "" : (row[index] ?? "").trim();
    };

    const hanzi = cell("hanzi");
    if (!hanzi) {
      problems.push({ line, message: `The ${LEGACY_COLUMNS.hanzi} column is empty.` });
      return;
    }

    const rawStatus = cell("status");
    const status = STATUS_MAP[rawStatus.toLowerCase()];
    const legacyFields: Record<string, string> = {};

    header.forEach((name, index) => {
      const key = (Object.keys(LEGACY_COLUMNS) as ColumnKey[]).find((candidate) => LEGACY_COLUMNS[candidate] === name);
      if (key && MAPPED.has(key)) return;
      const value = (row[index] ?? "").trim();
      if (name && value) legacyFields[name] = value;
    });

    if (status === undefined) {
      legacyFields[LEGACY_COLUMNS.status] = rawStatus;
    }

    const pinyin = normalizePinyin(cell("pinyin"));
    if (pinyin.converted) legacyFields[LEGACY_COLUMNS.pinyin] = pinyin.raw.trim();

    const meaning = cell("meaning");
    const japanese = cell("japanese");
    const korean = cell("korean");
    const exampleText = cell("example");

    drafts.push({
      line,
      label: labelFromMeaning(meaning, hanzi),
      conceptNotes: cell("nuance"),
      tags: splitTags(cell("tags")),
      zh: { writtenForm: hanzi, reading: pinyin.value, meaning, notes: cell("grammar") },
      ...(japanese
        ? { ja: { writtenForm: japanese, reading: cell("japaneseReading"), meaning, notes: "" } }
        : {}),
      ...(korean ? { ko: { writtenForm: korean, reading: cell("koreanReading"), meaning, notes: "" } } : {}),
      ...(exampleText ? { example: { text: exampleText, translation: cell("translation") } } : {}),
      status: status ?? "new",
      collocations: splitCollocations(cell("collocations")).filter((fragment) => fragment !== hanzi),
      legacyFields,
    });
  });

  return { rows: drafts, problems, unknownColumns };
}

/** A starting mastery that matches the status the CSV claimed. */
export function masteryForStatus(status: ReviewStatus): number {
  switch (status) {
    case "learning":
    case "relearning":
      return 20;
    case "familiar":
      return 40;
    case "review":
      return 60;
    case "mastered":
      return 95;
    default:
      return 0;
  }
}

/** One word in the legacy layout. Every field is plain text; empty means blank. */
export type LegacyCsvRecord = Record<ColumnKey, string>;

const HEADER = Object.values(LEGACY_COLUMNS);
const KEYS = Object.keys(LEGACY_COLUMNS) as ColumnKey[];

export function emptyLegacyRecord(): LegacyCsvRecord {
  return Object.fromEntries(KEYS.map((key) => [key, ""])) as LegacyCsvRecord;
}

/** The status as the original sheet wrote it: "Learning", "Mastered", or blank for new. */
export function legacyStatusLabel(status: ReviewStatus): string {
  return status === "new" ? "" : status.charAt(0).toUpperCase() + status.slice(1);
}

export function writeLegacyCsv(records: readonly LegacyCsvRecord[]): string {
  return writeCsv([HEADER, ...records.map((record) => KEYS.map((key) => record[key]))]);
}
