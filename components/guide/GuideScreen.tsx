"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Card } from "../ui/Card";
import { Icon, type IconName } from "../ui/Icon";
import { ConceptGraph, type GraphNode } from "../vocabulary/ConceptGraph";

/*
 * A short, static tour of the four steps. The demos are made-up examples on
 * this page only; nothing here reads or writes the vocabulary database.
 */

type Step = {
  title: string;
  icon: IconName;
  body: ReactNode;
  demo: ReactNode;
  href: string;
  action: string;
};

// A tiny made-up vocabulary for the graph demo, so clicking a node moves to it.
const DEMO_WORDS: Record<string, string> = {
  学习: "study",
  学生: "student",
  研究: "research",
  练习: "practice",
  学校: "school",
  习惯: "habit",
  校长: "principal",
};
const DEMO_LINKS: readonly [string, string, string][] = [
  ["学习", "学生", "Word family"],
  ["学习", "研究", "Related"],
  ["学校", "校长", "Related"],
];

function demoNodes(center: string): GraphNode[] {
  const typed = DEMO_LINKS.filter(([a, b]) => a === center || b === center).map(([a, b, relation]) => {
    const other = a === center ? b : a;
    return { id: other, form: other, label: DEMO_WORDS[other]!, relation, kind: "typed" as const, selectable: true };
  });
  const shared = Object.keys(DEMO_WORDS).flatMap((other) => {
    if (other === center || typed.some((node) => node.id === other)) return [];
    const character = [...center].find((char) => other.includes(char));
    return character
      ? [{ id: other, form: other, label: DEMO_WORDS[other]!, relation: `Shares ${character}`, kind: "character" as const, selectable: true }]
      : [];
  });
  return [...typed, ...shared];
}

function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}

function CaptureDemo() {
  return (
    <div className="card-inset flex flex-col gap-[var(--space-1)]" aria-hidden="true">
      {["空调", "冰箱", "洗衣机"].map((word) => (
        <span key={word} lang="zh-Hans" className="cjk-zh text-[length:var(--text-card-title)]">
          {word}
        </span>
      ))}
      <span className="mt-[var(--space-2)] self-start rounded-[var(--radius-pill)] bg-[var(--color-action)] px-[var(--space-3)] py-[var(--space-1)] text-[length:var(--text-caption)] text-[var(--color-on-action)]">
        Add 3 items to inbox
      </span>
    </div>
  );
}

function EnrichDemo() {
  const stages = [
    { label: "Copy the prompt", where: "LEXI" },
    { label: "Paste it in any AI chat", where: "Your choice" },
    { label: "Paste the JSON back", where: "LEXI checks it" },
    { label: "Apply", where: "Saved locally" },
  ];
  return (
    <ol className="grid gap-[var(--space-2)] sm:grid-cols-2">
      {stages.map((stage, index) => (
        <li key={stage.label} className="card-inset flex items-start gap-[var(--space-3)] !p-[var(--space-3)]">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-pill)] bg-[var(--color-accent-lavender-soft)] text-[length:var(--text-caption)] font-[number:var(--weight-medium)]">
            {index + 1}
          </span>
          <span className="flex flex-col">
            <span className="text-[length:var(--text-label)] font-[number:var(--weight-medium)]">{stage.label}</span>
            <span className="card-sub">{stage.where}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function GraphDemo() {
  const [center, setCenter] = useState("学习");
  return (
    <div className="card-inset flex flex-col gap-[var(--space-2)]">
      <div className="mx-auto w-full max-w-[360px]">
        {/* The key replays the entrance animation when the centre changes. */}
        <ConceptGraph
          key={center}
          center={{ form: center, label: DEMO_WORDS[center]! }}
          nodes={demoNodes(center)}
          onSelect={setCenter}
        />
      </div>
      <p className="card-sub text-center">
        Click a word to move to it.
        {center !== "学习" && (
          <>
            {" "}
            <button type="button" className="underline underline-offset-4" onClick={() => setCenter("学习")}>
              Back to 学习
            </button>
          </>
        )}
      </p>
      <p className="card-sub flex flex-wrap justify-center gap-x-[var(--space-4)] gap-y-[var(--space-1)]">
        <span className="flex items-center gap-[var(--space-2)]">
          <span className="h-0.5 w-5 bg-[var(--color-accent-lavender-strong)]" aria-hidden="true" />
          Link from enrichment
        </span>
        <span className="flex items-center gap-[var(--space-2)]">
          <span className="w-5 border-t-2 border-dashed border-[var(--color-accent-pink-strong)]" aria-hidden="true" />
          Shares a character (automatic)
        </span>
      </p>
    </div>
  );
}

function FlashcardDemo() {
  const [flipped, setFlipped] = useState(false);
  return (
    <div className="card-inset flex flex-col items-center gap-[var(--space-3)]">
      <button
        type="button"
        onClick={() => setFlipped((value) => !value)}
        aria-label={flipped ? "学习, xuéxí, study. Show the front" : "学习. Show the answer"}
        className="flex h-[132px] w-full max-w-[280px] cursor-pointer flex-col items-center justify-center gap-[var(--space-1)] rounded-[var(--radius-card)] bg-[var(--color-surface-pill)] shadow-[var(--shadow-card)]"
      >
        <span lang="zh-Hans" className="cjk-zh text-[36px] leading-none">
          学习
        </span>
        <AnimatePresence initial={false}>
          {flipped && (
            <motion.span
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center"
            >
              <span className="text-[length:var(--text-label)] text-[var(--color-ink-muted)]">xuéxí</span>
              <span className="text-[length:var(--text-body)]">study</span>
            </motion.span>
          )}
        </AnimatePresence>
      </button>
      <p className="card-sub">{flipped ? "Then rate how well you knew it." : "Tap the card to flip it."}</p>
      <div className="flex flex-wrap justify-center gap-[var(--space-2)]" aria-hidden="true">
        {["Again", "Hard", "Good", "Easy"].map((label, index) => (
          <span key={label} className={`chip ${flipped ? "" : "opacity-50"}`}>
            <span className="text-[var(--color-ink-muted)]">{index + 1}</span> {label}
          </span>
        ))}
      </div>
    </div>
  );
}

const STEPS: readonly Step[] = [
  {
    title: "Capture words as you meet them",
    icon: "inbox",
    body: (
      <>
        Paste Chinese words into the inbox, one per line. A note on where you saw it or a tag such as{" "}
        <em>hsk3-4</em> is optional. <Kbd>Ctrl</Kbd> <Kbd>Enter</Kbd> saves (<Kbd>⌘</Kbd> <Kbd>Enter</Kbd> on a Mac).
      </>
    ),
    demo: <CaptureDemo />,
    href: "/inbox",
    action: "Open the inbox",
  },
  {
    title: "Enrich a batch into three languages",
    icon: "enrich",
    body: (
      <>
        LEXI writes a prompt for your captures. Paste it into any AI chat you already use, then paste the JSON it
        returns. LEXI checks it before saving anything, and adds the Japanese and Korean words, readings, examples
        and related words. LEXI itself never sends your words anywhere.
      </>
    ),
    demo: <EnrichDemo />,
    href: "/enrich",
    action: "Open Enrich",
  },
  {
    title: "Browse and connect your vocabulary",
    icon: "vocabulary",
    body: (
      <>
        Search with <Kbd>/</Kbd>, group words by tag, review status or a shared character, and move with{" "}
        <Kbd>↑</Kbd> <Kbd>↓</Kbd>. Click a word to see its three languages, examples and a map of related words.
        Words that share a character are linked for you, so the map grows as your vocabulary does.
      </>
    ),
    demo: <GraphDemo />,
    href: "/vocabulary",
    action: "Open Vocabulary",
  },
  {
    title: "Review a little every day",
    icon: "review",
    body: (
      <>
        Review shows the cards that are due, Chinese first. Each language keeps its own schedule, so knowing 学习 in
        Chinese does not mark 学習 in Japanese as learned. <Kbd>Space</Kbd> flips the card and <Kbd>1</Kbd>–
        <Kbd>4</Kbd> rate it.
      </>
    ),
    demo: <FlashcardDemo />,
    href: "/review",
    action: "Start reviewing",
  },
];

const SHORTCUTS: readonly { keys: string[]; action: string; where: string }[] = [
  { keys: ["Ctrl", "Enter"], action: "Save a capture", where: "Inbox" },
  { keys: ["/"], action: "Search", where: "Vocabulary" },
  { keys: ["↑", "↓"], action: "Move between words", where: "Vocabulary" },
  { keys: ["Esc"], action: "Close details, clear search", where: "Vocabulary" },
  { keys: ["Space"], action: "Flip the card", where: "Review" },
  { keys: ["1", "2", "3", "4"], action: "Again, Hard, Good, Easy", where: "Review" },
];

/** About how many reviews a day each new-card pace settles at. Rough estimates, not measurements. */
const PACE: readonly { newPerDay: number; reviews: string; minutes: string }[] = [
  { newPerDay: 10, reviews: "70–100", minutes: "10–15 min" },
  { newPerDay: 20, reviews: "150–200", minutes: "25–35 min" },
  { newPerDay: 30, reviews: "220–300", minutes: "40–50 min" },
];

const RATINGS: readonly { key: string; name: string; meaning: string }[] = [
  { key: "1", name: "Again", meaning: "You did not know it. Not a failure: it simply comes back sooner." },
  { key: "2", name: "Hard", meaning: "You got it, but slowly or with effort." },
  { key: "3", name: "Good", meaning: "You got it normally. Most of your ratings should be this." },
  { key: "4", name: "Easy", meaning: "Instant. Use it sparingly: it pushes the card far out." },
];

const TIPS: readonly { title: string; body: ReactNode }[] = [
  {
    title: "Go one HSK level at a time, Chinese first",
    body: (
      <>
        Add the level you are at from{" "}
        <Link href="/lists" className="underline">
          Lists
        </Link>{" "}
        and study only that list. Add the next level once most of its cards are no longer new, not once every word is
        mastered.
      </>
    ),
  },
  {
    title: "Add Japanese and Korean later, not at the same time",
    body: (
      <>
        Learning three new forms of an unknown word at once makes them blur together. Learn the Chinese first. After two
        or three weeks, when its cards come back days apart, use <em>Add Japanese &amp; Korean</em> on the list. Each
        language has its own schedule, so this never resets your Chinese.
      </>
    ),
  },
  {
    title: "Mix in your own words",
    body: (
      <>
        Words you met in a show, a chat or on a sign stick far better than list words. Capture them in the{" "}
        <Link href="/inbox" className="underline">
          Inbox
        </Link>{" "}
        with a note of where you saw them, and enrich them in a batch.
      </>
    ),
  },
  {
    title: "Move from recognising to producing",
    body: (
      <>
        Start with <em>Recognise</em> cards (see 学习, recall its reading and meaning). Once a level feels easy, switch to{" "}
        <em>Recall</em> (see the meaning, produce the word), which is what speaking and writing need, and to{" "}
        <em>Context</em> (fill the gap in a sentence) once examples are added. Turn on <em>Say it aloud</em> and repeat
        after it. All three are in Review → Session settings.
      </>
    ),
  },
  {
    title: "Writing characters: recall first, then check",
    body: (
      <>
        Recognising a character but forgetting how to write it is normal; even native speakers do it. If you want to
        write, keep paper next to you during <em>Recall</em> cards: write the word from memory first, then flip and check,
        and rate by whether you wrote it right. Writing it once from memory beats copying it ten times. Spend this effort
        on common words (HSK 1–3) and on words you actually need to write; for typing, pinyin input is enough.
      </>
    ),
  },
  {
    title: "Give tricky words a hook",
    body: (
      <>
        A card becomes tricky after you forget it three times. Once a week, pick <em>Tricky words</em> in Review, open each
        in Vocabulary, and give it a hook: a note, an example, a link to the word you confuse it with. Or archive the ones
        you do not need.
      </>
    ),
  },
];

const ROUTINE: readonly string[] = [
  "Review the cards that are due first: the number on the Review tab.",
  "Learn today's new cards.",
  "Capture any word you met today in the Inbox. One minute.",
  "Once a week: enrich the Inbox, look at tricky words, download a backup.",
];

function LearningGuide() {
  return (
    <section className="card flex min-w-0 flex-col gap-[var(--space-5)]" aria-labelledby="guide-learning">
      <header className="flex flex-col gap-[var(--space-1)]">
        <h2 id="guide-learning" className="card-title">
          Learn well with LEXI
        </h2>
        <p className="card-sub">
          Small daily reviews, honest ratings, and new words only when you have time for them. The schedule only works if
          you come back most days.
        </p>
      </header>

      <div className="grid gap-[var(--space-5)] md:grid-cols-2">
        <div className="flex flex-col gap-[var(--space-2)]">
          <h3 className="text-[length:var(--text-label)] font-[number:var(--weight-medium)]">
            Set your pace by the minutes you have
          </h3>
          <p className="card-sub">
            Each new card comes back for months, so daily reviews settle at roughly seven to ten times your new cards. These
            are estimates.
          </p>
          <table className="w-full text-left text-[length:var(--text-label)]">
            <thead className="card-sub">
              <tr>
                <th scope="col" className="py-[var(--space-1)] font-normal">
                  New a day
                </th>
                <th scope="col" className="py-[var(--space-1)] font-normal">
                  Reviews a day
                </th>
                <th scope="col" className="py-[var(--space-1)] font-normal">
                  About
                </th>
              </tr>
            </thead>
            <tbody>
              {PACE.map((row) => (
                <tr key={row.newPerDay} className="border-t border-[var(--color-surface-inset)]">
                  <td className="py-[var(--space-1)]">{row.newPerDay}</td>
                  <td className="py-[var(--space-1)]">{row.reviews}</td>
                  <td className="py-[var(--space-1)]">{row.minutes}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="card-sub">
            Change it in Review → Session settings. If reviews pile up, lower it. Never skip reviews to add new words: a pile
            of overdue cards is how people give up. While 100 or more reviews are due, LEXI pauses new cards for you until
            you have caught up. Your recall rate on the Dashboard tells you whether the pace suits you.
          </p>
        </div>

        <div className="flex flex-col gap-[var(--space-2)]">
          <h3 className="text-[length:var(--text-label)] font-[number:var(--weight-medium)]">Rate honestly</h3>
          <dl className="flex flex-col gap-[var(--space-2)]">
            {RATINGS.map((rating) => (
              <div key={rating.name} className="flex gap-[var(--space-3)]">
                <dt className="flex w-20 shrink-0 items-center gap-[var(--space-2)] text-[length:var(--text-label)] font-[number:var(--weight-medium)]">
                  <Kbd>{rating.key}</Kbd>
                  {rating.name}
                </dt>
                <dd className="card-sub">{rating.meaning}</dd>
              </div>
            ))}
          </dl>
          <p className="card-sub">
            Rating a half-known card <em>Good</em> feels nice for a week, then the word falls apart. Aim for about nine in
            ten cards you have seen before not needing <em>Again</em>; well below that, slow down on new cards.
          </p>
        </div>
      </div>

      <ul className="grid gap-[var(--space-4)] md:grid-cols-2">
        {TIPS.map((tip) => (
          <li key={tip.title} className="flex flex-col gap-[var(--space-1)]">
            <h3 className="text-[length:var(--text-label)] font-[number:var(--weight-medium)]">{tip.title}</h3>
            <p className="card-sub leading-relaxed">{tip.body}</p>
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-[var(--space-2)] rounded-[var(--radius-inner)] bg-[var(--color-surface-inset)] p-[var(--space-4)]">
        <h3 className="text-[length:var(--text-label)] font-[number:var(--weight-medium)]">A good day, about 25 minutes</h3>
        <ol className="flex list-decimal flex-col gap-[var(--space-1)] pl-[var(--space-5)] text-[length:var(--text-label)]">
          {ROUTINE.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p className="card-sub">
          Cards make words familiar; reading and listening make them yours. Graded readers or shows at your level, fifteen
          minutes a few times a week, multiply what the cards give you.
        </p>
      </div>
    </section>
  );
}

export function GuideScreen() {
  return (
    <>
      <div className="flex flex-col gap-[var(--space-1)]">
        <h1 className="page-title">How LEXI works</h1>
        <p className="card-sub">
          Four steps, about two minutes to read, then how to learn well with them. Chinese first, with Japanese and Korean
          alongside.
        </p>
      </div>

      <div className="grid gap-[var(--gutter)] lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-[var(--gutter)] lg:col-span-2">
          <ol className="flex flex-col gap-[var(--gutter)]">
            {STEPS.map((step, index) => (
              <motion.li
                key={step.title}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.26, delay: index * 0.05, ease: [0.22, 1, 0.36, 1] }}
              >
                <section className="card flex min-w-0 flex-col gap-[var(--space-4)]" aria-labelledby={`guide-step-${index}`}>
                  <header className="flex items-start gap-[var(--space-3)]">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-inner)] bg-[var(--color-action)] text-[var(--color-on-action)]">
                      <Icon name={step.icon} size={20} />
                    </span>
                    <div className="flex flex-col gap-[var(--space-1)]">
                      <p className="card-sub">Step {index + 1}</p>
                      <h2 id={`guide-step-${index}`} className="card-title">
                        {step.title}
                      </h2>
                    </div>
                  </header>
                  <div className="grid gap-[var(--space-4)] md:grid-cols-2 md:items-center">
                    <div className="flex flex-col gap-[var(--space-4)]">
                      <p className="text-[length:var(--text-body)] leading-relaxed">{step.body}</p>
                      <Link href={step.href} className="pill pill-action h-9 self-start">
                        {step.action}
                        <Icon name="arrow-right" size={16} />
                      </Link>
                    </div>
                    {step.demo}
                  </div>
                </section>
              </motion.li>
            ))}
          </ol>
          <LearningGuide />
        </div>

        <div className="flex flex-col gap-[var(--gutter)] lg:sticky lg:top-0 lg:self-start">
          <Card title="Keyboard shortcuts">
            <dl className="flex flex-col gap-[var(--space-3)]">
              {SHORTCUTS.map((shortcut) => (
                <div key={shortcut.action} className="flex items-center justify-between gap-[var(--space-3)]">
                  <dt className="flex flex-col">
                    <span className="text-[length:var(--text-label)]">{shortcut.action}</span>
                    <span className="card-sub">{shortcut.where}</span>
                  </dt>
                  <dd className="flex shrink-0 gap-[var(--space-1)]">
                    {shortcut.keys.map((key) => (
                      <Kbd key={key}>{key}</Kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>

          <Card title="Good to know">
            <ul className="flex flex-col gap-[var(--space-3)] text-[length:var(--text-label)]">
              <li className="flex gap-[var(--space-2)]">
                <Icon name="lock" size={16} className="mt-0.5 shrink-0" />
                Your words, reviews and name are stored in this browser. If you sign in, they also sync to your own
                account so your other devices get them; signed out, nothing leaves this browser.
              </li>
              <li className="flex gap-[var(--space-2)]">
                <Icon name="archive" size={16} className="mt-0.5 shrink-0" />
                Clearing this site&apos;s data in your browser deletes them, so download a backup now and then from{" "}
                <Link href="/transfer" className="underline">
                  Import and export
                </Link>
                .
              </li>
              <li className="flex gap-[var(--space-2)]">
                <Icon name="user" size={16} className="mt-0.5 shrink-0" />
                Change your name any time from the avatar at the top right.
              </li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
