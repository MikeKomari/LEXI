"use client";

import { useEffect, useState } from "react";
import { Icon } from "../ui/Icon";

type Theme = "light" | "dark";

const STORAGE_KEY = "lexi-theme";

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    const initial: Theme = stored === "dark" ? "dark" : "light";
    setTheme(initial);
    document.documentElement.dataset.theme = initial;
  }, []);

  function choose(next: Theme) {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    window.localStorage.setItem(STORAGE_KEY, next);
  }

  return (
    <div
      role="radiogroup"
      aria-label="Colour theme"
      className="flex items-center gap-[var(--space-1)] rounded-[var(--radius-pill)] bg-[var(--color-surface-pill-muted)] p-[var(--space-1)]"
    >
      {(["light", "dark"] as const).map((option) => {
        const isActive = option === theme;
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={isActive}
            aria-label={option === "light" ? "Light theme" : "Dark theme"}
            onClick={() => choose(option)}
            className={`flex h-7 w-7 items-center justify-center rounded-[var(--radius-pill)] transition-colors duration-[var(--motion-fast)] ${
              isActive
                ? "bg-[var(--color-ink)] text-[var(--color-ink-on-dark)]"
                : "text-[var(--color-ink-muted)]"
            }`}
          >
            <Icon name={option === "light" ? "sun" : "moon"} size={16} />
          </button>
        );
      })}
    </div>
  );
}
