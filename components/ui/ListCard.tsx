"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { Icon } from "./Icon";

type ListCardProps = {
  name: string;
  description: string;
  /** A short figure for the bottom row, such as "12 due". */
  meta: string;
  href: string;
  action: string;
  tint: string;
  index: number;
};

/*
 * The tinted card from the design. User lists (LEXI-020) are not built yet, so
 * on the dashboard it carries the next useful step instead, and every figure on
 * it comes from local data.
 */
export function ListCard({ name, description, meta, href, action, tint, index }: ListCardProps) {
  return (
    <motion.article
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -2 }}
      transition={{ duration: 0.26, delay: index * 0.05, ease: [0.22, 1, 0.36, 1] }}
      className={`tinted-card ${tint} flex flex-col gap-[var(--space-4)] transition-shadow duration-200 hover:shadow-md`}
    >
      <div className="flex flex-col gap-[var(--space-1)]">
        <h3 className="text-[length:var(--text-course-title)] font-[number:var(--weight-medium)] leading-[var(--leading-tight)]">
          {name}
        </h3>
        <p className="text-[length:var(--text-caption)] text-[color:color-mix(in_srgb,var(--color-ink)_70%,transparent)]">
          {description}
        </p>
      </div>

      <div className="flex items-center justify-between gap-[var(--space-3)]">
        <Link href={href} className="pill pill-action h-9">
          {action}
          <Icon name="arrow-right" size={16} />
        </Link>
        <span className="chip">{meta}</span>
      </div>
    </motion.article>
  );
}
