"use client";

import { motion } from "motion/react";
import { useId, useRef } from "react";

type SegmentedPillsProps<T extends string> = {
  options: readonly T[];
  value: T;
  label: string;
  onChange: (value: T) => void;
  size?: "sm" | "md";
};

export function SegmentedPills<T extends string>({
  options,
  value,
  label,
  onChange,
  size = "sm",
}: SegmentedPillsProps<T>) {
  const groupId = useId();
  const groupRef = useRef<HTMLDivElement>(null);

  /*
   * These pills pick one value from a set, so they are a radio group, not tabs:
   * there is no tab panel. Arrow keys move the choice, and only the selected
   * pill is in the Tab order.
   */
  function onKeyDown(event: React.KeyboardEvent) {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const index = options.indexOf(value);
    const next = options[(index + step + options.length) % options.length];
    if (next === undefined) return;
    onChange(next);
    groupRef.current?.querySelector<HTMLButtonElement>(`[data-option="${CSS.escape(next)}"]`)?.focus();
  }

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="flex flex-wrap items-center gap-[var(--space-2)]"
    >
      {options.map((option) => {
        const isActive = option === value;
        return (
          <motion.button
            key={option}
            type="button"
            role="radio"
            aria-checked={isActive}
            tabIndex={isActive ? 0 : -1}
            data-option={option}
            onClick={() => onChange(option)}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
            className={`pill relative overflow-hidden transition-colors duration-150 ${
              isActive ? "!bg-transparent text-[var(--color-on-action)]" : "text-[var(--color-ink)]"
            } ${
              size === "sm" ? "px-[var(--space-4)] py-[var(--space-1)]" : "px-[var(--space-5)] py-[var(--space-2)]"
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={`${groupId}-active`}
                className="absolute inset-0 z-0 rounded-[var(--radius-pill)] bg-[var(--color-action)]"
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              />
            )}
            <span className="relative z-10 select-none">{option}</span>
          </motion.button>
        );
      })}
    </div>
  );
}
