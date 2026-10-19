"use client";

import { motion } from "motion/react";
import { useId } from "react";
import { LANGUAGES, type LanguageCode } from "@/lib/profile";

export type ReviewPoint = {
  label: string;
  counts: Record<LanguageCode, number>;
};

// Past this many points the axis labels collide, so only every nth is shown.
const MAX_AXIS_LABELS = 7;

const W = 600;
const H = 180;
const PAD_TOP = 18;
const PAD_BOTTOM = 14;

const SERIES_COLOR: Record<LanguageCode, string> = {
  zh: "var(--color-accent-lavender)",
  ja: "var(--color-accent-pink)",
  ko: "var(--color-accent-pink-strong)",
};

type Point = readonly [number, number];

function smoothPath(points: readonly Point[]): string {
  if (points.length === 0) return "";
  const first = points[0];
  if (!first) return "";
  if (points.length === 1) return `M ${first[0]} ${first[1]}`;

  const parts = [`M ${first[0]} ${first[1]}`];
  const tension = 0.2;

  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    if (!p0 || !p1 || !p2 || !p3) continue;

    // Control points stay between the two ends of each segment. Unclamped, a
    // jump from zero overshoots and the line dips below the baseline, which
    // reads as a negative number of reviews.
    const low = Math.min(p1[1], p2[1]);
    const high = Math.max(p1[1], p2[1]);
    const clamp = (y: number) => Math.min(high, Math.max(low, y));
    const c1x = p1[0] + (p2[0] - p0[0]) * tension;
    const c1y = clamp(p1[1] + (p2[1] - p0[1]) * tension);
    const c2x = p2[0] - (p3[0] - p1[0]) * tension;
    const c2y = clamp(p2[1] - (p3[1] - p1[1]) * tension);

    parts.push(`C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`);
  }

  return parts.join(" ");
}

function toPoints(values: readonly number[], max: number): Point[] {
  const span = Math.max(1, values.length - 1);
  const usableHeight = H - PAD_TOP - PAD_BOTTOM;
  return values.map((value, index) => {
    const x = (index / span) * W;
    const y = PAD_TOP + usableHeight - (value / max) * usableHeight;
    return [x, y] as const;
  });
}

function areaPath(points: readonly Point[]): string {
  const line = smoothPath(points);
  if (!line) return "";
  const last = points[points.length - 1];
  const first = points[0];
  if (!last || !first) return "";
  return `${line} L ${last[0].toFixed(2)} ${H} L ${first[0].toFixed(2)} ${H} Z`;
}

export function ReviewActivityChart({ data }: { data: readonly ReviewPoint[] }) {
  const gradientPrefix = useId();

  const valuesByLanguage = LANGUAGES.map((language) => ({
    language,
    values: data.map((point) => point.counts[language.code]),
  }));

  const max = Math.max(
    1,
    ...valuesByLanguage.flatMap((series) => series.values),
  );
  const total = valuesByLanguage.reduce((sum, series) => sum + series.values.reduce((a, b) => a + b, 0), 0);
  const labelStep = Math.ceil(data.length / MAX_AXIS_LABELS);

  return (
    <div className="flex flex-col gap-[var(--space-4)]">
      <ul className="flex flex-wrap items-center gap-[var(--space-4)]">
        {LANGUAGES.map((language) => (
          <li
            key={language.code}
            className="flex items-center gap-[var(--space-2)] text-[length:var(--text-caption)] text-[var(--color-ink-muted)]"
          >
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-[var(--radius-pill)]"
              style={{ backgroundColor: SERIES_COLOR[language.code] }}
            />
            {language.label}
          </li>
        ))}
      </ul>

      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="h-[180px] w-full"
          role="img"
          aria-label={`${total} reviews: ${LANGUAGES.map(
            (l, index) => `${l.label} ${valuesByLanguage[index]?.values.reduce((a, b) => a + b, 0) ?? 0}`,
          ).join(", ")}`}
        >
          <defs>
            {valuesByLanguage.map(({ language }) => (
              <linearGradient
                key={language.code}
                id={`${gradientPrefix}-${language.code}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0%" stopColor={SERIES_COLOR[language.code]} stopOpacity="0.38" />
                <stop offset="100%" stopColor={SERIES_COLOR[language.code]} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>

          {valuesByLanguage.map(({ language, values }, idx) => {
            const points = toPoints(values, max);
            return (
              <g key={language.code}>
                <motion.path
                  d={areaPath(points)}
                  fill={`url(#${gradientPrefix}-${language.code})`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.5, delay: idx * 0.1, ease: [0.22, 1, 0.36, 1] }}
                />
                <motion.path
                  d={smoothPath(points)}
                  fill="none"
                  stroke={SERIES_COLOR[language.code]}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.7, delay: idx * 0.1, ease: [0.22, 1, 0.36, 1] }}
                />
              </g>
            );
          })}
        </svg>
      </div>

      <ul aria-hidden="true" className="flex justify-between text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
        {data
          .filter((_, index) => index % labelStep === 0 || index === data.length - 1)
          .map((point, index) => (
            <li key={`${point.label}-${index}`}>{point.label}</li>
          ))}
      </ul>
    </div>
  );
}

export { SERIES_COLOR };
