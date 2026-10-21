import type { LanguageCode } from "./language";

export type Cloze = {
  before: string;
  /** The text that was hidden, as it appears in the sentence. */
  hidden: string;
  after: string;
};

const TRAILING_KANA = /[぀-ゟ]+$/;

/*
 * Verbs and adjectives change shape in a sentence: 学習する appears as 学習し,
 * 해결하다 as 해결해야. So after the full form, try the stem: Japanese without
 * its trailing hiragana, Korean without 다 and then without 하다.
 */
function candidates(writtenForm: string, language: LanguageCode): string[] {
  const form = writtenForm.trim();
  const list = [form];
  if (language === "ja") {
    const stem = form.replace(TRAILING_KANA, "");
    if (stem && stem !== form) list.push(stem);
  }
  if (language === "ko") {
    if (form.endsWith("하다") && form.length > 2) list.push(form.slice(0, -2));
    else if (form.endsWith("다") && form.length > 1) list.push(form.slice(0, -1));
  }
  return list;
}

/** Splits `sentence` around the word, or returns undefined when the word is not in it. */
export function clozeFor(sentence: string, writtenForm: string, language: LanguageCode): Cloze | undefined {
  for (const candidate of candidates(writtenForm, language)) {
    const index = sentence.indexOf(candidate);
    if (index >= 0) {
      return {
        before: sentence.slice(0, index),
        hidden: candidate,
        after: sentence.slice(index + candidate.length),
      };
    }
  }
  return undefined;
}
