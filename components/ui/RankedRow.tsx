type RankedRowProps = {
  label: string;
  badge: string;
  value: number;
};

export function RankedRow({ label, badge, value }: RankedRowProps) {
  return (
    <div className="flex items-center gap-[var(--space-4)]">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-pill)] bg-[var(--color-accent-lavender-soft)] text-[length:var(--text-caption)] font-[number:var(--weight-medium)] cjk">
        {badge}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-[var(--space-2)]">
        <div className="flex items-baseline justify-between gap-[var(--space-3)]">
          <span className="truncate text-[length:var(--text-label)] font-[number:var(--weight-medium)]">
            {label}
          </span>
          <span className="text-[length:var(--text-stat)] font-[number:var(--weight-light)] leading-[var(--leading-tight)]">
            {value}%
          </span>
        </div>
        <div className="ranked-track">
          <div
            className="ranked-fill transition-[width] duration-[var(--motion-slow)] ease-[var(--ease-standard)]"
            style={{ width: `${value}%` }}
          />
        </div>
      </div>
    </div>
  );
}
