import type { LanguageCode } from "@/domain/language";

/*
 * Pronunciation through the browser's own speech voices (TSD D-028). Only
 * voices that run on the device are used: a cloud voice would send the word
 * to a server, and LEXI makes no network calls with your data.
 */

export type VoiceLike = Pick<SpeechSynthesisVoice, "lang" | "localService" | "name" | "default">;

// Preferred regional variants first: Mainland Mandarin for Chinese.
const PREFERRED: Record<LanguageCode, readonly string[]> = {
  zh: ["zh-cn", "cmn-hans-cn", "zh-hans", "zh-sg", "zh-tw", "zh-hk", "zh"],
  ja: ["ja-jp", "ja"],
  ko: ["ko-kr", "ko"],
};

const SPEECH_LANG: Record<LanguageCode, string> = { zh: "zh-CN", ja: "ja-JP", ko: "ko-KR" };

function normalizeLang(lang: string): string {
  return lang.toLowerCase().replace(/_/g, "-");
}

/** The best on-device voice for a language, or undefined when there is none. */
export function pickVoice<T extends VoiceLike>(voices: readonly T[], language: LanguageCode): T | undefined {
  const local = voices.filter((voice) => voice.localService);
  for (const prefix of PREFERRED[language]) {
    const matches = local.filter((voice) => {
      const lang = normalizeLang(voice.lang);
      return lang === prefix || lang.startsWith(`${prefix}-`);
    });
    if (matches.length > 0) return matches.find((voice) => voice.default) ?? matches[0];
  }
  return undefined;
}

export function speechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
}

/** Speaks `text`, cutting off anything still playing. Returns false when no voice could be used. */
export function speak(text: string, language: LanguageCode, options: { rate?: number } = {}): boolean {
  if (!speechSupported()) return false;
  const voice = pickVoice(window.speechSynthesis.getVoices(), language);
  if (!voice) return false;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang || SPEECH_LANG[language];
  utterance.rate = options.rate ?? 0.9;
  window.speechSynthesis.speak(utterance);
  return true;
}
