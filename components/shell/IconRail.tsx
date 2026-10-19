"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId } from "react";
import { Icon, type IconName } from "../ui/Icon";
import { ThemeToggle } from "./ThemeToggle";

// `planned` screens are not built yet (LEXI-020, LEXI-006/007). They stay in the
// rail as placeholders but are not prefetched, which only produced 404s.
const RAIL_ITEMS: readonly { href: string; label: string; icon: IconName; planned?: boolean }[] = [
  { href: "/inbox", label: "Inbox", icon: "inbox" },
  { href: "/enrich", label: "Enrich", icon: "enrich" },
  { href: "/vocabulary", label: "Vocabulary", icon: "vocabulary" },
  { href: "/relationships", label: "Relationships", icon: "relationships" },
  { href: "/review", label: "Review", icon: "review" },
  { href: "/lists", label: "Lists", icon: "lists", planned: true },
  { href: "/transfer", label: "Import and export", icon: "transfer", planned: true },
  { href: "/guide", label: "How LEXI works", icon: "help" },
];

type IconRailProps = {
  onCapture: () => void;
};

export function IconRail({ onCapture }: IconRailProps) {
  const pathname = usePathname();
  const groupId = useId();

  return (
    <div className="rail surface-glass flex w-[var(--rail-width)] shrink-0 flex-col items-center gap-[var(--space-2)] overflow-y-auto py-[var(--space-3)] [scrollbar-width:none]">
      {RAIL_ITEMS.map((item) => {
        const isActive = pathname === item.href;
        return (
          <motion.div
            key={item.href}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
            className="relative"
          >
            {isActive && (
              <motion.span
                layoutId={`${groupId}-rail`}
                className="absolute inset-0 z-0 rounded-[var(--radius-inner)] bg-[var(--color-action)]"
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              />
            )}
            <Link
              href={item.href}
              prefetch={item.planned ? false : undefined}
              aria-label={item.label}
              title={item.label}
              aria-current={isActive ? "page" : undefined}
              className={`relative z-10 flex h-9 w-9 items-center justify-center rounded-[var(--radius-inner)] transition-colors duration-150 ${
                isActive ? "text-[var(--color-on-action)]" : "text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
              }`}
            >
              <Icon name={item.icon} size={20} />
            </Link>
          </motion.div>
        );
      })}

      <div className="mt-auto flex flex-col items-center gap-[var(--space-3)] pt-[var(--space-3)]">
        <ThemeToggle />
        <motion.button
          type="button"
          aria-label="New capture"
          onClick={onCapture}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
          className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-pill)] bg-[var(--color-action)] text-[var(--color-on-action)]"
        >
          <Icon name="plus" size={20} />
        </motion.button>
      </div>
    </div>
  );
}
