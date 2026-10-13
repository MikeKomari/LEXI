"use client";

import { motion } from "motion/react";
import { Icon, type IconName, type IconSize } from "./Icon";

type IconButtonProps = {
  icon: IconName;
  label: string;
  active?: boolean;
  unread?: boolean;
  square?: boolean;
  iconSize?: IconSize;
  onClick?: () => void;
};

export function IconButton({
  icon,
  label,
  active = false,
  unread = false,
  square = false,
  iconSize = 20,
  onClick,
}: IconButtonProps) {
  return (
    <motion.button
      type="button"
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      whileHover={{ scale: 1.04 }}
      whileTap={{ scale: 0.96 }}
      transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
      className={`icon-button ${active ? "icon-button-ink" : ""} ${square ? "rounded-[var(--radius-inner)]" : ""}`}
    >
      <Icon name={icon} size={iconSize} />
      {unread && <span className="unread-dot" />}
    </motion.button>
  );
}
