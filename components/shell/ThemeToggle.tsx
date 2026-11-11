"use client";

import { useEffect, useId, useState } from "react";
import { motion } from "motion/react";
import { Icon } from "../ui/Icon";

type Theme = "light" | "dark";

const STORAGE_KEY = "lexi-theme";

/*
 * The rail shows this vertically from md up; phones, which have no rail, show
 * it horizontally in the header. Both copies mirror the <html> data-theme
 * attribute, so a choice made in one is reflected in the other.
 */
export function ThemeToggle({ orientation = "vertical" }: { orientation?: "vertical" | "horizontal" }) {
  const [theme, setTheme] = useState<Theme>("light");
  const layoutId = useId();

  // The bootstrap script in the root layout has already applied the stored
  // choice or the system preference, so mirror that instead of guessing, and
  // keep mirroring it when the other copy of the switch changes it.
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setTheme(root.dataset.theme === "dark" ? "dark" : "light");
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  function choose(next: Theme) {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage can be blocked (private mode). The theme still applies for this visit.
    }
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const next: Theme = theme === "light" ? "dark" : "light";
    choose(next);
    event.currentTarget.querySelector<HTMLButtonElement>(`[data-theme-option="${next}"]`)?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label="Colour theme"
      aria-orientation={orientation}
      onKeyDown={onKeyDown}
      className={`flex ${orientation === "vertical" ? "flex-col" : "flex-row"} items-center gap-[var(--space-1)] rounded-[var(--radius-pill)] bg-[var(--color-surface-pill-muted)] p-[var(--space-1)]`}
    >
      {(["light", "dark"] as const).map((option) => {
        const isActive = option === theme;
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={isActive}
            tabIndex={isActive ? 0 : -1}
            data-theme-option={option}
            aria-label={option === "light" ? "Light theme" : "Dark theme"}
            onClick={() => choose(option)}
            className={`relative flex h-7 w-7 items-center justify-center rounded-[var(--radius-pill)] transition-colors duration-[var(--motion-fast)] ${
              isActive
                ? "text-[var(--color-on-action)]"
                : "text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={`${layoutId}-theme`}
                className="absolute inset-0 z-0 rounded-[var(--radius-pill)] bg-[var(--color-action)]"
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
