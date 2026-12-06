import type { ReactNode } from "react";

interface EditorialHeadingProps {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  badges?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

/**
 * Editorial serif masthead used across major Varianalyst workspaces.
 */
export function EditorialHeading({
  eyebrow,
  title,
  subtitle,
  badges,
  actions,
  className = "",
}: EditorialHeadingProps) {
  return (
    <div
      className={`rounded-2xl border va-surface va-border px-6 py-6 sm:px-7 ${className}`}
    >
      <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
        <div className="space-y-2">
          {(eyebrow || badges) && (
            <div className="flex flex-wrap items-center gap-2">
              {eyebrow && (
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9274D8]">
                  {eyebrow}
                </span>
              )}
              {badges}
            </div>
          )}
          <h1 className="font-editorial text-2xl font-semibold tracking-tight text-[#F0F0F2] sm:text-3xl">
            {title}
          </h1>
          {subtitle && (
            <p className="max-w-2xl text-xs leading-relaxed va-text-secondary sm:text-sm">
              {subtitle}
            </p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
      </div>
    </div>
  );
}

export function SectionHeader({
  title,
  description,
  rightSlot,
}: {
  title: string;
  description?: string;
  rightSlot?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="font-editorial text-lg font-medium text-[#F0F0F2]">{title}</h2>
        {description && <p className="mt-0.5 text-xs va-text-secondary">{description}</p>}
      </div>
      {rightSlot}
    </div>
  );
}

export function MetricDisplay({
  label,
  value,
  sublabel,
  icon,
  editorial = true,
  className = "",
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  icon?: ReactNode;
  editorial?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`va-card-interactive rounded-2xl border va-surface va-border p-5 ${className}`}
    >
      <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider va-text-muted">
        <span>{label}</span>
        {icon}
      </div>
      <p
        className={`mt-3 tabular-nums leading-none text-[#F0F0F2] ${
          editorial ? "font-editorial text-3xl font-medium" : "font-mono text-2xl font-semibold"
        }`}
      >
        {value}
      </p>
      {sublabel && <p className="mt-2.5 text-xs va-text-secondary">{sublabel}</p>}
    </div>
  );
}
