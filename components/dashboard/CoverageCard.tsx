"use client";

import { useState } from "react";
import { Card } from "../ui/Card";
import { ProgressRow } from "../ui/ProgressRow";
import { SegmentedPills } from "../ui/SegmentedPills";
import type { DashboardSummary } from "@/application/dashboard";
import { LANGUAGES } from "@/lib/profile";

const OPTIONS = LANGUAGES.map((language) => language.label);

export function CoverageCard({ summary }: { summary: DashboardSummary | undefined }) {
  const [label, setLabel] = useState<string>(OPTIONS[0] ?? "Chinese");
  const language = LANGUAGES.find((item) => item.label === label) ?? LANGUAGES[0]!;
  const row = summary?.byLanguage[language.code];

  return (
    <Card
      title="Language coverage"
      subtitle={`${language.label} ${language.nativeLabel}`}
      control={<SegmentedPills options={OPTIONS} value={label} label="Coverage language" onChange={setLabel} />}
    >
      <div className="card-inset flex flex-col gap-[var(--space-4)]">
        <ProgressRow
          label="Concepts with an entry"
          value={row?.coveragePercent ?? 0}
          detail={row && summary ? `${row.entries} of ${summary.concepts}` : undefined}
          accent="var(--color-accent-lavender)"
        />
        <ProgressRow
          label="Entries reviewed at least once"
          value={row?.inReviewPercent ?? 0}
          detail={row ? `${row.reviewed} of ${row.entries}` : undefined}
          accent="var(--color-accent-pink)"
        />
      </div>
    </Card>
  );
}
