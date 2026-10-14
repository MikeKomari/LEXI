"use client";

import { motion } from "motion/react";
import { useId } from "react";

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

  return (
    <div role="tablist" aria-label={label} className="flex items-center gap-[var(--space-2)]">
      {options.map((option) => {
        const isActive = option === value;
        return (
          <motion.button
            key={option}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(option)}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
            className={`pill relative overflow-hidden transition-colors duration-150 ${
              isActive ? "!bg-transparent text-[var(--color-ink-on-dark)]" : "text-[var(--color-ink)]"
            } ${
              size === "sm" ? "px-[var(--space-4)] py-[var(--space-1)]" : "px-[var(--space-5)] py-[var(--space-2)]"
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={`${groupId}-active`}
                className="absolute inset-0 z-0 rounded-[var(--radius-pill)] bg-[var(--color-ink)]"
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
