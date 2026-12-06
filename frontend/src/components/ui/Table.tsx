import type { ReactNode } from "react";

export function DataTableWrapper({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`relative overflow-x-auto ${className}`}>{children}</div>;
}

export function DataTable({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <table className={`w-full border-collapse text-left text-xs ${className}`}>{children}</table>;
}

export function DataTableHead({ children }: { children: ReactNode }) {
  return <thead className="border-b va-border va-elevated text-[11px] va-text-muted">{children}</thead>;
}

export function DataTableBody({ children }: { children: ReactNode }) {
  return <tbody className="divide-y va-border">{children}</tbody>;
}
