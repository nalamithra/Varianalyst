import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Copy,
  Database,
  FileSpreadsheet,
  HardDrive,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import type { DatasetOverview, DatasetPreviewResponse } from "../types/dataset";
import {
  formatBytes,
  formatInteger,
  formatPercent,
  formatTimestamp,
} from "../utils/format";

interface OverviewScreenProps {
  overview: DatasetOverview;
  preview: DatasetPreviewResponse | null;
  previewLoading: boolean;
  previewError: string | null;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onGoToQuality: () => void;
  onGoToColumns: () => void;
}

const KIND_BADGE_STYLES: Record<string, string> = {
  numeric: "bg-indigo-500/15 text-indigo-300",
  categorical: "bg-emerald-500/15 text-emerald-300",
  boolean: "bg-amber-500/15 text-amber-300",
  datetime: "bg-sky-500/15 text-sky-300",
  text: "bg-slate-500/20 text-slate-300",
};

export function OverviewScreen({
  overview,
  preview,
  previewLoading,
  previewError,
  pageSize,
  onPageChange,
  onPageSizeChange,
  onGoToQuality,
  onGoToColumns,
}: OverviewScreenProps) {
  const { quality_summary: qs } = overview;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Dataset Banner */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border va-surface va-border p-5 sm:flex-row sm:items-center">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-indigo-400" />
            <h2 className="truncate text-lg font-semibold tracking-tight">
              {overview.dataset_name}
            </h2>
            <span className="rounded bg-indigo-500/15 px-2 py-0.5 font-mono text-[11px] uppercase text-indigo-400">
              {overview.file_type}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs va-text-muted">
            <span>ID: {overview.dataset_id.slice(0, 12)}</span>
            <span>Size: {formatBytes(overview.file_size_bytes)}</span>
            <span>Ingested: {formatTimestamp(overview.uploaded_at)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onGoToColumns}
            className="rounded-lg border va-border va-elevated px-3 py-2 text-xs font-medium va-text-secondary transition hover:border-indigo-500/40 hover:text-[var(--va-text)]"
          >
            Explore {overview.column_count} Columns
          </button>
          <button
            type="button"
            onClick={onGoToQuality}
            className="inline-flex items-center gap-1.5 rounded-lg border va-border va-elevated px-3 py-2 text-xs font-medium transition hover:border-indigo-500/40"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span>Quality {qs.quality_score}/100</span>
          </button>
        </div>
      </section>

      {/* Primary KPI Cards */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border va-surface va-border p-5">
          <div className="flex items-center justify-between text-xs va-text-muted">
            <span>Dimensions</span>
            <Database className="h-4 w-4 text-indigo-400" />
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold tracking-tight">
            {formatInteger(overview.row_count)}
          </p>
          <p className="mt-1 text-xs va-text-secondary">
            rows across <span className="font-mono font-medium">{overview.column_count}</span>{" "}
            columns
          </p>
        </div>

        <div className="rounded-2xl border va-surface va-border p-5">
          <div className="flex items-center justify-between text-xs va-text-muted">
            <span>Missing Values</span>
            <AlertTriangle
              className={`h-4 w-4 ${
                overview.total_missing_values > 0 ? "text-amber-400" : "text-emerald-400"
              }`}
            />
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold tracking-tight">
            {formatInteger(overview.total_missing_values)}
          </p>
          <p className="mt-1 text-xs va-text-secondary">
            <span className="font-mono font-medium">
              {formatPercent(overview.total_missing_percentage)}
            </span>{" "}
            of {formatInteger(overview.total_cells)} cells
          </p>
        </div>

        <div className="rounded-2xl border va-surface va-border p-5">
          <div className="flex items-center justify-between text-xs va-text-muted">
            <span>Duplicate Records</span>
            <Copy
              className={`h-4 w-4 ${
                overview.duplicate_row_count > 0 ? "text-amber-400" : "text-emerald-400"
              }`}
            />
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold tracking-tight">
            {formatInteger(overview.duplicate_row_count)}
          </p>
          <p className="mt-1 text-xs va-text-secondary">
            <span className="font-mono font-medium">
              {formatPercent(overview.duplicate_row_percentage)}
            </span>{" "}
            exact duplicate rows
          </p>
        </div>

        <div className="rounded-2xl border va-surface va-border p-5">
          <div className="flex items-center justify-between text-xs va-text-muted">
            <span>Memory Footprint</span>
            <HardDrive className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold tracking-tight">
            {formatBytes(overview.memory_usage_bytes)}
          </p>
          <p className="mt-1 text-xs va-text-secondary">
            Quality status: <span className="font-medium">{qs.status_label}</span>
          </p>
        </div>
      </section>

      {/* Data Preview Table */}
      <section className="overflow-hidden rounded-2xl border va-surface va-border">
        <div className="flex flex-col justify-between gap-3 border-b va-border px-5 py-4 sm:flex-row sm:items-center">
          <div>
            <h3 className="text-sm font-semibold">Dataset Preview</h3>
            {preview && (
              <p className="mt-0.5 font-mono text-xs va-text-muted">
                Showing rows {formatInteger(preview.pagination.start_row)}–
                {formatInteger(preview.pagination.end_row)} of{" "}
                {formatInteger(preview.pagination.total_rows)}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs va-text-secondary">
              <span>Rows per page</span>
              <select
                value={pageSize}
                onChange={(e) => onPageSizeChange(Number(e.target.value))}
                className="rounded-lg border va-border va-elevated px-2.5 py-1.5 font-mono text-xs text-[var(--va-text)] focus:border-indigo-500 focus:outline-none"
              >
                {[10, 15, 25, 50].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>

            {preview && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!preview.pagination.has_previous || previewLoading}
                  onClick={() => onPageChange(preview.pagination.page - 1)}
                  aria-label="Previous page"
                  className="rounded-lg border va-border va-elevated p-1.5 va-text-secondary transition hover:border-indigo-500/40 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="px-2 font-mono text-xs va-text-secondary">
                  {preview.pagination.page} / {preview.pagination.total_pages}
                </span>
                <button
                  type="button"
                  disabled={!preview.pagination.has_next || previewLoading}
                  onClick={() => onPageChange(preview.pagination.page + 1)}
                  aria-label="Next page"
                  className="rounded-lg border va-border va-elevated p-1.5 va-text-secondary transition hover:border-indigo-500/40 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>

        {previewError && (
          <div className="p-5 text-sm text-rose-300">{previewError}</div>
        )}

        {previewLoading && !preview && (
          <div className="flex items-center justify-center gap-2 py-16 text-sm va-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
            Loading dataset preview...
          </div>
        )}

        {preview && (
          <div className="relative overflow-x-auto">
            {previewLoading && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/25 backdrop-blur-[1px]">
                <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
              </div>
            )}
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b va-border va-elevated">
                  <th className="sticky left-0 z-10 w-14 border-r va-border va-elevated px-3 py-3 font-mono text-[11px] font-medium va-text-muted">
                    #
                  </th>
                  {preview.columns.map((col) => (
                    <th key={col.name} className="min-w-[140px] px-4 py-2.5 align-top">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-[var(--va-text)]">
                          {col.name}
                        </span>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] ${
                            KIND_BADGE_STYLES[col.inferred_kind] || KIND_BADGE_STYLES.text
                          }`}
                        >
                          {col.inferred_kind}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] font-normal va-text-muted">
                        {col.dtype}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y va-border">
                {preview.rows.map((row) => (
                  <tr key={row.row_number} className="transition hover:bg-white/[0.02]">
                    <td className="sticky left-0 border-r va-border va-surface px-3 py-2.5 font-mono text-[11px] va-text-muted">
                      {row.row_number}
                    </td>
                    {preview.columns.map((col) => {
                      const val = row.values[col.name];
                      const isNull = val === null || val === undefined;
                      return (
                        <td key={col.name} className="max-w-[260px] truncate px-4 py-2.5 font-mono">
                          {isNull ? (
                            <span className="rounded bg-rose-500/10 px-1.5 py-0.5 text-[10px] italic text-rose-300/80">
                              null
                            </span>
                          ) : (
                            <span>{String(val)}</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
