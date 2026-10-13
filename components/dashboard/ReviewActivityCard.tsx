"use client";

import { useState } from "react";
import { Card } from "../ui/Card";
import { SegmentedPills } from "../ui/SegmentedPills";
import { ReviewActivityChart } from "../ui/ReviewActivityChart";
import { DUE_TODAY, REVIEW_ACTIVITY, REVIEW_DELTA_PERCENT } from "@/lib/placeholder-data";

const RANGES = ["Week", "Month", "Year"] as const;
type Range = (typeof RANGES)[number];

export function ReviewActivityCard() {
  const [range, setRange] = useState<Range>("Week");

  return (
    <Card
      title="Review activity"
      subtitle="Reviews per day, one series per language"
      control={
        <div className="hidden md:block">
          <SegmentedPills
            options={RANGES}
            value={range}
            label="Review activity range"
            onChange={setRange}
          />
        </div>
      }
      className="relative"
    >
      {/* TODO: range filtering needs the review history store (LEXI-022) */}

      <div className="stat-bubble absolute right-[var(--card-padding)] top-[var(--space-10)] w-fit">
        <p className="stat-value">+{REVIEW_DELTA_PERCENT}%</p>
        <p className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
          Due today {DUE_TODAY}
        </p>
      </div>

      <ReviewActivityChart data={REVIEW_ACTIVITY} />

      <div className="flex justify-center md:hidden">
        <SegmentedPills
          options={RANGES}
          value={range}
          label="Review activity range"
          onChange={setRange}
          size="md"
        />
      </div>
    </Card>
  );
}
