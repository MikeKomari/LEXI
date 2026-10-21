"use client";

import { useSyncExternalStore } from "react";
import type { LanguageCode } from "@/domain/language";
import { pickVoice, speechSupported } from "@/lib/speech";

type Availability = Readonly<Record<LanguageCode, boolean>>;

const NONE: Availability = { zh: false, ja: false, ko: false };
let cached: Availability = NONE;

function read(): Availability {
  if (!speechSupported()) return NONE;
  const voices = window.speechSynthesis.getVoices();
  const next: Availability = {
    zh: pickVoice(voices, "zh") !== undefined,
    ja: pickVoice(voices, "ja") !== undefined,
    ko: pickVoice(voices, "ko") !== undefined,
  };
  // Same answer, same object, so React does not re-render for nothing.
  if (next.zh !== cached.zh || next.ja !== cached.ja || next.ko !== cached.ko) cached = next;
  return cached;
}

function subscribe(onChange: () => void): () => void {
  if (!speechSupported()) return () => undefined;
  // Browsers load voices after the page, and announce them with this event.
  window.speechSynthesis.addEventListener("voiceschanged", onChange);
  return () => window.speechSynthesis.removeEventListener("voiceschanged", onChange);
}

/** Which languages this device can pronounce with an on-device voice. */
export function useVoices(): Availability {
  return useSyncExternalStore(subscribe, read, () => NONE);
}
