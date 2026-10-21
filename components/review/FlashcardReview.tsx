"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { Card } from "../ui/Card";
import { Chip } from "../ui/Chip";
import { Icon } from "../ui/Icon";
import { SpeakButton } from "../ui/SpeakButton";
import { SegmentedPills } from "../ui/SegmentedPills";
import { useLexiDatabase } from "../DatabaseProvider";
import { useLiveQuery } from "../useLiveQuery";
import {
  listReviewQueue,
  recordReviewRating,
  reviewOverviewStats,
  type ReviewQueueItem,
} from "@/application/review";
import { listConceptIds, listLists } from "@/application/lists";
import type { ReviewRating } from "@/domain/review";
import { LANGUAGE_LABELS, LANGUAGE_TAG, type LanguageCode } from "@/domain/language";
import { speak } from "@/lib/speech";

const LANGUAGE_FILTERS = ["All", "Chinese", "Japanese", "Korean"] as const;
type LanguageFilter = (typeof LANGUAGE_FILTERS)[number];

function filterToLanguage(value: LanguageFilter): LanguageCode | "all" {
  if (value === "Chinese") return "zh";
  if (value === "Japanese") return "ja";
  if (value === "Korean") return "ko";
  return "all";
}

const RATINGS: readonly { rating: ReviewRating; label: string; key: string; className: string }[] = [
  { rating: "again", label: "Again", key: "1", className: "!bg-[var(--color-icon-tile-warm)]" },
  { rating: "hard", label: "Hard", key: "2", className: "bg-[var(--color-surface-inset)]" },
  { rating: "good", label: "Good", key: "3", className: "bg-[var(--color-accent-lavender-soft)]" },
  { rating: "easy", label: "Easy", key: "4", className: "pill-action" },
];

type ActiveCardProps = {
  card: ReviewQueueItem;
  isFlipped: boolean;
  onFlip: () => void;
  onRate: (rating: ReviewRating) => void;
};

function ActiveFlashcard({ card, isFlipped, onFlip, onRate }: ActiveCardProps) {
  const firstExample = card.examples[0];
  const lang = LANGUAGE_TAG[card.entry.language];

  return (
    <Card className="min-h-[340px] justify-between">
      <div className="flex items-start justify-between gap-[var(--space-3)]">
        <div className="flex flex-wrap items-center gap-[var(--space-2)]">
          <Chip>{LANGUAGE_LABELS[card.entry.language].label}</Chip>
          {card.concept.tags.map((tag) => (
            <span key={tag} className="chip">
              {tag}
            </span>
          ))}
        </div>
        <span className="flex items-center gap-[var(--space-2)]">
          <span className="hidden text-[length:var(--text-caption)] text-[var(--color-ink-muted)] md:inline">
            Space to flip · 1–4 to rate · P to listen
          </span>
          <SpeakButton text={card.entry.writtenForm} language={card.entry.language} />
        </span>
      </div>

      {/* A button, so the card face itself is reachable and operable by keyboard. */}
      <button
        type="button"
        onClick={onFlip}
        aria-label={isFlipped ? "Hide the answer" : "Show the answer"}
        className="my-[var(--space-4)] flex w-full flex-col items-center justify-center gap-[var(--space-3)] rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-8)] text-center transition-transform active:scale-[0.99]"
      >
        <span
          lang={lang}
          className={`cjk-${card.entry.language} select-none text-5xl font-[number:var(--weight-medium)] text-[var(--color-ink)] md:text-6xl`}
        >
          {card.entry.writtenForm}
        </span>

        {!isFlipped ? (
          <span className="card-sub mt-[var(--space-3)] text-[length:var(--text-label)]">
            Tap to reveal the reading and meaning
          </span>
        ) : (
          <motion.span
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="mt-[var(--space-2)] flex flex-col items-center gap-[var(--space-2)]"
          >
            {card.entry.reading && (
              <span className="text-[length:var(--text-card-title)] font-[number:var(--weight-medium)] text-[var(--color-ink-muted)]">
                {card.entry.reading}
              </span>
            )}
            <span className="max-w-[480px] text-[length:var(--text-card-title)] text-[var(--color-ink)]">
              {card.entry.meaning}
            </span>

            {card.siblings.length > 0 && (
              <span className="mt-[var(--space-2)] flex flex-wrap justify-center gap-[var(--space-2)]">
                {card.siblings.map((sibling) => (
                  <span
                    key={sibling.id}
                    className="flex items-baseline gap-[var(--space-2)] rounded-[var(--radius-pill)] bg-[var(--color-surface-pill)] px-[var(--space-3)] py-[var(--space-1)]"
                  >
                    <span className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
                      {LANGUAGE_LABELS[sibling.language].nativeLabel}
                    </span>
                    <span lang={LANGUAGE_TAG[sibling.language]} className={`cjk-${sibling.language} text-[length:var(--text-body)]`}>
                      {sibling.writtenForm}
                    </span>
                    {sibling.reading && (
                      <span className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
                        {sibling.reading}
                      </span>
                    )}
                  </span>
                ))}
              </span>
            )}

            {firstExample && (
              <span className="mt-[var(--space-3)] flex flex-col gap-[var(--space-1)] rounded-[var(--radius-inner)] bg-[var(--color-surface)] p-[var(--space-3)] text-left">
                <span lang={lang} className="cjk text-[length:var(--text-label)] text-[var(--color-ink)]">
                  {firstExample.text}
                </span>
                {firstExample.translation && (
                  <span className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">
                    {firstExample.translation}
                  </span>
                )}
              </span>
            )}
          </motion.span>
        )}
      </button>

      {!isFlipped ? (
        <button
          type="button"
          onClick={onFlip}
          className="pill pill-action h-11 w-full justify-center text-[length:var(--text-label)]"
        >
          Show answer
        </button>
      ) : (
        <div className="flex flex-col gap-[var(--space-2)]">
          <p className="card-sub text-center">How well did you know it?</p>
          <div className="grid grid-cols-2 gap-[var(--space-2)] sm:grid-cols-4">
            {RATINGS.map((option) => (
              <button
                key={option.rating}
                type="button"
                onClick={() => onRate(option.rating)}
                aria-keyshortcuts={option.key}
                className={`pill h-11 justify-center font-[number:var(--weight-medium)] ${option.className}`}
              >
                {option.label}
                <span className="opacity-60">{option.key}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}

/**
 * Keys typed into a field belong to it, and Space or Enter on a focused button
 * or link activates that control. Without this, Space on a focused "Good"
 * button flipped the card back instead of rating it.
 */
function ownsKey(target: EventTarget | null, key: string): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.closest("input, textarea, select, [contenteditable='true']")) return true;
  return (key === " " || key === "Enter") && target.closest("button, a, [role='radio']") !== null;
}

export function FlashcardReview() {
  const { db, error } = useLexiDatabase();

  const [filter, setFilter] = useState<LanguageFilter>("All");
  // A session is a snapshot: rating a card must not reshuffle the cards still to come.
  const [queue, setQueue] = useState<readonly ReviewQueueItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);
  // "" studies every word; otherwise the id of one list.
  const [listId, setListId] = useState("");
  // Practice takes cards that are not due yet, for when the schedule is clear.
  const [practice, setPractice] = useState(false);
  // How many cards a practice session would hold, shown when nothing is due.
  const [practiceCount, setPracticeCount] = useState(0);
  // The entry being rated. Guarding per card lets the next card be rated while
  // the previous write is still committing.
  const ratedEntry = useRef<string | null>(null);
  const loadTicket = useRef(0);

  const { data: stats } = useLiveQuery((database) => reviewOverviewStats(database), []);
  const { data: lists = [] } = useLiveQuery((database) => listLists(database), []);

  // A link such as /review?list=lst_… opens straight onto that list.
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("list");
    if (requested) setListId(requested);
  }, []);

  const startSession = useCallback(async () => {
    if (!db) return;
    const ticket = ++loadTicket.current;
    setLoading(true);
    let nextQueue: ReviewQueueItem[];
    let waiting = 0;
    try {
      const scope = {
        language: filterToLanguage(filter),
        ...(listId ? { conceptIds: await listConceptIds(db, listId) } : {}),
      };
      nextQueue = await listReviewQueue(db, { ...scope, includeNotDue: practice });
      if (nextQueue.length === 0 && !practice) {
        waiting = (await listReviewQueue(db, { ...scope, includeNotDue: true })).length;
      }
    } catch (cause) {
      if (ticket !== loadTicket.current) return;
      setSaveError(`Could not load your cards. ${cause instanceof Error ? cause.message : ""}`.trim());
      setQueue([]);
      setLoading(false);
      return;
    }
    if (ticket !== loadTicket.current) return;
    ratedEntry.current = null;
    setPracticeCount(waiting);
    setQueue(nextQueue);
    setCurrentIndex(0);
    setIsFlipped(false);
    setReviewedCount(0);
    setLoading(false);
  }, [db, filter, listId, practice]);

  useEffect(() => {
    void startSession();
  }, [startSession]);

  const currentCard = queue[currentIndex];

  const handleFlip = useCallback(() => setIsFlipped((prev) => !prev), []);

  const handleRating = useCallback(
    async (value: ReviewRating) => {
      // One rating per card, however fast the keys or clicks arrive.
      if (!db || !currentCard || ratedEntry.current === currentCard.entry.id) return;
      ratedEntry.current = currentCard.entry.id;
      setSaveError(null);

      // Move on straight away; the write happens in the background.
      setIsFlipped(false);
      setCurrentIndex((index) => index + 1);
      setReviewedCount((count) => count + 1);

      try {
        await recordReviewRating(db, currentCard.entry.id, value);
      } catch (cause) {
        setSaveError(
          `Your rating for ${currentCard.entry.writtenForm} was not saved. ${
            cause instanceof Error ? cause.message : ""
          }`.trim(),
        );
      }
    },
    [db, currentCard],
  );

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      // Leave browser and OS shortcuts alone: Ctrl+1 switches tabs, not ratings.
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      if (!currentCard || ownsKey(event.target, event.key)) return;

      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        handleFlip();
        return;
      }

      if (event.key === "p" || event.key === "P") {
        event.preventDefault();
        speak(currentCard.entry.writtenForm, currentCard.entry.language);
        return;
      }

      if (!isFlipped) return;
      const option = RATINGS.find((item) => item.key === event.key);
      if (option) {
        event.preventDefault();
        void handleRating(option.rating);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentCard, handleFlip, handleRating, isFlipped]);

  const language = filterToLanguage(filter);
  const activeStats =
    stats &&
    (language !== "all"
      ? stats[language]
      : {
          total: stats.zh.total + stats.ja.total + stats.ko.total,
          due: stats.zh.due + stats.ja.due + stats.ko.due,
          learning: stats.zh.learning + stats.ja.learning + stats.ko.learning,
          mastered: stats.zh.mastered + stats.ja.mastered + stats.ko.mastered,
        });

  return (
    <>
      <div className="flex flex-col gap-[var(--space-2)] md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="page-title">Review</h1>
          <p className="card-sub">Each language keeps its own schedule. Chinese comes first when cards tie.</p>
        </div>
        <div className="flex flex-wrap items-center gap-[var(--space-2)]">
          {lists.length > 0 && (
            <>
              <label className="sr-only" htmlFor="review-list">
                Study
              </label>
              <select
                id="review-list"
                value={listId}
                onChange={(event) => {
                  setListId(event.target.value);
                  setPractice(false);
                }}
                className="h-9 rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-4)] text-[length:var(--text-label)]"
              >
                <option value="">All words</option>
                {lists.map(({ list, size }) => (
                  <option key={list.id} value={list.id}>
                    {list.name} ({size})
                  </option>
                ))}
              </select>
            </>
          )}
          <SegmentedPills
            options={LANGUAGE_FILTERS}
            value={filter}
            label="Filter flashcards by language"
            onChange={(value) => {
              setFilter(value);
              setPractice(false);
            }}
          />
        </div>
      </div>

      {(error || saveError) && (
        <p role="alert" className="rounded-[var(--radius-inner)] bg-[var(--color-icon-tile-warm)] p-[var(--space-3)] text-[length:var(--text-label)]">
          {error ?? saveError}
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
              <dt className="card-sub">Due now</dt>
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
          <p className="card-sub py-[var(--space-6)] text-center">Loading your cards</p>
        </Card>
      ) : queue.length === 0 ? (
        <Card title={activeStats && activeStats.total > 0 ? "Nothing due right now" : "No cards yet"}>
          <div className="flex flex-col items-center justify-center gap-[var(--space-4)] py-[var(--space-8)] text-center">
            <Icon name="check" size={24} className="text-[var(--color-ink)]" />
            <p className="card-sub max-w-[420px]">
              {practiceCount > 0
                ? "Every card here is scheduled for later. Come back when some are due, or practise now: ratings still count and move each card's next date."
                : listId
                  ? "This list has no cards in this language yet."
                  : activeStats && activeStats.total > 0
                    ? "Every card in this language is scheduled for later. Come back when some are due."
                    : "Capture and enrich words to turn them into cards."}
            </p>
            {practiceCount > 0 && (
              <button type="button" onClick={() => setPractice(true)} className="pill pill-action h-9">
                Practise {practiceCount} {practiceCount === 1 ? "card" : "cards"} anyway
                <Icon name="review" size={16} />
              </button>
            )}
            {!listId && !(activeStats && activeStats.total > 0) && (
              <Link href="/inbox" className="pill pill-action h-9">
                Go to the inbox
                <Icon name="arrow-right" size={16} />
              </Link>
            )}
          </div>
        </Card>
      ) : !currentCard ? (
        <Card title="Session complete">
          <div className="flex flex-col items-center justify-center gap-[var(--space-4)] py-[var(--space-8)] text-center">
            <Icon name="check" size={24} className="text-[var(--color-ink)]" />
            <p className="card-sub max-w-[420px]">
              You reviewed {reviewedCount} {reviewedCount === 1 ? "card" : "cards"}. Each one is
              scheduled again on its own language&apos;s timeline.
            </p>
            <div className="flex gap-[var(--space-3)]">
              {activeStats && activeStats.due > 0 && (
                <button type="button" onClick={() => void startSession()} className="pill pill-action h-9">
                  Review {activeStats.due} more
                  <Icon name="review" size={16} />
                </button>
              )}
              <Link href="/vocabulary" className="pill h-9">
                Browse vocabulary
              </Link>
            </div>
          </div>
        </Card>
      ) : (
        <div className="flex flex-col gap-[var(--space-4)]">
          <div className="flex items-center justify-between gap-[var(--space-3)] px-[var(--space-2)]">
            <span className="card-sub" aria-live="polite">
              Card {currentIndex + 1} of {queue.length}
            </span>
            <div
              className="progress-track h-[6px] flex-1"
              style={{ "--fill": "var(--color-accent-lavender-strong)" } as React.CSSProperties}
              aria-hidden="true"
            >
              <div className="progress-fill" style={{ width: `${(currentIndex / queue.length) * 100}%` }} />
            </div>
            <span className="chip">Mastery {currentCard.reviewState.mastery}%</span>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={currentCard.entry.id}
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.98 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            >
              <ActiveFlashcard
                card={currentCard}
                isFlipped={isFlipped}
                onFlip={handleFlip}
                onRate={(value) => void handleRating(value)}
              />
            </motion.div>
          </AnimatePresence>
        </div>
      )}
    </>
  );
}
