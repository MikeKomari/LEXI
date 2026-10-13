"use client";

import { useState } from "react";
import { Card } from "../ui/Card";
import { ProgressRow } from "../ui/ProgressRow";
import { SegmentedPills } from "../ui/SegmentedPills";
import { COVERAGE, type LanguageCoverage } from "@/lib/placeholder-data";
import { LANGUAGES, type LanguageCode } from "@/lib/profile";

const OPTIONS = LANGUAGES.map((language) => language.label);

export function CoverageCard() {
  const [label, setLabel] = useState<string>(OPTIONS[0] ?? "Chinese");
  const language = LANGUAGES.find((item) => item.label === label) ?? LANGUAGES[0];

  const coverage: LanguageCoverage =
    COVERAGE.find((item) => item.language === language?.code) ?? {
      language: (language?.code ?? "zh") as LanguageCode,
      enriched: 0,
      inReview: 0,
    };

  return (
    <Card
      title="Language coverage"
      subtitle={language ? `${language.label} ${language.nativeLabel}` : undefined}
      control={
        <SegmentedPills
          options={OPTIONS}
          value={label}
          label="Coverage language"
          onChange={setLabel}
        />
      }
    >
      <div className="card-inset flex flex-col gap-[var(--space-4)]">
        <ProgressRow label="Enriched" value={coverage.enriched} accent="var(--color-accent-lavender)" />
        <ProgressRow label="In review" value={coverage.inReview} accent="var(--color-accent-pink)" />
      </div>
    </Card>
  );
}
