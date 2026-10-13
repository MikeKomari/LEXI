const TONE_MARKS: Record<string, readonly string[]> = {
  a: ["ā", "á", "ǎ", "à"],
  e: ["ē", "é", "ě", "è"],
  i: ["ī", "í", "ǐ", "ì"],
  o: ["ō", "ó", "ǒ", "ò"],
  u: ["ū", "ú", "ǔ", "ù"],
  "ü": ["ǖ", "ǘ", "ǚ", "ǜ"],
};

const VOWELS = "aeiouü";

function toneVowelIndex(syllable: string): number {
  const lower = syllable.toLowerCase();

  const a = lower.indexOf("a");
  if (a >= 0) return a;

  const o = lower.indexOf("o");
  if (o >= 0) return o;

  const e = lower.indexOf("e");
  if (e >= 0) return e;

  for (let index = lower.length - 1; index >= 0; index -= 1) {
    const char = lower[index];
    if (char && VOWELS.includes(char)) return index;
  }

  return -1;
}

function markSyllable(syllable: string, tone: number): string {
  if (tone < 1 || tone > 4) return syllable;

  const index = toneVowelIndex(syllable);
  if (index < 0) return syllable;

  const char = syllable[index];
  if (!char) return syllable;

  const marks = TONE_MARKS[char.toLowerCase()];
  const marked = marks?.[tone - 1];
  if (!marked) return syllable;
  return `${syllable.slice(0, index)}${marked}${syllable.slice(index + 1)}`;
}

function normalizeVowels(value: string): string {
  return value.replace(/u:/g, "ü").replace(/v/g, "ü");
}

export function hasNumberedTones(value: string): boolean {
  return /[1-5]/.test(value);
}

export function numberedToDiacritics(value: string): string {
  return value
    .split(/(\s+)/)
    .map((part) => {
      if (part === "" || /^\s+$/.test(part)) return part;

      const match = /^([^0-9]*)([1-5])([^0-9]*)$/.exec(part);
      if (!match) return normalizeVowels(part);

      const [, before = "", digit = "", after = ""] = match;
      const syllable = normalizeVowels(`${before}${after}`);
      return markSyllable(syllable, Number(digit));
    })
    .join("");
}

export type PinyinNormalization = {
  raw: string;
  value: string;
  converted: boolean;
};

export function normalizePinyin(input: string): PinyinNormalization {
  const trimmed = input.trim().replace(/\s+/g, " ");
  const value = numberedToDiacritics(trimmed);
  return { raw: input, value, converted: value !== trimmed };
}
