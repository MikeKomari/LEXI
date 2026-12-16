"use client";

import Link from "next/link";
import { Card } from "../ui/Card";
import { KNOWN_AFTER_DAYS, RECALL_LOW, RECALL_MIN_REVIEWS, type RecallRate } from "@/domain/review";

/**
 * How often you remember cards you have known for three weeks or more, over
 * the last 30 days (TSD D-041). About nine in ten is healthy; well below
 * that, fewer new cards a day usually helps.
 */
export function RecallCard({ recall }: { recall: RecallRate | undefined }) {
  const percent = recall?.rate == null ? null : Math.round(recall.rate * 100);
  const low = recall?.rate != null && recall.rate < RECALL_LOW;

  return (
    <Card title="Recall rate" subtitle={`Cards known ${KNOWN_AFTER_DAYS}+ days, last 30 days`}>
      {percent === null ? (
        <p className="card-sub">
          Not enough reviews yet: {recall?.reviews ?? 0} of {RECALL_MIN_REVIEWS}. It appears once you have reviewed cards you
          have known for three weeks.
        </p>
      ) : (
        <>
          <p className="flex items-baseline gap-[var(--space-2)]">
            <span className="stat-value">{percent}%</span>
            <span className="card-sub">
              {recall!.recalled} of {recall!.reviews} remembered
            </span>
          </p>
          <p className="card-sub">
            {low ? (
              <>
                Below 80%: try fewer new cards a day in{" "}
                <Link href="/review" className="underline">
                  Review
                </Link>{" "}
                → Session settings until it climbs back.
              </>
            ) : (
              "About nine in ten is healthy. Much higher, and you could take a few more new cards a day."
            )}
          </p>
        </>
      )}
    </Card>
  );
}
