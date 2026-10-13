"use client";

import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { Icon } from "../ui/Icon";
import { IconButton } from "../ui/IconButton";
import { IconRail } from "./IconRail";
import { PillNav } from "./PillNav";
import { LOCAL_PROFILE, initialsOf } from "@/lib/profile";

export const CAPTURE_EVENT = "lexi:capture";

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();

  const handleCapture = useCallback(() => {
    router.push("/inbox");
    window.dispatchEvent(new CustomEvent(CAPTURE_EVENT));
  }, [router]);

  return (
    <div className="flex min-h-dvh justify-center p-[var(--space-4)] md:items-center md:p-[var(--space-6)] lg:p-[var(--space-8)]">
      <motion.div
        initial={{ opacity: 0, transform: "translateY(8px)" }}
        animate={{ opacity: 1, transform: "translateY(0px)" }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="app-window surface-glass flex min-h-[calc(100dvh-var(--space-8)*2)] flex-col p-[var(--shell-padding)]"
      >
        <header className="flex flex-wrap items-center gap-[var(--space-3)] pb-[var(--space-5)]">
          <span className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-inner)] bg-[var(--color-ink)] text-[var(--color-ink-on-dark)]">
            <Icon name="logo" size={20} />
          </span>

          <div className="ml-auto flex items-center gap-[var(--space-2)] order-3 w-full md:order-none md:ml-0 md:w-auto md:flex-1 md:justify-center">
            <PillNav />
          </div>

          <div className="ml-auto flex items-center gap-[var(--space-2)]">
            <IconButton icon="search" label="Search" />
            <IconButton icon="bell" label="Due reviews" unread />
            <button
              type="button"
              aria-label={`Local profile: ${LOCAL_PROFILE.displayName}`}
              className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-pill)] bg-[var(--color-accent-lavender)] text-[length:var(--text-label)] font-[number:var(--weight-medium)] text-[var(--color-ink)]"
            >
              {initialsOf(LOCAL_PROFILE.displayName)}
            </button>
          </div>
        </header>

        <div className="flex flex-1 gap-[var(--gutter)]">
          <div className="hidden md:flex">
            <IconRail onCapture={handleCapture} />
          </div>
          <main className="flex min-w-0 flex-1 flex-col gap-[var(--gutter)]">{children}</main>
        </div>
      </motion.div>
    </div>
  );
}
