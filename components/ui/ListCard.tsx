"use client";

import { motion } from "motion/react";
import { Icon } from "./Icon";
import { Chip } from "./Chip";

type ListCardProps = {
  name: string;
  description: string;
  entryCount: number;
  date: string;
  tint: string;
  index: number;
};

export function ListCard({ name, description, entryCount, date, tint, index }: ListCardProps) {
  return (
    <motion.article
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -2 }}
      transition={{ duration: 0.26, delay: index * 0.05, ease: [0.22, 1, 0.36, 1] }}
      className={`tinted-card ${tint} flex flex-col gap-[var(--space-4)] transition-shadow duration-200 hover:shadow-md`}
    >
      <div className="flex items-start justify-between gap-[var(--space-3)]">
        <div className="flex flex-col gap-[var(--space-1)]">
          <h3 className="text-[length:var(--text-course-title)] font-[number:var(--weight-medium)] leading-[var(--leading-tight)]">
            {name}
          </h3>
          <p className="text-[length:var(--text-caption)] text-[color:color-mix(in_srgb,var(--color-ink)_65%,transparent)]">
            {description}
          </p>
        </div>
        <motion.button
          type="button"
          aria-label={`Reminder for ${name}`}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-inner)] bg-[var(--color-surface-pill)] text-[var(--color-ink)]"
        >
          <Icon name="bell" size={16} />
        </motion.button>
      </div>

      <div className="flex items-center justify-between gap-[var(--space-3)]">
        <Chip icon="calendar">{date}</Chip>
        <span className="text-[length:var(--text-caption)] text-[color:color-mix(in_srgb,var(--color-ink)_65%,transparent)]">
          {entryCount} entries
        </span>
      </div>

      <motion.button
        type="button"
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.97 }}
        transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
        className="pill pill-ink h-9 self-start"
      >
        Open
        <Icon name="arrow-right" size={16} />
      </motion.button>
    </motion.article>
  );
}
