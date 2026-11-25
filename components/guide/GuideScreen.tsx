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

export function GuideScreen() {
  return (
    <>
      <div className="flex flex-col gap-[var(--space-1)]">
        <h1 className="page-title">How LEXI works</h1>
        <p className="card-sub">Four steps, about two minutes to read. Chinese first, with Japanese and Korean alongside.</p>
      </div>

      <div className="grid gap-[var(--gutter)] lg:grid-cols-3">
        <ol className="flex flex-col gap-[var(--gutter)] lg:col-span-2">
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
                Your words, reviews and name are stored only in this browser. There is no account and no server.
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
