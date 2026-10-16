"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { Card } from "../ui/Card";
import { Chip } from "../ui/Chip";
import { Icon } from "../ui/Icon";
import { SegmentedPills } from "../ui/SegmentedPills";
import { useLexiDatabase } from "../DatabaseProvider";
import {
  listReviewQueue,
  recordReviewRating,
  reviewOverviewStats,
  type LanguageReviewStats,
  type ReviewQueueItem,
} from "@/application/review";
import type { ReviewRating } from "@/domain/review";
import type { LanguageCode } from "@/domain/language";

const LANGUAGE_FILTERS = ["All", "Chinese", "Japanese", "Korean"] as const;
type LanguageFilter = (typeof LANGUAGE_FILTERS)[number];

function filterToLanguage(value: LanguageFilter): LanguageCode | "all" {
  if (value === "Chinese") return "zh";
  if (value === "Japanese") return "ja";
  if (value === "Korean") return "ko";
  return "all";
}

const LANGUAGE_LABEL: Record<LanguageCode, string> = {
  zh: "Chinese",
  ja: "Japanese",
  ko: "Korean",
};

const LANGUAGE_FONT_CLASS: Record<LanguageCode, string> = {
  zh: "cjk-zh",
  ja: "cjk-ja",
  ko: "cjk-ko",
};

type ActiveCardProps = {
  card: ReviewQueueItem;
  isFlipped: boolean;
  onFlip: () => void;
  onRate: (rating: ReviewRating) => void;
};

function ActiveFlashcard({ card, isFlipped, onFlip, onRate }: ActiveCardProps) {
  const firstExample = card.examples[0];

  return (
    <Card className="min-h-[340px] justify-between">
      {/* Card Top: Language and Concept tags */}
      <div className="flex items-start justify-between">
        <div className="flex flex-wrap items-center gap-[var(--space-2)]">
          <Chip>{LANGUAGE_LABEL[card.entry.language]}</Chip>
          {card.concept.tags.map((tag) => (
            <span key={tag} className="chip">
              {tag}
            </span>
          ))}
        </div>
        <span className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
          Press Space to flip
        </span>
      </div>

      {/* Card Body */}
      <div
        onClick={onFlip}
        className="my-[var(--space-4)] flex cursor-pointer flex-col items-center justify-center gap-[var(--space-3)] rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-8)] text-center transition-transform active:scale-[0.99]"
      >
        <span
          className={`${
            LANGUAGE_FONT_CLASS[card.entry.language]
          } text-5xl font-[number:var(--weight-medium)] text-[var(--color-ink)] select-none md:text-6xl`}
        >
          {card.entry.writtenForm}
        </span>

        {!isFlipped ? (
          <p className="card-sub mt-[var(--space-3)] text-[length:var(--text-label)]">
            Tap or press Space to reveal reading & meaning
          </p>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="mt-[var(--space-2)] flex flex-col items-center gap-[var(--space-2)]"
          >
            <span className="font-mono text-[length:var(--text-course-title)] text-[var(--color-accent-lavender)]">
              {card.entry.reading}
            </span>
            <p className="max-w-[480px] text-[length:var(--text-card-title)] text-[var(--color-ink)]">
              {card.entry.meaning}
            </p>

            {firstExample && (
              <div className="mt-[var(--space-3)] flex flex-col gap-[var(--space-1)] rounded-[var(--radius-inner)] bg-[var(--color-surface-base)] p-[var(--space-3)] text-left">
                <span className="text-[length:var(--text-caption)] font-bold text-[var(--color-ink-muted)]">
                  Example:
                </span>
                <span className="cjk text-[length:var(--text-label)] text-[var(--color-ink)]">
                  {firstExample.text}
                </span>
                {firstExample.translation && (
                  <span className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
                    {firstExample.translation}
                  </span>
                )}
              </div>
            )}
          </motion.div>
        )}
      </div>

      {/* Rating Buttons */}
      {!isFlipped ? (
        <button
          type="button"
          onClick={onFlip}
          className="pill pill-ink h-11 w-full justify-center text-[length:var(--text-label)]"
        >
          Show Answer (Space)
        </button>
      ) : (
        <div className="flex flex-col gap-[var(--space-2)]">
          <p className="card-sub text-center text-[length:var(--text-caption)]">
            Rate how well you knew this:
          </p>
          <div className="grid grid-cols-2 gap-[var(--space-2)] sm:grid-cols-4">
            <button
              type="button"
              onClick={() => onRate("again")}
              className="pill h-11 justify-center !bg-[var(--color-icon-tile-warm)] font-[number:var(--weight-medium)] text-[var(--color-ink)]"
            >
              Again (1)
            </button>
            <button
              type="button"
              onClick={() => onRate("hard")}
              className="pill h-11 justify-center bg-[var(--color-surface-inset)] font-[number:var(--weight-medium)] text-[var(--color-ink)]"
            >
              Hard (2)
            </button>
            <button
              type="button"
              onClick={() => onRate("good")}
              className="pill h-11 justify-center bg-[var(--color-accent-lavender-soft)] font-[number:var(--weight-medium)] text-[var(--color-ink)]"
            >
              Good (3)
            </button>
            <button
              type="button"
              onClick={() => onRate("easy")}
              className="pill pill-ink h-11 justify-center font-[number:var(--weight-medium)]"
            >
              Easy (4)
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}

export function FlashcardReview() {
  const { db, error } = useLexiDatabase();

  const [filter, setFilter] = useState<LanguageFilter>("All");
  const [queue, setQueue] = useState<readonly ReviewQueueItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<Record<LanguageCode, LanguageReviewStats> | null>(null);
  const [reviewedCount, setReviewedCount] = useState(0);

  const loadData = useCallback(async () => {
    if (!db) return;
    setLoading(true);
    const lang = filterToLanguage(filter);
    const [nextQueue, nextStats] = await Promise.all([
      listReviewQueue(db, { language: lang }),
      reviewOverviewStats(db),
    ]);
    setQueue(nextQueue);
    setStats(nextStats);
    setCurrentIndex(0);
    setIsFlipped(false);
    setLoading(false);
  }, [db, filter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const currentCard = queue[currentIndex];

  const handleFlip = useCallback(() => {
    setIsFlipped((prev) => !prev);
  }, []);

  const handleRating = useCallback(
    async (rating: ReviewRating) => {
      if (!db || !currentCard) return;

      await recordReviewRating(db, currentCard.entry.id, rating);
      setReviewedCount((prev) => prev + 1);
      setIsFlipped(false);

      if (currentIndex + 1 < queue.length) {
        setCurrentIndex((prev) => prev + 1);
      } else {
        setCurrentIndex(queue.length);
      }
    },
    [db, currentCard, currentIndex, queue.length],
  );

  // Keyboard navigation: Space to flip, 1-4 for ratings
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        event.target instanceof HTMLSelectElement
      ) {
        return;
      }

      if (event.code === "Space") {
        event.preventDefault();
        handleFlip();
      } else if (isFlipped) {
        if (event.key === "1") {
          event.preventDefault();
          void handleRating("again");
        } else if (event.key === "2") {
          event.preventDefault();
          void handleRating("hard");
        } else if (event.key === "3") {
          event.preventDefault();
          void handleRating("good");
        } else if (event.key === "4") {
          event.preventDefault();
          void handleRating("easy");
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleFlip, handleRating, isFlipped]);

  const activeStats =
    stats &&
    (filter === "Chinese"
      ? stats.zh
      : filter === "Japanese"
      ? stats.ja
      : filter === "Korean"
      ? stats.ko
      : {
          language: "zh" as LanguageCode,
          total: stats.zh.total + stats.ja.total + stats.ko.total,
          due: stats.zh.due + stats.ja.due + stats.ko.due,
          learning: stats.zh.learning + stats.ja.learning + stats.ko.learning,
          mastered: stats.zh.mastered + stats.ja.mastered + stats.ko.mastered,
        });

  return (
    <>
      <div className="flex flex-col gap-[var(--space-2)] md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="page-title">Flashcard Review</h1>
          <p className="card-sub">
            Spaced repetition study with independent tracking for each language.
          </p>
        </div>
        <SegmentedPills
          options={LANGUAGE_FILTERS}
          value={filter}
          label="Filter flashcards by language"
          onChange={setFilter}
        />
      </div>

      {error && (
        <p className="rounded-[var(--radius-inner)] bg-[var(--color-icon-tile-warm)] p-[var(--space-3)] text-[length:var(--text-label)]">
          {error}
        </p>
      )}

      {activeStats && (
        <Card title="Study progress" subtitle="Spaced repetition status">
          <dl className="grid grid-cols-2 gap-[var(--space-4)] md:grid-cols-4">
            <div>
              <dt className="card-sub">Total cards</dt>
              <dd className="stat-value">{activeStats.total}</dd>
            </div>
            <div>
              <dt className="card-sub">Due for review</dt>
              <dd className="stat-value">{activeStats.due}</dd>
            </div>
            <div>
              <dt className="card-sub">In learning</dt>
              <dd className="stat-value">{activeStats.learning}</dd>
            </div>
            <div>
              <dt className="card-sub">Mastered</dt>
              <dd className="stat-value">{activeStats.mastered}</dd>
            </div>
          </dl>
        </Card>
      )}

      {loading ? (
        <Card>
          <p className="card-sub py-[var(--space-6)] text-center">Loading your flashcards...</p>
        </Card>
      ) : queue.length === 0 ? (
        <Card title="No cards in review queue">
          <div className="flex flex-col items-center justify-center gap-[var(--space-4)] py-[var(--space-8)] text-center">
            <Icon name="check" size={24} className="text-[var(--color-ink)]" />
            <p className="card-sub max-w-[420px]">
              You don&apos;t have any cards ready to review for this language yet. Capture and enrich words to add them to your lexicon!
            </p>
            <Link href="/inbox" className="pill pill-ink h-9">
              Go to Inbox
              <Icon name="plus" size={16} />
            </Link>
          </div>
        </Card>
      ) : currentIndex >= queue.length || !currentCard ? (
        <Card title="Session complete!">
          <div className="flex flex-col items-center justify-center gap-[var(--space-4)] py-[var(--space-8)] text-center">
            <span className="text-4xl">🎉</span>
            <h2 className="card-title">All caught up!</h2>
            <p className="card-sub max-w-[420px]">
              You reviewed {reviewedCount} {reviewedCount === 1 ? "card" : "cards"} in this session. Your mastery and spaced repetition schedules have been updated.
            </p>
            <div className="flex gap-[var(--space-3)]">
              <button
                type="button"
                onClick={() => void loadData()}
                className="pill pill-ink h-9"
              >
                Review again
                <Icon name="review" size={16} />
              </button>
              <Link href="/vocabulary" className="pill h-9">
                Browse Vocabulary
              </Link>
            </div>
          </div>
        </Card>
      ) : (
        <div className="flex flex-col gap-[var(--space-4)]">
          {/* Header queue indicator */}
          <div className="flex items-center justify-between px-[var(--space-2)]">
            <span className="card-sub">
              Card {currentIndex + 1} of {queue.length}
            </span>
            <span className="chip">
              Mastery: {currentCard.reviewState.mastery}%
            </span>
          </div>

          {/* Flashcard container */}
          <AnimatePresence mode="wait">
            <motion.div
              key={currentCard.entry.id}
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.98 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            >
              <ActiveFlashcard
                card={currentCard}
                isFlipped={isFlipped}
                onFlip={handleFlip}
                onRate={handleRating}
              />
            </motion.div>
          </AnimatePresence>
        </div>
      )}
    </>
  );
}
