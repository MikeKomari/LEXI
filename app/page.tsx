import { AppShell } from "@/components/shell/AppShell";
import { Card } from "@/components/ui/Card";
import { ListCard } from "@/components/ui/ListCard";
import { RankedRow } from "@/components/ui/RankedRow";
import { CoverageCard } from "@/components/dashboard/CoverageCard";
import { DashboardGreeting } from "@/components/dashboard/DashboardGreeting";
import { ReviewActivityCard } from "@/components/dashboard/ReviewActivityCard";
import { LISTS, REVIEW_DEBT } from "@/lib/placeholder-data";
import { LANGUAGES } from "@/lib/profile";

export default function DashboardPage() {
  return (
    <AppShell>
      <div className="flex flex-col gap-[var(--space-1)]">
        <DashboardGreeting />
        <p className="card-sub">Three languages, one lexicon. Review each on its own schedule.</p>
      </div>

      <div className="grid gap-[var(--gutter)] lg:grid-cols-3">
        <div className="flex flex-col gap-[var(--gutter)] lg:col-span-2">
          <ReviewActivityCard />

          <div className="grid gap-[var(--gutter)] md:grid-cols-2">
            <CoverageCard />

            <Card title="Review debt" subtitle="Share of each language still due">
              <div className="flex flex-col gap-[var(--space-5)]">
                {REVIEW_DEBT.map((row) => {
                  const language = LANGUAGES.find((item) => item.code === row.language);
                  return (
                    <RankedRow
                      key={row.language}
                      label={language?.label ?? row.language}
                      badge={language?.nativeLabel ?? row.language}
                      value={row.duePercent}
                    />
                  );
                })}
              </div>
            </Card>
          </div>
        </div>

        <Card title="Select a list" subtitle="Start where you left off">
          <div className="flex flex-col gap-[var(--gutter)]">
            {LISTS.map((list, index) => (
              <ListCard
                key={list.id}
                name={list.name}
                description={list.description}
                entryCount={list.entryCount}
                date={list.date}
                tint={list.tint}
                index={index}
              />
            ))}
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
