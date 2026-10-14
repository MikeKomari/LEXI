"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId } from "react";

export const NAV_ITEMS = [
  { href: "/", label: "Dashboard" },
  { href: "/inbox", label: "Inbox" },
  { href: "/vocabulary", label: "Vocabulary" },
  { href: "/review", label: "Review" },
] as const;

export function PillNav() {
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
            className="relative"
          >
            {isActive && (
              <motion.span
                layoutId={`${groupId}-nav`}
                className="absolute inset-0 z-0 rounded-[var(--radius-pill)] bg-[var(--color-ink)]"
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              />
            )}
            <Link
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={`pill relative h-9 transition-colors duration-150 ${
                isActive ? "!bg-transparent text-[var(--color-ink-on-dark)]" : "text-[var(--color-ink)]"
              }`}
            >
              <span className="relative z-10 select-none">{item.label}</span>
            </Link>
          </motion.div>
        );
      })}
    </nav>
  );
}
