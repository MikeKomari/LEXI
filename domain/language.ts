export const SUPPORTED_LANGUAGES = ["zh", "ja", "ko"] as const;

export type LanguageCode = (typeof SUPPORTED_LANGUAGES)[number];

export const LANGUAGE_LABELS: Record<LanguageCode, { label: string; nativeLabel: string }> = {
  zh: { label: "Chinese", nativeLabel: "中文" },
  ja: { label: "Japanese", nativeLabel: "日本語" },
  ko: { label: "Korean", nativeLabel: "한국어" },
};

export function isLanguageCode(value: unknown): value is LanguageCode {
  return typeof value === "string" && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

/** BCP 47 tags for `lang` attributes, so the browser picks the right glyphs and voice. */
export const LANGUAGE_TAG: Record<LanguageCode, string> = {
  zh: "zh-Hans",
  ja: "ja",
  ko: "ko",
};
