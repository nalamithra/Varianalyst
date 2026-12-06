import type { ReactNode } from "react";
import { AlertCircle, Database, RefreshCw } from "lucide-react";
import { Button } from "./Button";

interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: ReactNode;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  icon,
}: EmptyStateProps) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center justify-center rounded-2xl border border-dashed va-border va-surface px-7 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#9274D8]/30 bg-[#9274D8]/12 text-[#C4B2ED]">
        {icon || <Database className="h-5 w-5" />}
      </div>
      <h2 className="mt-4 font-editorial text-xl font-medium text-[#F0F0F2]">{title}</h2>
      <p className="mt-2 text-xs leading-relaxed va-text-secondary sm:text-sm">{description}</p>
      {actionLabel && onAction && (
        <Button onClick={onAction} className="mt-6">
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = "Unable to load data",
  message,
  onRetry,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="flex flex-col justify-between gap-4 rounded-2xl border border-[#D78383]/30 bg-[#D78383]/10 p-5 sm:flex-row sm:items-center"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#D78383]" />
        <div>
          <h3 className="text-sm font-semibold text-[#F2CACA]">{title}</h3>
          <p className="mt-1 text-xs leading-relaxed text-[#EAB0B0]/90">{message}</p>
        </div>
      </div>
      {onRetry && (
        <Button
          variant="danger"
          size="sm"
          icon={<RefreshCw className="h-3.5 w-3.5" />}
          onClick={onRetry}
        >
          Retry
        </Button>
      )}
    </div>
  );
}
