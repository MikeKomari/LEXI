"use client";

import type { LanguageCode } from "@/domain/language";
import { LANGUAGE_LABELS } from "@/domain/language";
import { speak } from "@/lib/speech";
import { useVoices } from "../useVoices";
import { Icon } from "./Icon";

type SpeakButtonProps = {
  text: string;
  language: LanguageCode;
  className?: string;
};

/** Plays `text` with an on-device voice. Renders nothing when the device has no voice for the language. */
export function SpeakButton({ text, language, className = "" }: SpeakButtonProps) {
  const voices = useVoices();
  if (!voices[language] || !text.trim()) return null;

  return (
    <button
      type="button"
      onClick={(event) => {
        // Inside a flashcard the button sits on the card face; do not flip it.
        event.stopPropagation();
        speak(text, language);
      }}
      aria-label={`Pronounce ${text} in ${LANGUAGE_LABELS[language].label}`}
      title="Listen"
      className={`icon-button h-8 w-8 shrink-0 ${className}`}
    >
      <Icon name="volume" size={16} />
    </button>
  );
}
