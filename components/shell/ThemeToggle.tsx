"use client";

import { useEffect, useId, useState } from "react";
import { motion } from "motion/react";
import { Icon } from "../ui/Icon";

type Theme = "light" | "dark";

const STORAGE_KEY = "lexi-theme";

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("light");
  const layoutId = useId();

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
            className={`relative flex h-7 w-7 items-center justify-center rounded-[var(--radius-pill)] transition-colors duration-[var(--motion-fast)] ${
              isActive
                ? "text-[var(--color-ink-on-dark)]"
                : "text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={`${layoutId}-theme`}
                className="absolute inset-0 z-0 rounded-[var(--radius-pill)] bg-[var(--color-ink)]"
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              />
            )}
            <span className="relative z-10 flex items-center justify-center">
              <Icon name={option === "light" ? "sun" : "moon"} size={16} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
