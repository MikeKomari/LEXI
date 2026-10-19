"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { Icon, type IconName } from "./Icon";

type ListCardProps = {
  name: string;
  description: string;
  /** A short figure beside the name, such as "12 due". */
  meta: string;
  href: string;
  action: string;
  icon: IconName;
  tint: string;
  index: number;
};

/*
 * One row in the dashboard's Next up list. The whole row is the link; the
 * tint only colours the icon tile, so a stack of steps reads as one list
 * rather than a column of separate cards. User lists (LEXI-020) are not built
 * yet, so the dashboard uses it for the next useful step, and every figure on
 * it comes from local data.
 */
export function ListCard({ name, description, meta, href, action, icon, tint, index }: ListCardProps) {
  return (
    <motion.li
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.26, delay: index * 0.05, ease: [0.22, 1, 0.36, 1] }}
    >
      <Link
        href={href}
        className="group flex items-center gap-[var(--space-3)] rounded-[var(--radius-inner)] p-[var(--space-3)] transition-colors duration-150 hover:bg-[var(--color-surface-inset)]"
      >
        <span
          className={`${tint} flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-inner)]`}
          aria-hidden="true"
        >
          <Icon name={icon} size={20} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-[var(--space-1)]">
          <span className="flex flex-wrap items-center gap-x-[var(--space-2)]">
            <span className="text-[length:var(--text-body)] font-[number:var(--weight-semibold)]">{name}</span>
            <span className="text-[length:var(--text-caption)] text-[var(--color-ink-muted)]">{meta}</span>
          </span>
          <span className="text-[length:var(--text-caption)] text-[color:color-mix(in_srgb,var(--color-ink)_70%,transparent)]">
            {description}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-[var(--space-1)] text-[length:var(--text-label)] font-[number:var(--weight-semibold)] text-[var(--color-action)]">
          {action}
          <Icon name="arrow-right" size={16} className="transition-transform duration-150 group-hover:translate-x-0.5" />
        </span>
      </Link>
    </motion.li>
  );
}
