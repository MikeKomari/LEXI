"use client";

import { motion } from "motion/react";

type ProgressRowProps = {
  label: string;
  value: number;
  accent: string;
  /** Raw numbers behind the percentage, such as "12 of 40". */
  detail?: string;
};

export function ProgressRow({ label, value, accent, detail }: ProgressRowProps) {
  return (
    <div className="flex flex-col gap-[var(--space-2)]">
      <div className="flex items-baseline justify-between gap-[var(--space-3)] text-[length:var(--text-label)] font-[number:var(--weight-medium)]">
        <span>{label}</span>
        <span className="text-[var(--color-ink-muted)]">
          {detail ? `${detail} · ` : ""}
          {value}%
        </span>
      </div>
      <div
        className="progress-track"
        style={{ "--fill": accent } as React.CSSProperties}
        role="progressbar"
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <motion.div
          className="progress-fill"
          initial={{ width: "0%" }}
          animate={{ width: `${value}%` }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        />
      </div>
    </div>
  );
}
