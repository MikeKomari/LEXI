"use client";

import Link from "next/link";
import { Card } from "../ui/Card";
import { Icon } from "../ui/Icon";
import { ListCard } from "../ui/ListCard";
import { RankedRow } from "../ui/RankedRow";
import { useLiveQuery } from "../useLiveQuery";
import { BackupReminderCard } from "./BackupReminderCard";
import { CoverageCard } from "./CoverageCard";
import { DashboardGreeting } from "./DashboardGreeting";
import { ForecastCard } from "./ForecastCard";
import { ReviewActivityCard } from "./ReviewActivityCard";
import { dashboardSummary } from "@/application/dashboard";
import { listLists } from "@/application/lists";
import { recentRecallRate, reviewForecast } from "@/application/review";
import { RecallCard } from "./RecallCard";
import { listTrickyWords } from "@/application/vocabulary";
import { LANGUAGE_TAG } from "@/domain/language";
import { LANGUAGES } from "@/lib/profile";

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function DashboardScreen() {
  const { data: summary } = useLiveQuery((db) => dashboardSummary(db), []);
  const { data: lists = [] } = useLiveQuery((db) => listLists(db), []);
  const { data: tricky = [] } = useLiveQuery((db) => listTrickyWords(db, 5), []);
  const { data: forecast } = useLiveQuery((db) => reviewForecast(db), []);
  const { data: recall } = useLiveQuery((db) => recentRecallRate(db), []);
  const zh = summary?.byLanguage.zh;
  // Lists with the most cards waiting first, so the stack points at what to study.
  const topLists = [...lists]
    .filter((entry) => entry.size > 0)
    .sort((a, b) => b.due - a.due || b.new - a.new)
    .slice(0, 3);
  const LIST_TINTS = ["tint-violet", "tint-warm-b", "tint-cool"];

  const nextSteps = summary
    ? [
        {
          name: "Review",
          description:
            summary.dueNow > 0
              ? `Chinese first: ${zh?.due ?? 0} Chinese ${zh?.due === 1 ? "card is" : "cards are"} waiting.`
              : summary.newCards > 0
                ? `Nothing is due. ${plural(summary.newCards, "new word is", "new words are")} ready to learn, a few each day.`
                : "Nothing is due. Your schedule is clear for now.",
          meta: summary.newCards > 0 ? `${summary.dueNow} due · ${summary.newCards} new` : `${summary.dueNow} due`,
          href: "/review",
          action: summary.dueNow > 0 || summary.newCards > 0 ? "Start" : "Open",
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
          action: summary.captured > 0 ? "Enrich" : "Capture",
          tint: "tint-cool",
        },
        {
          name: "Vocabulary",
          description: "Browse every concept with its three languages and links.",
          meta: plural(summary.concepts, "concept", "concepts"),
          href: "/vocabulary",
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
          <ForecastCard forecast={forecast} />

          <div className="grid gap-[var(--gutter)] md:grid-cols-2">
            <CoverageCard summary={summary} />

            <Card title="Review debt" subtitle="Share of each language due now">
              <div className="flex flex-col gap-[var(--space-5)]">
                {LANGUAGES.map((language) => (
                  <RankedRow
                    key={language.code}
                    label={`${language.label} · ${summary?.byLanguage[language.code].due ?? 0} due`}
                    badge={language.nativeLabel}
                    value={summary?.byLanguage[language.code].duePercent ?? 0}
                  />
                ))}
              </div>
            </Card>
          </div>
        </div>

        <div className="flex flex-col gap-[var(--gutter)]">
          <BackupReminderCard hasData={(summary?.concepts ?? 0) > 0} />

          <Card title="Next up" subtitle="Pick up where you left off">
            <div className="flex flex-col gap-[var(--gutter)]">
              {nextSteps.map((step, index) => (
                <ListCard key={step.name} index={index} {...step} />
              ))}
            </div>
          </Card>

          <RecallCard recall={recall} />

          {topLists.length > 0 && (
            <Card title="Your lists" subtitle="Study one group at a time">
              <div className="flex flex-col gap-[var(--gutter)]">
                {topLists.map((entry, index) => (
                  <ListCard
                    key={entry.list.id}
                    index={index}
                    name={entry.list.name}
                    description={entry.list.description || plural(entry.size, "word", "words")}
                    meta={entry.new > 0 ? `${entry.due} due · ${entry.new} new` : `${entry.due} due`}
                    href={`/review?list=${encodeURIComponent(entry.list.id)}`}
                    action={entry.due > 0 || entry.new > 0 ? "Review" : "Open"}
                    tint={LIST_TINTS[index % LIST_TINTS.length]!}
                  />
                ))}
              </div>
            </Card>
          )}

          {tricky.length > 0 && (
            <Card
              title="Tricky words"
              subtitle="Cards you have forgotten three times or more"
              control={
                <Link href="/review?list=tricky" className="pill pill-action h-8 text-[length:var(--text-caption)]">
                  Study them
                  <Icon name="arrow-right" size={16} />
                </Link>
              }
            >
              <ul className="flex flex-col gap-[var(--space-2)]">
                {tricky.map((row) => (
                  <li key={row.entry.id} className="flex items-baseline gap-[var(--space-3)]">
                    <span lang={LANGUAGE_TAG[row.entry.language]} className={`cjk-${row.entry.language} text-[length:var(--text-course-title)]`}>
                      {row.entry.writtenForm}
                    </span>
                    <span className="card-sub min-w-0 flex-1 truncate">{row.concept.label}</span>
                    <span className="chip">{plural(row.lapses, "lapse", "lapses")}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
