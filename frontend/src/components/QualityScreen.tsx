import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Info,
  Lightbulb,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { DatasetQuality, SeverityLevel } from "../types/dataset";
import { formatInteger, formatPercent } from "../utils/format";

interface QualityScreenProps {
  quality: DatasetQuality;
}

const SEVERITY_BADGES: Record<SeverityLevel, string> = {
  high: "border-rose-500/35 bg-rose-500/15 text-rose-300",
  medium: "border-amber-500/35 bg-amber-500/15 text-amber-300",
  low: "border-sky-500/35 bg-sky-500/15 text-sky-300",
};

export function QualityScreen({ quality }: QualityScreenProps) {
  const { summary, missing_summary, duplicate_summary, detected_issues, recommendations } =
    quality;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Top Health Strip */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border va-surface va-border p-5">
          <div className="flex items-center justify-between text-xs va-text-muted">
            <span>Quality Score</span>
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold">{summary.quality_score}</span>
            <span className="font-mono text-xs va-text-muted">/ 100</span>
          </div>
          <p className="mt-1 text-xs va-text-secondary">Status: {summary.status_label}</p>
        </div>

        <div className="rounded-2xl border va-surface va-border p-5">
          <div className="flex items-center justify-between text-xs va-text-muted">
            <span>Detected Issues</span>
            <ShieldAlert className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold">
            {summary.total_detected_issues}
          </p>
          <p className="mt-1 font-mono text-xs va-text-secondary">
            {summary.high_severity_count} high · {summary.medium_severity_count} med ·{" "}
            {summary.low_severity_count} low
          </p>
        </div>

        <div className="rounded-2xl border va-surface va-border p-5">
          <div className="flex items-center justify-between text-xs va-text-muted">
            <span>Missing-Value Audit</span>
            <AlertTriangle className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold">
            {missing_summary.columns_with_missing}
          </p>
          <p className="mt-1 text-xs va-text-secondary">
            columns with missing cells ({missing_summary.high_missing_columns_count} high-missing)
          </p>
        </div>

        <div className="rounded-2xl border va-surface va-border p-5">
          <div className="flex items-center justify-between text-xs va-text-muted">
            <span>Duplicate Findings</span>
            <Copy className="h-4 w-4 text-indigo-400" />
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold">
            {formatInteger(duplicate_summary.duplicate_row_count)}
          </p>
          <p className="mt-1 text-xs va-text-secondary">
            {formatInteger(duplicate_summary.unique_rows)} unique of{" "}
            {formatInteger(duplicate_summary.total_rows)} rows
          </p>
        </div>
      </section>

      {/* Verified Detected Issues vs Recommendations */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Section 1: Verified Detected Issues */}
        <section className="rounded-2xl border va-surface va-border p-5 lg:col-span-7">
          <div className="flex items-center justify-between border-b va-border pb-4">
            <div>
              <h3 className="text-sm font-semibold">Verified Detected Issues</h3>
              <p className="mt-0.5 text-xs va-text-secondary">
                Confirmed data defects directly measured from the dataset records.
              </p>
            </div>
            <span className="rounded-full border va-border va-elevated px-2.5 py-0.5 font-mono text-xs">
              {detected_issues.length}
            </span>
          </div>

          {detected_issues.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <CheckCircle2 className="h-8 w-8 text-emerald-400" />
              <p className="mt-3 text-sm font-medium">No verified quality defects detected</p>
              <p className="mt-1 text-xs va-text-muted">
                No missing cells, exact duplicate rows, or constant columns were found.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {detected_issues.map((issue) => (
                <article
                  key={issue.id}
                  className="rounded-xl border va-border va-elevated p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                          SEVERITY_BADGES[issue.severity]
                        }`}
                      >
                        {issue.severity}
                      </span>
                      <h4 className="text-sm font-medium">{issue.title}</h4>
                    </div>
                    {issue.column && (
                      <span className="rounded bg-white/5 px-2 py-0.5 font-mono text-[11px] va-text-secondary">
                        col: {issue.column}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed va-text-secondary">
                    {issue.description}
                  </p>
                  <p className="mt-2 font-mono text-[11px] va-text-muted">
                    Evidence: {issue.evidence}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Section 2: Advisory Recommendations & Suspicious Types */}
        <section className="rounded-2xl border va-surface va-border p-5 lg:col-span-5">
          <div className="flex items-center justify-between border-b va-border pb-4">
            <div>
              <h3 className="text-sm font-semibold">Recommendations &amp; Potential Issues</h3>
              <p className="mt-0.5 text-xs va-text-secondary">
                Heuristic advisories such as suspicious data types — not confirmed errors.
              </p>
            </div>
            <span className="rounded-full border va-border va-elevated px-2.5 py-0.5 font-mono text-xs">
              {recommendations.length}
            </span>
          </div>

          {recommendations.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Info className="h-7 w-7 va-text-muted" />
              <p className="mt-3 text-sm font-medium">No additional advisories</p>
              <p className="mt-1 text-xs va-text-muted">
                Column types and distributions did not trigger suspicious-type heuristics.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {recommendations.map((rec) => (
                <article
                  key={rec.id}
                  className="rounded-xl border border-indigo-500/20 bg-indigo-500/[0.05] p-4"
                >
                  <div className="flex items-start gap-2.5">
                    <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-xs font-semibold">{rec.title}</h4>
                        <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] uppercase text-indigo-300">
                          {rec.priority}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed va-text-secondary">
                        {rec.description}
                      </p>
                      <p className="mt-2 font-mono text-[11px] va-text-muted">
                        Signal: {rec.evidence}
                      </p>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Missing-Value Column Breakdown */}
      <section className="rounded-2xl border va-surface va-border p-5">
        <div className="flex items-center justify-between border-b va-border pb-4">
          <div>
            <h3 className="text-sm font-semibold">Missing-Value Breakdown by Column</h3>
            <p className="mt-0.5 text-xs va-text-secondary">
              Total missing cells: {formatInteger(missing_summary.total_missing_values)} (
              {formatPercent(missing_summary.total_missing_percentage)})
            </p>
          </div>
        </div>

        {missing_summary.columns.length === 0 ? (
          <p className="py-8 text-center text-xs va-text-muted">
            Zero missing values across all columns.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {missing_summary.columns.map((item) => (
              <div key={item.column} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-medium">{item.column}</span>
                  <span className="font-mono va-text-secondary">
                    {formatInteger(item.missing_count)} missing (
                    {formatPercent(item.missing_percentage)})
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full ${
                      item.severity === "high"
                        ? "bg-rose-500"
                        : item.severity === "medium"
                          ? "bg-amber-500"
                          : "bg-sky-500"
                    }`}
                    style={{ width: `${Math.min(100, Math.max(2, item.missing_percentage))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
