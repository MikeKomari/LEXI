"use client";

import { useMemo, useState } from "react";
import { Card } from "../ui/Card";
import { SegmentedPills } from "../ui/SegmentedPills";
import { ReviewActivityChart, type ReviewPoint } from "../ui/ReviewActivityChart";
import { useLiveQuery } from "../useLiveQuery";
import { reviewActivity, type ActivityDay } from "@/application/review";

const RANGES = ["Week", "Month", "Year"] as const;
type Range = (typeof RANGES)[number];

const DAYS: Record<Range, number> = { Week: 7, Month: 30, Year: 365 };

const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const DAY_MONTH = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
const MONTH = new Intl.DateTimeFormat(undefined, { month: "short" });

function dateOf(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
}

/** A year of days is too dense to read, so it is summed into calendar months. */
function toPoints(days: readonly ActivityDay[], range: Range): ReviewPoint[] {
  if (range !== "Year") {
    const format = range === "Week" ? WEEKDAY : DAY_MONTH;
    return days.map((day) => ({ label: format.format(dateOf(day.date)), counts: day.counts }));
  }

  const months = new Map<string, ReviewPoint>();
  for (const day of days) {
    const key = day.date.slice(0, 7);
    const point = months.get(key) ?? { label: MONTH.format(dateOf(day.date)), counts: { zh: 0, ja: 0, ko: 0 } };
    point.counts.zh += day.counts.zh;
    point.counts.ja += day.counts.ja;
    point.counts.ko += day.counts.ko;
    months.set(key, point);
  }
  return [...months.values()];
}

export function ReviewActivityCard({ dueNow }: { dueNow: number | undefined }) {
  const [range, setRange] = useState<Range>("Week");
  const { data: days } = useLiveQuery((db) => reviewActivity(db, DAYS[range]), [range]);

  const points = useMemo(() => (days ? toPoints(days, range) : []), [days, range]);
  const today = days?.[days.length - 1];
  const reviewedToday = today ? today.counts.zh + today.counts.ja + today.counts.ko : 0;
  const totalInRange = points.reduce((sum, point) => sum + point.counts.zh + point.counts.ja + point.counts.ko, 0);

  return (
    <Card
      title="Review activity"
      subtitle={`Ratings per ${range === "Year" ? "month" : "day"}, one line per language`}
      control={
        <div className="hidden md:block">
          <SegmentedPills options={RANGES} value={range} label="Review activity range" onChange={setRange} />
        </div>
      }
    >
      <dl className="flex flex-wrap gap-x-[var(--space-8)] gap-y-[var(--space-2)]">
        <div className="flex items-baseline gap-[var(--space-2)]">
          <dt className="order-2 text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">reviewed today</dt>
          <dd className="stat-value order-1">{reviewedToday}</dd>
        </div>
        {dueNow !== undefined && (
          <div className="flex items-baseline gap-[var(--space-2)]">
            <dt className="order-2 text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">due now</dt>
            <dd className="stat-value order-1">{dueNow}</dd>
          </div>
        )}
      </dl>

      {!days ? (
        <div className="min-h-[180px]" aria-hidden="true" />
      ) : totalInRange === 0 ? (
        <p className="card-sub flex min-h-[180px] items-center">
          No reviews in this range yet. Every rating you give in Review is logged here, per language.
        </p>
      ) : (
        <ReviewActivityChart data={points} />
      )}

      <div className="flex justify-center md:hidden">
        <SegmentedPills options={RANGES} value={range} label="Review activity range" onChange={setRange} size="md" />
      </div>
    </Card>
  );
}
