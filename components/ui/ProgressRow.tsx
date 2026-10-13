type ProgressRowProps = {
  label: string;
  value: number;
  accent: string;
};

export function ProgressRow({ label, value, accent }: ProgressRowProps) {
  return (
    <div className="flex flex-col gap-[var(--space-2)]">
      <div className="flex items-baseline justify-between text-[length:var(--text-label)] font-[number:var(--weight-medium)]">
        <span>{label}</span>
        <span className="text-[var(--color-ink-muted)]">{value}/100%</span>
      </div>
      <div className="progress-track" style={{ "--fill": accent } as React.CSSProperties}>
        <div
          className="progress-fill transition-[width] duration-[var(--motion-slow)] ease-[var(--ease-standard)]"
          style={{ width: `${value}%` }}
        />
      </div>
    </div>
  );
}
