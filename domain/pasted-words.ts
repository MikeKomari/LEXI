/*
 * Turns text pasted from anywhere (an HSK, JLPT or TOPIK word list, a textbook
 * glossary, a spreadsheet column) into the words it holds, so they can be
 * matched against the vocabulary. Readings, meanings and numbering in the same
 * paste are fine: they never equal a written form, so they simply do not match.
 */

// Whitespace, ASCII and CJK punctuation, and brackets all separate words.
const SEPARATORS = /[\s,，、;；:：.。!！?？|/\\·•()（）[\]【】{}「」『』"'“”‘’<>《》〈〉\-–—~～*#]+/u;

// Han, kana and Hangul. A token without one is a reading, a meaning or a number.
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

/** The distinct tokens in a paste, in the order they first appear. */
export function splitPastedWords(text: string): string[] {
  const seen = new Set<string>();
  const words: string[] = [];
  for (const token of text.normalize("NFC").split(SEPARATORS)) {
    if (!token || seen.has(token)) continue;
    seen.add(token);
    words.push(token);
  }
  return words;
}

/** Whether a token looks like a word in Chinese, Japanese or Korean script. */
export function isCjkWord(token: string): boolean {
  return CJK.test(token);
}

const HAN = /\p{Script=Han}/u;
const KANA_OR_HANGUL = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

/** Whether a token can be a Chinese capture: Han characters, no kana or Hangul. */
export function isChineseWord(token: string): boolean {
  return HAN.test(token) && !KANA_OR_HANGUL.test(token);
}
