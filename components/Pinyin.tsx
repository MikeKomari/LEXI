"use client";

import { useEffect, useState } from "react";
import type { LanguageCode } from "@/domain/language";
import { formatPinyin, loadPinyin } from "@/lib/generated-pinyin";

type PinyinProps = {
  /** The Chinese text the pinyin is for. */
  text: string;
  /** The reading stored with the text, if any. It is shown as it is. */
  stored?: string | undefined;
  language: LanguageCode;
  kind: "word" | "sentence";
  className?: string;
};

/** Han characters and no kana or hangul: a Japanese or Korean form must not get pinyin. */
function isChineseText(text: string): boolean {
  return /\p{Script=Han}/u.test(text) && !/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(text);
}

/**
 * The stored reading, or for Chinese without one, pinyin LEXI generates. Other
 * languages show only what is stored. Renders nothing while there is nothing to
 * show, so a failed load just leaves the pinyin out.
 */
export function Pinyin({ text, stored, language, kind, className }: PinyinProps) {
  const reading = stored?.trim() ?? "";
  const needed = reading === "" && language === "zh" && isChineseText(text);
  const [generated, setGenerated] = useState<{ text: string; value: string } | null>(null);

  useEffect(() => {
    if (!needed) return;
    let cancelled = false;
    loadPinyin()
      .then((module) => {
        if (!cancelled) setGenerated({ text, value: formatPinyin(module, text, kind) });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [needed, text, kind]);

  if (reading) return <span className={className}>{reading}</span>;
  if (!needed || generated?.text !== text || !generated.value) return null;
  return (
    <span className={className} title="Pinyin worked out by LEXI. It can be wrong for a character with more than one reading.">
      {generated.value}
    </span>
  );
}
