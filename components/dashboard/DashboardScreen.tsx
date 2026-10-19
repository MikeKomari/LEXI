"use client";

import { Card } from "../ui/Card";
import { ListCard } from "../ui/ListCard";
import { DueRing } from "../ui/DueRing";
import { SERIES_COLOR } from "../ui/ReviewActivityChart";
import { useLiveQuery } from "../useLiveQuery";
import { CoverageCard } from "./CoverageCard";
import { DashboardGreeting } from "./DashboardGreeting";
import { ReviewActivityCard } from "./ReviewActivityCard";
import { dashboardSummary } from "@/application/dashboard";
import { LANGUAGES } from "@/lib/profile";

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function DashboardScreen() {
  const { data: summary } = useLiveQuery((db) => dashboardSummary(db), []);
  const zh = summary?.byLanguage.zh;

  const nextSteps = summary
    ? [
        {
          name: "Review",
          description:
            summary.dueNow > 0
              ? `Chinese first: ${zh?.due ?? 0} Chinese ${zh?.due === 1 ? "card is" : "cards are"} waiting.`
              : "Nothing is due. Your schedule is clear for now.",
          meta: `${summary.dueNow} due`,
          href: "/review",
          icon: "review" as const,
          action: summary.dueNow > 0 ? "Start" : "Open",
          tint: "tint-warm-a",
        },
        {
          name: "Enrich",
          description:
            summary.captured > 0
              ? "Turn captured words into Chinese, Japanese and Korean entries."
              : "Nothing waiting. Capture new words in the inbox first.",
          meta: plural(summary.captured, "capture", "captures"),
          href: summary.captured > 0 ? "/enrich" : "/inbox",
          icon: "enrich" as const,
          action: summary.captured > 0 ? "Enrich" : "Capture",
          tint: "tint-cool",
        },
        {
          name: "Vocabulary",
          description: "Browse every concept with its three languages and links.",
          meta: plural(summary.concepts, "concept", "concepts"),
          href: "/vocabulary",
          icon: "vocabulary" as const,
          action: "Browse",
          tint: "tint-warm-b",
        },
        // Only while there is nothing to review or browse yet.
        ...(summary.concepts === 0
          ? [
              {
                name: "New here?",
                description: "See how capture, enrich and review fit together in four short steps.",
                meta: "2 min read",
                href: "/guide",
                icon: "help" as const,
                action: "Read",
                tint: "tint-violet",
              },
            ]
          : []),
      ]
    : [];

  return (
    <>
      <DashboardGreeting />

      <div className="grid gap-[var(--gutter)] lg:grid-cols-3">
        <div className="flex flex-col gap-[var(--gutter)] lg:col-span-2">
          <ReviewActivityCard dueNow={summary?.dueNow} />

          <div className="grid gap-[var(--gutter)] md:grid-cols-2">
            <CoverageCard summary={summary} />

            <Card title="Review debt" subtitle="Share of each language due now">
              <div className="grid grid-cols-3 gap-[var(--space-3)] py-[var(--space-2)]">
                {LANGUAGES.map((language, index) => (
                  <DueRing
                    key={language.code}
                    index={index}
                    label={language.label}
                    badge={language.nativeLabel}
                    due={summary?.byLanguage[language.code].due ?? 0}
                    value={summary?.byLanguage[language.code].duePercent ?? 0}
                    fill={SERIES_COLOR[language.code]}
                  />
                ))}
              </div>
            </Card>
          </div>
        </div>

        <Card title="Next up" subtitle="Pick up where you left off">
          <ul className="-mx-[var(--space-3)] flex flex-col gap-[var(--space-1)]">
            {nextSteps.map((step, index) => (
              <ListCard key={step.name} index={index} {...step} />
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
