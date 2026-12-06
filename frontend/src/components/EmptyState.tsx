import { Database, Upload } from "lucide-react";

interface EmptyStateProps {
  title: string;
  description: string;
  onGoToWorkspace: () => void;
}

export function EmptyState({ title, description, onGoToWorkspace }: EmptyStateProps) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center justify-center rounded-2xl border border-dashed va-border va-surface px-6 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-500/12 text-indigo-400 ring-1 ring-indigo-500/25">
        <Database className="h-6 w-6" />
      </div>
      <h2 className="mt-4 text-base font-semibold">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed va-text-secondary">{description}</p>
      <button
        type="button"
        onClick={onGoToWorkspace}
        className="mt-6 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500"
      >
        <Upload className="h-4 w-4" />
        Go to Dataset Workspace
      </button>
    </div>
  );
}
