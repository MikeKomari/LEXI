/*
 * Pinyin that LEXI works out itself, for Chinese text that has no stored
 * reading: example sentences enriched before the prompt asked for their pinyin,
 * and link placeholders, whose enrichment pinyin was never kept (TSD D-039).
 *
 * pinyin-pro runs in the browser from its own bundled data; nothing goes over
 * the network. It picks a reading from context (银行 yínháng, 行人 xíngrén),
 * but can still be wrong for a character with several readings, so a stored
 * reading always wins. The library is loaded on first use, which keeps its
 * dictionary out of the main bundle.
 */

type PinyinModule = typeof import("pinyin-pro");

let loading: Promise<PinyinModule> | null = null;

export function loadPinyin(): Promise<PinyinModule> {
  loading ??= import("pinyin-pro").catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

const PUNCTUATION: Record<string, string> = {
  "，": ",",
  "。": ".",
  "！": "!",
  "？": "?",
  "、": ",",
  "；": ";",
  "：": ":",
  "“": '"',
  "”": '"',
  "‘": "'",
  "’": "'",
  "（": "(",
  "）": ")",
  "《": '"',
  "》": '"',
  "…": "…",
  "—": "—",
};

function isPunctuation(token: string): boolean {
  return [...token].every((char) => char in PUNCTUATION || /[.,!?;:'"()…—\-]/.test(char));
}

/**
 * A word comes out written together (tèxìng); a sentence comes out a syllable at
 * a time with Western punctuation and a capital first letter
 * (Zhè ge ruǎn jiàn yǒu hěn duō gōng néng.).
 */
export function formatPinyin(module: PinyinModule, text: string, kind: "word" | "sentence"): string {
  const tokens = module.pinyin(text, { toneType: "symbol", type: "array", nonZh: "consecutive" });
  let out = "";
  for (const raw of tokens) {
    const token = raw.trim();
    if (!token) continue;
    if (isPunctuation(token)) {
      out += [...token].map((char) => PUNCTUATION[char] ?? char).join("");
      continue;
    }
    out += (kind === "sentence" && out ? " " : "") + token;
  }
  return kind === "sentence" ? out.charAt(0).toUpperCase() + out.slice(1) : out;
}
