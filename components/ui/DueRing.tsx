"use client";

import { motion } from "motion/react";

type DueRingProps = {
  /** Native name of the language, shown under the ring. */
  badge: string;
  label: string;
  due: number;
  /** Share of the language's cards due now, 0 to 100. */
  value: number;
  /** The language's series colour, as a CSS colour or variable. */
  fill: string;
  index: number;
};

const SIZE = 88;
const STROKE = 8;
const R = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * R;

/*
 * One language's review debt as a ring. The arc uses the language's chart
 * colour, darkened toward the ink so a pastel arc still reads on the card.
 * The figures are plain text under the ring, which is decorative.
 */
export function DueRing({ badge, label, due, value, fill, index }: DueRingProps) {
  const clamped = Math.min(100, Math.max(0, value));

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.26, delay: index * 0.05, ease: [0.22, 1, 0.36, 1] }}
      className="flex flex-col items-center gap-[var(--space-2)] text-center"
    >
      <div className="relative" style={{ width: SIZE, height: SIZE }}>
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true" className="-rotate-90">
          <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke="var(--color-track)" strokeWidth={STROKE} />
          {clamped > 0 && (
            <circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={R}
              fill="none"
              stroke={`color-mix(in srgb, ${fill} 70%, var(--color-ink))`}
              strokeWidth={STROKE}
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={CIRCUMFERENCE * (1 - clamped / 100)}
            />
          )}
        </svg>
        <span className="cjk absolute inset-0 flex items-center justify-center text-[length:var(--text-body)] font-[number:var(--weight-medium)]">
          {badge}
        </span>
      </div>
      <div className="flex flex-col">
        <span className="font-[family-name:var(--font-display)] text-[length:var(--text-card-title)] font-[number:var(--weight-medium)] leading-[var(--leading-tight)]">
          {clamped}%
        </span>
        <span className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
          {label} · {due} due
        </span>
      </div>
    </motion.div>
  );
}
