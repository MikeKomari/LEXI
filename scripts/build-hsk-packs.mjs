#!/usr/bin/env node
/*
 * Builds the bundled HSK 3.0 word packs (TSD D-036, D-037) from the
 * complete-hsk-vocabulary dataset (MIT, https://github.com/drkameleon/complete-hsk-vocabulary).
 *
 *   curl -o /tmp/complete.json https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/complete.json
 *   node scripts/build-hsk-packs.mjs /tmp/complete.json
 *
 * Writes public/packs/hsk3/level-<n>.json and index.json. The output is
 * deterministic for a given input, so a rebuild only changes what the
 * dataset changed. Only the dataset's `new-N` levels are used: its README
 * maps them to HSK 3.0, and level 7 there is the combined 7–9 band.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE = {
  name: "complete-hsk-vocabulary",
  url: "https://github.com/drkameleon/complete-hsk-vocabulary",
  license: "MIT; definitions from CC-CEDICT",
};
const MEANINGS_PER_READING = 3;
const MAX_MEANING = 90;
const MAX_LABEL = 40;
/** Most words have one reading; a few list rare ones (的 has four). Two covers the common cases. */
const MAX_READINGS = 2;
const VARIANT = /^(surname|old variant of|variant of|unofficial variant of|erhua variant of)\b/i;

const input = process.argv[2];
if (!input) {
  console.error("Usage: node scripts/build-hsk-packs.mjs <path to complete.json>");
  process.exit(1);
}
const outDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "packs", "hsk3");

/**
 * The dataset spaces every syllable (dān xīn). Standard pinyin writes a word
 * joined, with an apostrophe before a syllable starting with a, e or o (xī'ān).
 */
function joinPinyin(spaced) {
  return spaced
    .trim()
    .split(/\s+/)
    .map((syllable, index) => (index > 0 && /^[aeoāáǎàēéěèōóǒò]/iu.test(syllable) ? `'${syllable}` : syllable))
    .join("");
}

/** A reading worth teaching: not a surname, a proper noun, or a bare variant pointer. */
function usefulForm(form) {
  const pinyin = form.transcriptions.pinyin;
  const first = form.meanings[0] ?? "";
  if (/^[A-ZĀÁǍÀĒÉĚÈŌÓǑÒ]/u.test(pinyin)) return false;
  if (VARIANT.test(first)) return false;
  return form.meanings.length > 0;
}

/** Joins whole meanings up to a length, never cutting one in half unless the first alone is too long. */
function clip(meanings, max) {
  let text = "";
  for (const meaning of meanings.slice(0, MEANINGS_PER_READING)) {
    const next = text ? `${text}; ${meaning}` : meaning;
    if (next.length > max && text) break;
    text = next;
  }
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function toWord(entry) {
  const useful = entry.forms.filter(usefulForm);
  const forms = useful.length > 0 ? useful : entry.forms.slice(0, 1);
  // Readings that differ only by form (traditional variants) are merged.
  const byReading = new Map();
  for (const form of forms) {
    const reading = joinPinyin(form.transcriptions.pinyin);
    const known = byReading.get(reading) ?? { meanings: [], classifiers: [] };
    known.meanings.push(...form.meanings.filter((meaning) => !VARIANT.test(meaning)));
    known.classifiers.push(...(form.classifiers ?? []));
    byReading.set(reading, known);
  }
  const readings = [...byReading.entries()].filter(([, info]) => info.meanings.length > 0).slice(0, MAX_READINGS);
  if (readings.length === 0) readings.push([joinPinyin(forms[0].transcriptions.pinyin), { meanings: forms[0].meanings, classifiers: [] }]);
  const single = readings.length === 1;

  const meaning = single
    ? clip(readings[0][1].meanings, MAX_MEANING)
    : readings.map(([reading, info]) => `${clip(info.meanings, MAX_MEANING / 2)} (${reading})`).join(" · ");
  const classifiers = [...new Set(readings.flatMap(([, info]) => info.classifiers))];
  // A label is a short name for the word, so drop the explanation in brackets when something is left.
  const firstMeaning = readings[0][1].meanings[0];
  const bare = firstMeaning.replace(/\s*\([^)]*\)\s*/g, " ").trim();
  const label = clip([bare || firstMeaning], MAX_LABEL);

  const word = { w: entry.simplified, r: readings.map(([reading]) => reading).join(" / "), m: meaning, l: label };
  if (classifiers.length > 0) word.n = `Measure word: ${classifiers.join(", ")}`;
  return word;
}

const data = JSON.parse(readFileSync(input, "utf8"));
const byLevel = new Map();
for (const entry of data) {
  const level = entry.level.find((value) => value.startsWith("new-"));
  if (!level) continue;
  const n = Number(level.slice(4));
  byLevel.set(n, [...(byLevel.get(n) ?? []), entry]);
}

mkdirSync(outDir, { recursive: true });
const index = [];
for (const n of [...byLevel.keys()].sort((a, b) => a - b)) {
  const level = n === 7 ? "7–9" : String(n);
  const tag = n === 7 ? "hsk3-7-9" : `hsk3-${n}`;
  // Most frequent first, so a daily new-card limit introduces the common words first.
  const entries = byLevel
    .get(n)
    .sort((a, b) => (a.frequency ?? Infinity) - (b.frequency ?? Infinity) || a.simplified.localeCompare(b.simplified));
  const pack = {
    format: "lexi-word-pack",
    schemaVersion: 1,
    id: tag,
    name: `HSK 3.0 Level ${level}`,
    tag,
    standard: "HSK 3.0",
    level,
    source: SOURCE,
    words: entries.map(toWord),
  };
  const file = `level-${n}.json`;
  writeFileSync(join(outDir, file), `${JSON.stringify(pack)}\n`);
  index.push({ id: pack.id, name: pack.name, tag, level, file, wordCount: pack.words.length });
}
writeFileSync(join(outDir, "index.json"), `${JSON.stringify({ format: "lexi-word-pack-index", schemaVersion: 1, packs: index }, null, 2)}\n`);
console.log(index.map((pack) => `${pack.name}: ${pack.wordCount}`).join("\n"));
