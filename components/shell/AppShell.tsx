"use client";

import { MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { LexiMark } from "../brand/LexiMark";
import { Icon } from "../ui/Icon";
import { IconButton } from "../ui/IconButton";
import { IconRail } from "./IconRail";
import { ThemeToggle } from "./ThemeToggle";
import { PillNav } from "./PillNav";
import { useLiveQuery } from "../useLiveQuery";
import { newCardsLeftToday, reviewOverviewStats } from "@/application/review";
import { newCardsAllowed } from "@/domain/review";
import { useReviewPreferences } from "../useReviewPreferences";
import { useProfile } from "../useProfile";
import { ProfileDialog } from "../profile/ProfileDialog";
import { AccountButton } from "../account/AccountButton";
import { requestFocus, type FocusTarget } from "@/lib/focus-request";
import { initialsOf } from "@/lib/profile";

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();

  const goAndFocus = useCallback(
    (href: string, target: FocusTarget) => {
      requestFocus(target);
      if (pathname !== href) router.push(href);
    },
    [pathname, router],
  );

  const { data: stats } = useLiveQuery((db) => reviewOverviewStats(db), []);
  const { newPerDay } = useReviewPreferences();
  const { data: newLeft = 0 } = useLiveQuery((db) => newCardsLeftToday(db, newPerDay), [newPerDay]);
  // What a session today would hold: reviews owed, plus only the new cards today's limit lets in.
  const fresh = stats ? stats.zh.new + stats.ja.new + stats.ko.new : 0;
  // In catch-up mode no new cards come in, so they are not counted either (TSD D-041).
  const owed = stats ? stats.zh.due + stats.ja.due + stats.ko.due : 0;
  const due = owed + newCardsAllowed(owed, Math.min(fresh, newLeft));

  const profile = useProfile();
  const [editingProfile, setEditingProfile] = useState(false);
  const initials = profile?.name ? initialsOf(profile.name) : "";
  const profileLabel = profile?.name
    ? `Profile: ${profile.name}${profile.role ? `, ${profile.role}` : ""}`
    : "Profile";
  const avatarLabel = `${profileLabel}. Edit profile`;

  return (
    // "user" honours prefers-reduced-motion for every motion component, which
    // the CSS media query alone cannot do because motion animates inline styles.
    <MotionConfig reducedMotion="user">
      {/*
        From md up the window is pinned to the viewport and never moves; only
        <main> (and panels inside it) scroll. Phones keep normal page scrolling.
      */}
      <div className="flex min-h-dvh justify-center p-[var(--space-4)] md:h-dvh md:overflow-hidden md:p-[var(--space-6)] lg:p-[var(--space-8)]">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="app-window surface-glass flex min-h-[calc(100dvh-var(--space-8)*2)] flex-col p-[var(--shell-padding)] md:h-full md:min-h-0"
        >
          {/*
            From md up the header is three columns with equal outer tracks, so the
            nav sits at the true centre of the window whatever the two sides hold.
          */}
          <header className="flex flex-wrap items-center gap-[var(--space-3)] pb-[var(--space-5)] md:grid md:grid-cols-[1fr_auto_1fr]">
            <Link
              href="/"
              aria-label="LEXI dashboard"
              className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-inner)] md:justify-self-start"
            >
              <LexiMark size={36} />
            </Link>

            {/*
              Only phones, with all eight tabs, need to scroll. From md up the four
              tabs fit, and the hover grow on the last tab would otherwise overflow
              by a pixel and show a scrollbar on Windows.
            */}
            <div className="ml-auto flex items-center gap-[var(--space-2)] order-3 w-full overflow-x-auto md:order-none md:ml-0 md:w-auto md:justify-center md:overflow-visible">
              <PillNav reviewDue={due} />
            </div>

            <div className="ml-auto flex items-center gap-[var(--space-2)] md:ml-0 md:justify-self-end">
              {/* The rail holds the theme switch from md up; phones have no rail. */}
              <div className="md:hidden">
                <ThemeToggle orientation="horizontal" />
              </div>
              <IconButton
                icon="search"
                label="Search vocabulary"
                onClick={() => goAndFocus("/vocabulary", "search")}
              />
              <AccountButton />
              <button
                type="button"
                title={avatarLabel}
                aria-label={avatarLabel}
                aria-haspopup="dialog"
                onClick={() => setEditingProfile(true)}
                className="flex h-9 w-9 cursor-pointer select-none items-center justify-center rounded-[var(--radius-pill)] bg-[var(--color-accent-lavender)] text-[length:var(--text-label)] font-[number:var(--weight-medium)] text-[var(--color-ink)]"
              >
                {initials || <Icon name="user" size={20} />}
              </button>
            </div>
          </header>

          <div className="flex flex-1 gap-[var(--gutter)] md:min-h-0">
            <div className="hidden md:flex md:min-h-0">
              <IconRail onCapture={() => goAndFocus("/inbox", "capture")} />
            </div>
            <main className="scroll-area flex min-w-0 flex-1 flex-col gap-[var(--gutter)] md:min-h-0">{children}</main>
          </div>
        </motion.div>
      </div>

      {/*
        The rail is hidden on small screens, so New capture needs another way in.
        It sits outside the animated window: a transformed ancestor would pin a
        fixed element to the window instead of the viewport.
      */}
      <button
        type="button"
        aria-label="New capture"
        onClick={() => goAndFocus("/inbox", "capture")}
        className={`fixed bottom-[var(--space-5)] right-[var(--space-5)] z-20 h-12 w-12 items-center justify-center rounded-[var(--radius-pill)] bg-[var(--color-action)] text-[var(--color-on-action)] shadow-[var(--shadow-float)] md:hidden ${
          // Hidden in Review, where it sat over the rating buttons.
          pathname === "/review" ? "hidden" : "flex"
        }`}
      >
        <Icon name="plus" size={24} />
      </button>

      {/* null means first visit; undefined means localStorage has not been read yet. */}
      {profile === null && <ProfileDialog />}
      {editingProfile && profile && (
        <ProfileDialog mode="edit" initial={profile} onDone={() => setEditingProfile(false)} />
      )}
    </MotionConfig>
  );
}
