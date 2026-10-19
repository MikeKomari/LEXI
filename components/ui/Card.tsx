import type { ReactNode } from "react";

type CardProps = {
  title?: string;
  subtitle?: string;
  control?: ReactNode;
  className?: string;
  children?: ReactNode;
};

export function Card({ title, subtitle, control, className = "", children }: CardProps) {
  return (
    <section className={`card flex min-w-0 flex-col gap-[var(--space-4)] ${className}`}>
      {(title || control) && (
        <header className="flex flex-wrap items-start justify-between gap-[var(--space-3)]">
          <div className="flex flex-col gap-[var(--space-1)]">
            {title && <h2 className="card-title">{title}</h2>}
            {subtitle && <p className="card-sub">{subtitle}</p>}
          </div>
          {control}
        </header>
      )}
      {children}
    </section>
  );
}
