"use client";

import { useEffect, useState } from "react";
import { useProfile } from "../useProfile";
import { GREETING_WINDOW_HOURS, fillName, pickGreeting, type Greeting } from "@/lib/greetings";
import { LANGUAGE_LABELS, LANGUAGE_TAG } from "@/domain/language";

const RECHECK_MS = 10 * 60 * 1000;

/*
 * The greeting depends on the reader's local clock, so it is resolved in an
 * effect after mount. That keeps the dashboard statically prerenderable and
 * avoids a hydration mismatch. It is rechecked every ten minutes, so a
 * dashboard left open picks up the next three-hour greeting on its own.
 */
export function DashboardGreeting() {
  const [greeting, setGreeting] = useState<Greeting | null>(null);

  useEffect(() => {
    const update = () => setGreeting(pickGreeting(new Date()));
    update();
    const timer = setInterval(update, RECHECK_MS);
    return () => clearInterval(timer);
  }, []);

  const name = useProfile()?.name ?? "";

  return (
    <div className="flex flex-col gap-[var(--space-1)]">
      <h1 className="page-title">
        {greeting ? (
          <span
            lang={greeting.language === "en" ? "en" : LANGUAGE_TAG[greeting.language]}
            // Urbanist has no CJK glyphs, so Latin (the name) stays in the display
            // face and only the CJK characters fall through to the system font.
            style={
              greeting.language === "en"
                ? undefined
                : { fontFamily: `var(--font-urbanist), var(--font-cjk-${greeting.language})` }
            }
          >
            {fillName(greeting.text, name)}
          </span>
        ) : (
          // Holds the line height until the greeting is picked after mount.
          name || " "
        )}
      </h1>
      <p className="card-sub" title={`A new greeting every ${GREETING_WINDOW_HOURS} hours`}>
        {greeting && greeting.language !== "en" && greeting.gloss
          ? `${LANGUAGE_LABELS[greeting.language].label} · ${fillName(greeting.gloss, name)}`
          : "Three languages, one lexicon."}
      </p>
    </div>
  );
}
