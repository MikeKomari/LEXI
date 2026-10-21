"use client";

import { Card } from "../ui/Card";
import type { ForecastDay } from "@/application/review";

function dayLabel(date: string, index: number): string {
  if (index === 0) return "Today";
  if (index === 1) return "Tomorrow";
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year!, month! - 1, day!).toLocaleDateString(undefined, { weekday: "short" });
}

function cards(count: number): string {
  return `${count} ${count === 1 ? "card" : "cards"}`;
}

/** Reviews coming up over the next week, one bar per day. New cards are paced separately and not shown. */
export function ForecastCard({ forecast }: { forecast: readonly ForecastDay[] | undefined }) {
  const days = forecast ?? [];
  const week = days.reduce((sum, day) => sum + day.due, 0);
  const peak = Math.max(1, ...days.map((day) => day.due));

  return (
    <Card title="Coming up" subtitle="Reviews due over the next seven days">
      <p className="flex items-baseline gap-[var(--space-2)]">
        <span className="stat-value">{days[0]?.due ?? 0}</span>
        <span className="card-sub">today · {cards(week)} this week</span>
      </p>

      {week === 0 ? (
        <p className="card-sub">Nothing scheduled yet. Cards appear here once you have reviewed them.</p>
      ) : (
        <div aria-hidden="true" className="grid h-[120px] grid-cols-7 items-end gap-[var(--space-2)]">
          {days.map((day, index) => (
            <div key={day.date} className="group relative flex h-full flex-col items-center justify-end gap-[var(--space-1)]">
              <span className="pointer-events-none absolute -top-1 z-10 hidden -translate-y-full whitespace-nowrap rounded-[var(--radius-inner)] bg-[var(--color-surface-pill)] px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-caption)] shadow-sm group-hover:block">
                {dayLabel(day.date, index)}: {cards(day.due)}
              </span>
              <div
                className="w-full max-w-[28px] rounded-t-[4px] bg-[var(--color-accent-lavender-strong)] transition-[height] duration-300"
                style={{ height: day.due === 0 ? "2px" : `${Math.max(6, (day.due / peak) * 88)}px`, opacity: day.due === 0 ? 0.4 : 1 }}
              />
              <span className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">{dayLabel(day.date, index)}</span>
            </div>
          ))}
        </div>
      )}

      <table className="sr-only">
        <caption>Reviews due per day</caption>
        <tbody>
          {days.map((day, index) => (
            <tr key={day.date}>
              <th scope="row">{dayLabel(day.date, index)}</th>
              <td>{cards(day.due)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
