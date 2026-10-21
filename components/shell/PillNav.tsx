"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId } from "react";

/*
 * `mobileOnly` items cover screens that are otherwise reached from the icon
 * rail, which is hidden below the md breakpoint.
 */
export const NAV_ITEMS: readonly { href: string; label: string; mobileOnly?: boolean }[] = [
  { href: "/", label: "Dashboard" },
  { href: "/inbox", label: "Inbox" },
  { href: "/enrich", label: "Enrich", mobileOnly: true },
  { href: "/vocabulary", label: "Vocabulary" },
  { href: "/relationships", label: "Links", mobileOnly: true },
  { href: "/review", label: "Review" },
  { href: "/lists", label: "Lists", mobileOnly: true },
  { href: "/transfer", label: "Backup", mobileOnly: true },
];

type PillNavProps = {
  /** Cards due across all languages, shown as a count on the Review tab. */
  reviewDue?: number;
};

export function PillNav({ reviewDue = 0 }: PillNavProps) {
  const pathname = usePathname();
  const groupId = useId();

  return (
    <nav aria-label="Primary" className="flex items-center gap-[var(--space-2)]">
      {NAV_ITEMS.map((item) => {
        const isActive = pathname === item.href;
        return (
          <motion.div
            key={item.href}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
            className={`relative shrink-0 ${item.mobileOnly ? "md:hidden" : ""}`}
          >
            {isActive && (
              <motion.span
                layoutId={`${groupId}-nav`}
                className="absolute inset-0 z-0 rounded-[var(--radius-pill)] bg-[var(--color-action)]"
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              />
            )}
            <Link
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={`pill relative h-9 transition-colors duration-150 ${
                isActive ? "!bg-transparent text-[var(--color-on-action)]" : "text-[var(--color-ink)]"
              }`}
            >
              <span className="relative z-10 select-none">{item.label}</span>
              {item.href === "/review" && reviewDue > 0 && (
                <span className="nav-count relative z-10">
                  {reviewDue}
                  <span className="sr-only"> {reviewDue === 1 ? "card" : "cards"} due</span>
                </span>
              )}
            </Link>
          </motion.div>
        );
      })}
    </nav>
  );
}
