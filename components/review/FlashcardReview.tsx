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
import { Pinyin } from "../Pinyin";
import {
  listReviewQueue,
  rateEntry,
  reviewOverviewStats,
  undoRating,
  type RatingReceipt,
  type ReviewQueueItem,
} from "@/application/review";
import { listConceptIds, listLists } from "@/application/lists";
import { collectTags, conceptIdsWithTag, listTrickyWords } from "@/application/vocabulary";

/** The study picker's value for words you keep forgetting. List ids start with "lst_", so it cannot clash. */
const TRICKY = "tricky";
// Study choices for a tag carry this prefix; list ids never do.
const TAG_PREFIX = "tag:";
import { CATCH_UP_DUE, isCatchingUp, type ReviewRating } from "@/domain/review";
import { LANGUAGE_LABELS, LANGUAGE_TAG, type LanguageCode } from "@/domain/language";
import { speak } from "@/lib/speech";
import { clozeFor, type Cloze } from "@/domain/cloze";
import type { Example } from "@/domain/entities";
import { saveReviewPreferences, NEW_PER_DAY_MAX, type CardDirection } from "@/lib/review-preferences";
import { useReviewPreferences } from "../useReviewPreferences";

const LANGUAGE_FILTERS = ["All", "Chinese", "Japanese", "Korean"] as const;
type LanguageFilter = (typeof LANGUAGE_FILTERS)[number];

/** How many new cards one "Learn more" press adds on top of today's limit. */
const EXTRA_NEW_STEP = 10;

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
  direction: CardDirection;
  isFlipped: boolean;
  onFlip: () => void;
  onRate: (rating: ReviewRating) => void;
};

/** The direction a card is actually asked in. Context needs an example that contains the word. */
export function effectiveDirection(card: ReviewQueueItem, direction: CardDirection): {
  direction: CardDirection;
  cloze?: { cloze: Cloze; example: Example };
} {
  if (direction !== "context") return { direction };
  for (const example of card.examples) {
    const cloze = clozeFor(example.text, card.entry.writtenForm, card.entry.language);
    if (cloze) return { direction, cloze: { cloze, example } };
  }
  return { direction: "recall" };
}

function SiblingForms({ card }: { card: ReviewQueueItem }) {
  if (card.siblings.length === 0) return null;
  return (
    <span className="flex flex-wrap justify-center gap-[var(--space-2)]">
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
            <span className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">{sibling.reading}</span>
          )}
        </span>
      ))}
    </span>
  );
}

/** Related words, so a card is learnt next to its synonyms, contrasts and collocations. */
function CardLinks({ links }: { links: ReviewQueueItem["links"] }) {
  if (links.length === 0) return null;
  return (
    <span className="mt-[var(--space-2)] flex flex-wrap justify-center gap-[var(--space-2)]" aria-label="Linked words">
      {links.map((link) => (
        <span
          key={`${link.type}-${link.form}`}
          className="flex items-baseline gap-[var(--space-2)] rounded-[var(--radius-pill)] bg-[var(--color-accent-lavender-soft)] px-[var(--space-3)] py-[var(--space-1)]"
        >
          <span className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">{link.typeLabel}</span>
          <span lang={LANGUAGE_TAG[link.formLanguage]} className="cjk text-[length:var(--text-label)]">
            {link.form}
          </span>
          <Pinyin
            text={link.form}
            stored={link.reading}
            language={link.formLanguage}
            kind="word"
            className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]"
          />
          {link.label !== link.form && (
            <span className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">{link.label}</span>
          )}
        </span>
      ))}
    </span>
  );
}

function ExampleBox({ example, language }: { example: Example; language: LanguageCode }) {
  return (
    <span className="mt-[var(--space-3)] flex flex-col gap-[var(--space-1)] rounded-[var(--radius-inner)] bg-[var(--color-surface)] p-[var(--space-3)] text-left">
      <span lang={LANGUAGE_TAG[language]} className="cjk text-[length:var(--text-label)] text-[var(--color-ink)]">
        {example.text}
      </span>
      <Pinyin
        text={example.text}
        stored={example.reading}
        language={language}
        kind="sentence"
        className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]"
      />
      {example.translation && (
        <span className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">{example.translation}</span>
      )}
    </span>
  );
}

const BIG_WORD = "select-none text-5xl font-[number:var(--weight-medium)] text-[var(--color-ink)] md:text-6xl";

function ActiveFlashcard({ card, direction: preferred, isFlipped, onFlip, onRate }: ActiveCardProps) {
  const firstExample = card.examples[0];
  const lang = LANGUAGE_TAG[card.entry.language];
  const { direction, cloze } = effectiveDirection(card, preferred);
  const languageLabel = LANGUAGE_LABELS[card.entry.language].label;
  // Before the answer shows, hearing the word would give it away unless the word is the question.
  const canListen = isFlipped || direction === "recognise";

  const word = (
    <span lang={lang} className={`cjk-${card.entry.language} ${BIG_WORD}`}>
      {card.entry.writtenForm}
    </span>
  );

  let front: React.ReactNode;
  let hint: string;
  let answer: React.ReactNode;

  if (direction === "recall") {
    front = (
      <>
        <span className="max-w-[520px] text-[length:var(--text-stat)] leading-tight font-[number:var(--weight-medium)] text-[var(--color-ink)]">
          {card.entry.meaning || card.concept.label}
        </span>
        <SiblingForms card={card} />
      </>
    );
    hint = `Say it in ${languageLabel}, then tap to check`;
    answer = (
      <>
        {word}
        {card.entry.reading && (
          <span className="text-[length:var(--text-card-title)] font-[number:var(--weight-medium)] text-[var(--color-ink-muted)]">
            {card.entry.reading}
          </span>
        )}
        {firstExample && <ExampleBox example={firstExample} language={card.entry.language} />}
      </>
    );
  } else if (direction === "context" && cloze) {
    front = (
      <>
        <span lang={lang} className="cjk max-w-[560px] text-[length:var(--text-card-title)] leading-relaxed text-[var(--color-ink)]">
          {cloze.cloze.before}
          <span
            aria-label="blank"
            className="mx-1 inline-block min-w-[3em] border-b-2 border-[var(--color-accent-lavender-strong)] align-baseline"
          >
            {isFlipped ? (
              <span className="font-[number:var(--weight-medium)] text-[var(--color-action)]">{cloze.cloze.hidden}</span>
            ) : (
              "\u00a0"
            )}
          </span>
          {cloze.cloze.after}
        </span>
        {/* After the flip only: the sentence's pinyin would read out the missing word. */}
        {isFlipped && (
          <Pinyin
            text={cloze.example.text}
            stored={cloze.example.reading}
            language={card.entry.language}
            kind="sentence"
            className="max-w-[560px] text-[length:var(--text-label)] text-[var(--color-ink-muted)]"
          />
        )}
        {cloze.example.translation && <span className="card-sub">{cloze.example.translation}</span>}
      </>
    );
    hint = "Which word fills the gap? Tap to check";
    answer = (
      <>
        {word}
        <span className="flex flex-col items-center gap-[var(--space-1)]">
          {card.entry.reading && (
            <span className="text-[length:var(--text-card-title)] text-[var(--color-ink-muted)]">{card.entry.reading}</span>
          )}
          <span className="text-[length:var(--text-body)]">{card.entry.meaning}</span>
        </span>
      </>
    );
  } else {
    front = word;
    hint = "Tap to reveal the reading and meaning";
    answer = (
      <>
        {card.entry.reading && (
          <span className="text-[length:var(--text-card-title)] font-[number:var(--weight-medium)] text-[var(--color-ink-muted)]">
            {card.entry.reading}
          </span>
        )}
        <span className="max-w-[480px] text-[length:var(--text-card-title)] text-[var(--color-ink)]">
          {card.entry.meaning}
        </span>
        <span className="mt-[var(--space-2)]">
          <SiblingForms card={card} />
        </span>
        {firstExample && <ExampleBox example={firstExample} language={card.entry.language} />}
      </>
    );
  }

  return (
    <Card className="min-h-[340px] justify-between">
      <div className="flex items-start justify-between gap-[var(--space-3)]">
        <div className="flex flex-wrap items-center gap-[var(--space-2)]">
          <Chip>{languageLabel}</Chip>
          {card.concept.tags.map((tag) => (
            <span key={tag} className="chip">
              {tag}
            </span>
          ))}
        </div>
        <span className="flex items-center gap-[var(--space-2)]">
          <span className="hidden text-[length:var(--text-caption)] text-[var(--color-ink-muted)] md:inline">
            Space to flip · 1–4 to rate{canListen ? " · P to listen" : ""}
          </span>
          {canListen && <SpeakButton text={card.entry.writtenForm} language={card.entry.language} />}
        </span>
      </div>

      {/* A button, so the card face itself is reachable and operable by keyboard. */}
      <button
        type="button"
        onClick={onFlip}
        aria-label={isFlipped ? "Hide the answer" : "Show the answer"}
        className="my-[var(--space-4)] flex w-full flex-col items-center justify-center gap-[var(--space-3)] rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-8)] text-center transition-transform active:scale-[0.99]"
      >
        {front}

        {!isFlipped ? (
          <span className="card-sub mt-[var(--space-3)] text-[length:var(--text-label)]">{hint}</span>
        ) : (
          <motion.span
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="mt-[var(--space-2)] flex flex-col items-center gap-[var(--space-2)]"
          >
            {answer}
            <CardLinks links={card.links} />
          </motion.span>
        )}
      </button>

      {/*
        On phones this area stays pinned to the bottom of the screen while the card
        is on it, so a session is tap, tap, tap without scrolling. Sticky rather
        than fixed: the animated card would pin a fixed bar to itself.
      */}
      <div className="max-md:sticky max-md:bottom-[max(env(safe-area-inset-bottom),var(--space-3))] max-md:z-10 max-md:-mx-[var(--space-2)] max-md:rounded-[var(--radius-inner)] max-md:bg-[var(--color-surface)] max-md:p-[var(--space-2)] max-md:shadow-[var(--shadow-float)]">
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
      </div>
    </Card>
  );
}

const DIRECTION_OPTIONS: readonly { value: CardDirection; label: string; description: string }[] = [
  { value: "recognise", label: "Recognise", description: "See the word, recall its reading and meaning." },
  { value: "recall", label: "Recall", description: "See the meaning and your other languages, produce the word." },
  { value: "context", label: "Context", description: "Fill the gap in an example sentence. Cards without one ask for recall." },
];

function SessionSettings() {
  const preferences = useReviewPreferences();
  const [open, setOpen] = useState(false);

  return (
    <div className={`flex flex-col gap-[var(--space-3)] ${open ? "w-full" : ""}`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="pill pill-muted h-9 self-start text-[length:var(--text-label)]"
      >
        <Icon name={open ? "chevron-up" : "chevron-down"} size={16} />
        Session settings
      </button>
      {open && (
        <Card>
          <fieldset className="flex flex-col gap-[var(--space-2)]">
            <legend className="text-[length:var(--text-label)] font-[number:var(--weight-medium)]">Ask cards as</legend>
            {DIRECTION_OPTIONS.map((option) => (
              <label key={option.value} className="flex items-start gap-[var(--space-2)] text-[length:var(--text-label)]">
                <input
                  type="radio"
                  name="card-direction"
                  value={option.value}
                  checked={preferences.direction === option.value}
                  onChange={() => saveReviewPreferences({ direction: option.value })}
                  className="mt-1 accent-[var(--color-action)]"
                />
                <span>
                  <span className="font-[number:var(--weight-medium)]">{option.label}.</span> {option.description}
                </span>
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap items-center gap-[var(--space-3)]">
            <label htmlFor="new-per-day" className="text-[length:var(--text-label)] font-[number:var(--weight-medium)]">
              New cards a day
            </label>
            <input
              id="new-per-day"
              type="number"
              min={0}
              max={NEW_PER_DAY_MAX}
              value={preferences.newPerDay}
              onChange={(event) => {
                const value = Number(event.target.value);
                if (event.target.value !== "" && Number.isFinite(value)) saveReviewPreferences({ newPerDay: value });
              }}
              className="w-24 rounded-[var(--radius-pill)] bg-[var(--color-surface-inset)] px-[var(--space-3)] py-[var(--space-1)] text-[length:var(--text-label)]"
            />
            <span className="card-sub">Reviews you owe are never capped.</span>
          </div>
          <label className="flex items-center gap-[var(--space-2)] text-[length:var(--text-label)]">
            <input
              type="checkbox"
              checked={preferences.speakOnReveal}
              onChange={(event) => saveReviewPreferences({ speakOnReveal: event.target.checked })}
              className="h-4 w-4 accent-[var(--color-action)]"
            />
            Say the word aloud when the answer shows
          </label>
        </Card>
      )}
    </div>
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
  // "" studies every word, TRICKY the tricky ones, "tag:…" one tag; otherwise the id of one list.
  const [listId, setListId] = useState("");
  // Practice takes cards that are not due yet, for when the schedule is clear.
  const [practice, setPractice] = useState(false);
  // How many cards a practice session would hold, shown when nothing is due.
  const [practiceCount, setPracticeCount] = useState(0);
  // The entry being rated. Guarding per card lets the next card be rated while
  // the previous write is still committing.
  const ratedEntry = useRef<string | null>(null);
  // The latest rating in this session, so a mis-tap can be taken back.
  const lastRating = useRef<{ index: number; receipt: Promise<RatingReceipt | null> } | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const loadTicket = useRef(0);
  // Catch-up mode (TSD D-041): new cards this session left out because many reviews are due.
  const [pausedNew, setPausedNew] = useState(0);
  const [dueInSession, setDueInSession] = useState(0);
  const [addNewAnyway, setAddNewAnyway] = useState(false);
  // New cards added on top of the daily limit for this visit, for days with spare time.
  const [extraNew, setExtraNew] = useState(0);
  // Phones show only the card during a session; the options fold behind one button.
  const [showOptions, setShowOptions] = useState(false);

  const preferences = useReviewPreferences();
  const { data: stats } = useLiveQuery((database) => reviewOverviewStats(database), []);
  const { data: lists = [] } = useLiveQuery((database) => listLists(database), []);
  const { data: tags = [] } = useLiveQuery((database) => collectTags(database), []);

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
    let paused = 0;
    let dueCount = 0;
    try {
      const scope = {
        language: filterToLanguage(filter),
        ...(listId === TRICKY
          ? { conceptIds: (await listTrickyWords(db)).map((row) => row.concept.id) }
          : listId.startsWith(TAG_PREFIX)
            ? { conceptIds: await conceptIdsWithTag(db, listId.slice(TAG_PREFIX.length)) }
          : listId
            ? { conceptIds: await listConceptIds(db, listId) }
            : {}),
      };
      nextQueue = await listReviewQueue(db, {
        ...scope,
        includeNotDue: practice,
        ...(practice ? {} : { newPerDay: preferences.newPerDay + extraNew }),
      });
      if (!practice) {
        dueCount = nextQueue.filter((item) => item.reviewState.lastReviewedAt !== null).length;
        if (isCatchingUp(dueCount) && !addNewAnyway) {
          const owed = nextQueue.filter((item) => item.reviewState.lastReviewedAt !== null);
          paused = nextQueue.length - owed.length;
          nextQueue = owed;
        }
      }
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
    lastRating.current = null;
    setCanUndo(false);
    setPracticeCount(waiting);
    setPausedNew(paused);
    setDueInSession(dueCount);
    setQueue(nextQueue);
    setCurrentIndex(0);
    setIsFlipped(false);
    setReviewedCount(0);
    setLoading(false);
  }, [db, filter, listId, practice, preferences.newPerDay, extraNew, addNewAnyway]);

  useEffect(() => {
    void startSession();
  }, [startSession]);

  const currentCard = queue[currentIndex];

  const handleFlip = useCallback(() => setIsFlipped((prev) => !prev), []);

  // Say the word once each time an answer is revealed, when that is switched on.
  useEffect(() => {
    if (isFlipped && currentCard && preferences.speakOnReveal) {
      speak(currentCard.entry.writtenForm, currentCard.entry.language);
    }
  }, [isFlipped, currentCard, preferences.speakOnReveal]);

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

      const receipt = rateEntry(db, currentCard.entry.id, value).catch((cause: unknown) => {
        setSaveError(
          `Your rating for ${currentCard.entry.writtenForm} was not saved. ${
            cause instanceof Error ? cause.message : ""
          }`.trim(),
        );
        return null;
      });
      lastRating.current = { index: currentIndex, receipt };
      setCanUndo(true);
      await receipt;
    },
    [db, currentCard, currentIndex],
  );

  const handleUndo = useCallback(async () => {
    const last = lastRating.current;
    if (!db || !last) return;
    lastRating.current = null;
    setCanUndo(false);
    const receipt = await last.receipt;
    if (receipt && !(await undoRating(db, receipt))) {
      setSaveError("That rating could not be undone because the card was reviewed again since.");
      return;
    }
    ratedEntry.current = null;
    setIsFlipped(false);
    setCurrentIndex(last.index);
    setReviewedCount((count) => Math.max(0, count - 1));
  }, [db]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      // Leave browser and OS shortcuts alone: Ctrl+1 switches tabs, not ratings.
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      if ((event.key === "u" || event.key === "U") && lastRating.current && !ownsKey(event.target, event.key)) {
        event.preventDefault();
        void handleUndo();
        return;
      }
      if (!currentCard || ownsKey(event.target, event.key)) return;

      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        handleFlip();
        return;
      }

      if ((event.key === "p" || event.key === "P") && (isFlipped || preferences.direction === "recognise")) {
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
  }, [currentCard, handleFlip, handleRating, handleUndo, isFlipped, preferences.direction]);

  const learnMore = () => {
    setPractice(false);
    setAddNewAnyway(true);
    setExtraNew((extra) => extra + EXTRA_NEW_STEP);
  };

  const language = filterToLanguage(filter);
  const activeStats =
    stats &&
    (language !== "all"
      ? stats[language]
      : {
          total: stats.zh.total + stats.ja.total + stats.ko.total,
          due: stats.zh.due + stats.ja.due + stats.ko.due,
          new: stats.zh.new + stats.ja.new + stats.ko.new,
          learning: stats.zh.learning + stats.ja.learning + stats.ko.learning,
          mastered: stats.zh.mastered + stats.ja.mastered + stats.ko.mastered,
        });

  // During a session, phones show only the card; everything else folds behind Options.
  const focused = Boolean(currentCard) && !loading && !showOptions;
  const foldOnPhone = focused ? "max-md:hidden" : "";

  return (
    <>
      <div className={`flex flex-col gap-[var(--space-2)] md:flex-row md:items-center md:justify-between ${foldOnPhone}`}>
        <div>
          <h1 className="page-title">Review</h1>
          <p className="card-sub">Each language keeps its own schedule. Chinese comes first when cards tie.</p>
        </div>
        <div className="flex flex-wrap items-center gap-[var(--space-2)]">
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
            <option value={TRICKY}>Tricky words</option>
            {lists.length > 0 && (
              <optgroup label="Lists">
                {lists.map(({ list, size }) => (
                  <option key={list.id} value={list.id}>
                    {list.name} ({size})
                  </option>
                ))}
              </optgroup>
            )}
            {tags.length > 0 && (
              <optgroup label="Tags">
                {tags.map((tag) => (
                  <option key={tag} value={`${TAG_PREFIX}${tag}`}>
                    #{tag}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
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
        <Card title="Study progress" subtitle="Spaced repetition status" className={foldOnPhone}>
          <dl className="grid grid-cols-2 gap-[var(--space-4)] md:grid-cols-5">
            <div>
              <dt className="card-sub">Total cards</dt>
              <dd className="stat-value">{activeStats.total}</dd>
            </div>
            <div>
              <dt className="card-sub">Due now</dt>
              <dd className="stat-value">{activeStats.due}</dd>
            </div>
            <div>
              <dt className="card-sub" title={`Never reviewed. ${preferences.newPerDay} a day come in, most common first.`}>
                New
              </dt>
              <dd className="stat-value">{activeStats.new}</dd>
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

      {pausedNew > 0 && (
        <p
          role="status"
          className="flex flex-wrap items-center gap-[var(--space-2)] rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-3)] text-[length:var(--text-label)]"
        >
          <span>
            Catching up: {dueInSession} reviews are due, so {pausedNew} new {pausedNew === 1 ? "card is" : "cards are"} paused
            until fewer than {CATCH_UP_DUE} are due.
          </span>
          <button type="button" onClick={() => setAddNewAnyway(true)} className="underline">
            Add new cards anyway
          </button>
        </p>
      )}

      <div className={`flex flex-wrap items-start gap-[var(--space-2)] ${foldOnPhone}`}>
        <SessionSettings />
        {/* During a session Undo sits by the card counter instead, so there is only ever one. */}
        {canUndo && !currentCard && (
          <button
            type="button"
            onClick={() => void handleUndo()}
            aria-keyshortcuts="U"
            className="pill pill-muted h-9 text-[length:var(--text-label)]"
          >
            <Icon name="restore" size={16} />
            Undo last rating
            <span className="opacity-60">U</span>
          </button>
        )}
      </div>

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
                : listId === TRICKY
                  ? "No tricky words here. A card becomes tricky after you forget it three times."
                  : listId.startsWith(TAG_PREFIX)
                    ? "No words with this tag have cards in this language yet."
                  : listId
                  ? "This list has no cards in this language yet."
                  : activeStats && activeStats.total > 0
                    ? "Every card in this language is scheduled for later. Come back when some are due."
                    : "Capture and enrich words to turn them into cards."}
            </p>
            {activeStats && activeStats.new > 0 && !practice && (
              <button type="button" onClick={learnMore} className="pill pill-action h-9">
                Learn {Math.min(EXTRA_NEW_STEP, activeStats.new)} new words
                <Icon name="plus" size={16} />
              </button>
            )}
            {practiceCount > 0 && (
              <button type="button" onClick={() => setPractice(true)} className="pill h-9">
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
              {activeStats && activeStats.new > 0 && (
                <button type="button" onClick={learnMore} className="pill h-9">
                  Learn {Math.min(EXTRA_NEW_STEP, activeStats.new)} new words
                  <Icon name="plus" size={16} />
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
            <span className="flex items-center gap-[var(--space-1)]">
              {canUndo && (
                <button
                  type="button"
                  onClick={() => void handleUndo()}
                  aria-keyshortcuts="U"
                  className="pill pill-muted h-8 text-[length:var(--text-caption)]"
                >
                  <Icon name="restore" size={16} />
                  <span className="max-md:sr-only">Undo last rating</span>
                  <span className="opacity-60 max-md:hidden">U</span>
                </button>
              )}
              <button
                type="button"
                aria-expanded={showOptions}
                onClick={() => setShowOptions(!showOptions)}
                className="pill pill-muted h-8 text-[length:var(--text-caption)] md:hidden"
              >
                <Icon name={showOptions ? "chevron-up" : "chevron-down"} size={16} />
                Options
              </button>
            </span>
            <div
              // On phones the counter says enough; the bar would be squeezed to a sliver.
              className="progress-track h-[6px] flex-1 max-md:hidden"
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
                direction={preferences.direction}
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
