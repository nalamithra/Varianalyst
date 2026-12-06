import { useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  Flame,
  Grid3X3,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import type { AnalysisReport, DatasetOverview } from "../types/dataset";
import { formatInteger, formatPercent, formatStat, formatTimestamp } from "../utils/format";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  DataTableBody,
  DataTableHead,
  DataTableWrapper,
  EditorialHeading,
  EmptyState,
  ErrorState,
  SkeletonCards,
  Tabs,
  type TabItem,
} from "./ui";

interface AnalysisScreenProps {
  overview: DatasetOverview | null;
  report: AnalysisReport | null;
  loading: boolean;
  running: boolean;
  error: string | null;
  onRunAnalysis: () => void;
  onRetry: () => void;
  onGoToDatasets: () => void;
}

type AnalysisTab = "insights" | "numerical" | "categorical" | "correlations" | "outliers" | "dates";

function correlationCellColor(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "bg-slate-900/60 text-slate-500";
  const abs = Math.abs(value);
  if (value >= 0) {
    if (abs >= 0.7) return "bg-cyan-500/35 text-cyan-100 border-cyan-400/40";
    if (abs >= 0.4) return "bg-cyan-500/20 text-cyan-200 border-cyan-500/25";
    return "bg-slate-800/70 text-slate-300";
  }
  if (abs >= 0.7) return "bg-rose-500/35 text-rose-100 border-rose-400/40";
  if (abs >= 0.4) return "bg-rose-500/20 text-rose-200 border-rose-500/25";
  return "bg-slate-800/70 text-slate-300";
}

export function AnalysisScreen({
  overview,
  report,
  loading,
  running,
  error,
  onRunAnalysis,
  onRetry,
  onGoToDatasets,
}: AnalysisScreenProps) {
  const [activeTab, setActiveTab] = useState<AnalysisTab>("insights");
  const [corrMethod, setCorrMethod] = useState<"pearson" | "spearman">("pearson");
  const [selectedNumCol, setSelectedNumCol] = useState<string>("");

  const numericColumns = report?.numerical_analysis.columns ?? [];
  const activeNumColumn = useMemo(() => {
    if (numericColumns.length === 0) return null;
    return (
      numericColumns.find((c) => c.column === selectedNumCol) || numericColumns[0]
    );
  }, [numericColumns, selectedNumCol]);

  if (!overview) {
    return (
      <EmptyState
        title="No active dataset for analysis"
        description="Upload or select a dataset first to run Phase 3 statistical profiling, correlation matrices, IQR outlier detection, and automated insights."
        actionLabel="Go to Datasets"
        onAction={onGoToDatasets}
        icon={<BarChart3 className="h-5 w-5" />}
      />
    );
  }

  if (loading && !report) {
    return (
      <div className="mx-auto max-w-7xl space-y-6">
        <SkeletonCards count={4} />
      </div>
    );
  }

  if (error && !report) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <ErrorState title="Analysis Fetch Failed" message={error} onRetry={onRetry} />
      </div>
    );
  }

  const tabItems: TabItem<AnalysisTab>[] = [
    {
      id: "insights",
      label: "Automated Insights",
      icon: <Sparkles className="h-3.5 w-3.5" />,
      badge: report?.automated_insights.length ?? 0,
    },
    {
      id: "numerical",
      label: "Numerical",
      icon: <BarChart3 className="h-3.5 w-3.5" />,
      badge: report?.numerical_analysis.numerical_columns_count ?? 0,
    },
    {
      id: "categorical",
      label: "Categorical",
      icon: <Grid3X3 className="h-3.5 w-3.5" />,
      badge: report?.categorical_analysis.categorical_columns_count ?? 0,
    },
    {
      id: "correlations",
      label: "Correlations",
      icon: <Flame className="h-3.5 w-3.5" />,
      badge: report?.correlation_analysis.pairs.length ?? 0,
    },
    {
      id: "outliers",
      label: "Outliers",
      icon: <ShieldAlert className="h-3.5 w-3.5" />,
      badge: report?.outlier_analysis.total_outliers_detected ?? 0,
    },
    {
      id: "dates",
      label: "Dates",
      icon: <Calendar className="h-3.5 w-3.5" />,
      badge: report?.date_analysis.date_columns_count ?? 0,
    },
  ];

  const matrix =
    corrMethod === "pearson"
      ? report?.correlation_analysis.pearson_matrix
      : report?.correlation_analysis.spearman_matrix;
  const corrCols = report?.correlation_analysis.eligible_columns ?? [];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Editorial Studio Header */}
      <EditorialHeading
        eyebrow="ANALYSIS STUDIO"
        title="Autonomous Data Analysis"
        subtitle={
          report
            ? `Generated ${formatTimestamp(report.generated_at)} · Engine v${report.analysis_version}`
            : "Compute real Pandas, NumPy, and SciPy descriptive distributions, correlations, and IQR outliers."
        }
        badges={
          <Badge variant="cyan" mono>
            {overview.dataset_name}
          </Badge>
        }
        actions={
          <Button
            variant="primary"
            loading={running}
            icon={report ? <RefreshCw className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            onClick={onRunAnalysis}
          >
            {report ? "Recompute Analysis" : "Run Analysis"}
          </Button>
        }
      />

      {error && <ErrorState title="Analysis Error" message={error} onRetry={onRunAnalysis} />}

      {!report ? (
        <EmptyState
          title="Analysis has not been run yet"
          description="Click Run Analysis to compute numerical distributions, categorical proportions, Pearson/Spearman correlations, IQR outliers, and evidence-backed insights."
          actionLabel="Run Autonomous Analysis"
          onAction={onRunAnalysis}
          icon={<BarChart3 className="h-5 w-5" />}
        />
      ) : (
        <>
          <Tabs items={tabItems} activeId={activeTab} onChange={setActiveTab} />

          {/* TAB 1: Automated Insights & Warnings */}
          {activeTab === "insights" && (
            <div className="grid gap-6 lg:grid-cols-12">
              <Card className="lg:col-span-8">
                <CardHeader>
                  <div>
                    <CardTitle>Automated Findings</CardTitle>
                    <CardDescription>
                      Every insight cites exact calculated metrics and the statistical method used.
                    </CardDescription>
                  </div>
                  <Badge variant="violet" mono>
                    {report.automated_insights.length} findings
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-3">
                  {report.automated_insights.length === 0 ? (
                    <p className="py-8 text-center text-xs va-text-muted">
                      No notable anomalies, strong correlations, or extreme skew patterns were triggered.
                    </p>
                  ) : (
                    report.automated_insights.map((insight) => (
                      <article
                        key={insight.id}
                        className="rounded-xl border va-border va-elevated p-4 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              variant={
                                insight.importance === "high"
                                  ? "rose"
                                  : insight.importance === "medium"
                                    ? "amber"
                                    : "cyan"
                              }
                              mono
                            >
                              {insight.importance}
                            </Badge>
                            <Badge variant="slate" mono>
                              {insight.category}
                            </Badge>
                          </div>
                          <span className="font-mono text-[11px] text-violet-300">
                            {insight.method}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-slate-100">
                          {insight.description}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {insight.columns.map((col) => (
                            <Badge key={col} variant="violet" mono>
                              {col}
                            </Badge>
                          ))}
                        </div>
                        <p className="font-mono text-[11px] va-text-muted">
                          Evidence: {insight.supporting_evidence}
                        </p>
                      </article>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card className="lg:col-span-4">
                <CardHeader>
                  <div>
                    <CardTitle>Warnings &amp; Limitations</CardTitle>
                    <CardDescription>Scope and statistical caveats</CardDescription>
                  </div>
                  <AlertTriangle className="h-4 w-4 text-amber-400" />
                </CardHeader>
                <CardContent>
                  {report.warnings_and_limitations.length === 0 ? (
                    <p className="py-6 text-center text-xs va-text-muted">
                      No analytical warnings emitted.
                    </p>
                  ) : (
                    <ul className="space-y-2.5 text-xs">
                      {report.warnings_and_limitations.map((warning, idx) => (
                        <li
                          key={idx}
                          className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-3 leading-relaxed text-amber-200/90"
                        >
                          {warning}
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* TAB 2: Numerical Summaries + Histogram */}
          {activeTab === "numerical" && (
            <div className="space-y-6">
              {numericColumns.length === 0 ? (
                <EmptyState
                  title="No numerical columns detected"
                  description="This dataset does not contain non-boolean numerical columns."
                />
              ) : (
                <>
                  <Card>
                    <CardHeader>
                      <div>
                        <CardTitle>Numerical Statistical Summary</CardTitle>
                        <CardDescription>
                          Click a row to inspect its real histogram distribution below.
                        </CardDescription>
                      </div>
                    </CardHeader>
                    <DataTableWrapper>
                      <DataTable>
                        <DataTableHead>
                          <tr>
                            <th className="px-4 py-3">Column</th>
                            <th className="px-4 py-3 text-right">Count</th>
                            <th className="px-4 py-3 text-right">Mean</th>
                            <th className="px-4 py-3 text-right">Median</th>
                            <th className="px-4 py-3 text-right">Std Dev</th>
                            <th className="px-4 py-3 text-right">Min / Max</th>
                            <th className="px-4 py-3 text-right">IQR</th>
                            <th className="px-4 py-3 text-right">Skew</th>
                            <th className="px-4 py-3">Shape</th>
                          </tr>
                        </DataTableHead>
                        <DataTableBody>
                          {numericColumns.map((col) => {
                            const selected = activeNumColumn?.column === col.column;
                            return (
                              <tr
                                key={col.column}
                                onClick={() => setSelectedNumCol(col.column)}
                                className={`cursor-pointer transition ${
                                  selected ? "bg-violet-500/12" : "hover:bg-white/[0.03]"
                                }`}
                              >
                                <td className="px-4 py-3 font-medium text-slate-100">
                                  {col.column}
                                </td>
                                <td className="px-4 py-3 text-right font-mono">
                                  {formatInteger(col.count)}
                                </td>
                                <td className="px-4 py-3 text-right font-mono">
                                  {formatStat(col.mean)}
                                </td>
                                <td className="px-4 py-3 text-right font-mono">
                                  {formatStat(col.median)}
                                </td>
                                <td className="px-4 py-3 text-right font-mono">
                                  {formatStat(col.std)}
                                </td>
                                <td className="px-4 py-3 text-right font-mono">
                                  {formatStat(col.min)} / {formatStat(col.max)}
                                </td>
                                <td className="px-4 py-3 text-right font-mono">
                                  {formatStat(col.iqr)}
                                </td>
                                <td className="px-4 py-3 text-right font-mono">
                                  {formatStat(col.skewness)}
                                </td>
                                <td className="px-4 py-3">
                                  <Badge variant="slate" mono>
                                    {col.distribution_summary.shape}
                                  </Badge>
                                </td>
                              </tr>
                            );
                          })}
                        </DataTableBody>
                      </DataTable>
                    </DataTableWrapper>
                  </Card>

                  {activeNumColumn && (
                    <Card>
                      <CardHeader>
                        <div>
                          <CardTitle>
                            Distribution Histogram — {activeNumColumn.column}
                          </CardTitle>
                          <CardDescription>
                            Mode: {activeNumColumn.mode !== null ? String(activeNumColumn.mode) : "—"} (freq{" "}
                            {activeNumColumn.mode_frequency}) · Variance:{" "}
                            {formatStat(activeNumColumn.variance)} · Q25:{" "}
                            {formatStat(activeNumColumn.quartiles.q25)} / Q75:{" "}
                            {formatStat(activeNumColumn.quartiles.q75)}
                          </CardDescription>
                        </div>
                        <Badge variant="cyan" mono>
                          {activeNumColumn.method}
                        </Badge>
                      </CardHeader>
                      <CardContent>
                        {activeNumColumn.distribution_summary.histogram.length === 0 ? (
                          <p className="py-6 text-center text-xs va-text-muted">
                            Histogram unavailable for constant or single-value column.
                          </p>
                        ) : (
                          <div className="space-y-3">
                            <div className="flex h-40 items-end gap-2 rounded-xl border va-border va-elevated p-4">
                              {(() => {
                                const bins = activeNumColumn.distribution_summary.histogram;
                                const maxCount = Math.max(1, ...bins.map((b) => b.count));
                                return bins.map((bin, idx) => {
                                  const heightPct = Math.round((bin.count / maxCount) * 100);
                                  return (
                                    <div
                                      key={idx}
                                      className="flex flex-1 flex-col items-center justify-end gap-1.5 h-full"
                                      title={`[${formatStat(bin.bin_start)} – ${formatStat(bin.bin_end)}]: ${bin.count}`}
                                    >
                                      <span className="font-mono text-[10px] va-text-muted">
                                        {bin.count}
                                      </span>
                                      <div
                                        className="w-full rounded-t-md bg-gradient-to-t from-violet-600 to-cyan-400 transition-all"
                                        style={{ height: `${Math.max(4, heightPct)}%` }}
                                      />
                                    </div>
                                  );
                                });
                              })()}
                            </div>
                            <div className="flex justify-between font-mono text-[10px] va-text-muted">
                              <span>Min: {formatStat(activeNumColumn.min)}</span>
                              <span>Median: {formatStat(activeNumColumn.median)}</span>
                              <span>Max: {formatStat(activeNumColumn.max)}</span>
                            </div>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 3: Categorical Distributions */}
          {activeTab === "categorical" && (
            <div className="grid gap-4 md:grid-cols-2">
              {report.categorical_analysis.columns.length === 0 ? (
                <div className="md:col-span-2">
                  <EmptyState
                    title="No categorical columns detected"
                    description="This dataset contains only numerical or date columns."
                  />
                </div>
              ) : (
                report.categorical_analysis.columns.map((cat) => (
                  <Card key={cat.column}>
                    <CardHeader>
                      <div>
                        <CardTitle>{cat.column}</CardTitle>
                        <CardDescription>
                          {cat.unique_count} unique · {formatInteger(cat.count)} non-null
                        </CardDescription>
                      </div>
                      <Badge variant={cat.is_constant ? "amber" : "teal"} mono>
                        {cat.is_constant ? "constant" : `${cat.unique_count} cats`}
                      </Badge>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded-xl border va-border va-elevated p-2.5">
                          <span className="block text-[10px] uppercase va-text-muted">
                            Most Frequent
                          </span>
                          <span className="mt-0.5 block truncate font-mono text-slate-100">
                            {cat.most_frequent ? String(cat.most_frequent.value) : "—"}
                          </span>
                        </div>
                        <div className="rounded-xl border va-border va-elevated p-2.5">
                          <span className="block text-[10px] uppercase va-text-muted">
                            Least Frequent
                          </span>
                          <span className="mt-0.5 block truncate font-mono text-slate-100">
                            {cat.least_frequent ? String(cat.least_frequent.value) : "—"}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-2">
                        {cat.frequency_distribution.slice(0, 6).map((item, idx) => (
                          <div key={idx} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="max-w-[180px] truncate font-mono text-slate-200">
                                {String(item.value)}
                              </span>
                              <span className="font-mono va-text-secondary">
                                {item.count} ({formatPercent(item.percentage)})
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                              <div
                                className="h-full rounded-full bg-teal-400"
                                style={{ width: `${Math.max(2, item.percentage)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          )}

          {/* TAB 4: Correlation Heatmap */}
          {activeTab === "correlations" && (
            <div className="space-y-6">
              {corrCols.length < 2 ? (
                <EmptyState
                  title="Correlation matrix unavailable"
                  description="At least 2 non-constant numerical columns with 3+ valid observations are required to compute correlations."
                />
              ) : (
                <>
                  <Card>
                    <CardHeader>
                      <div>
                        <CardTitle>Correlation Heatmap</CardTitle>
                        <CardDescription>
                          Pairwise correlations computed on overlapping non-null rows. Correlation
                          does not establish causation.
                        </CardDescription>
                      </div>
                      <div className="flex items-center gap-1 rounded-lg border va-border va-elevated p-1">
                        {(["pearson", "spearman"] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setCorrMethod(m)}
                            className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition ${
                              corrMethod === m
                                ? "bg-violet-600 text-white"
                                : "va-text-secondary hover:text-white"
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="overflow-x-auto">
                        <table className="border-separate border-spacing-1 text-xs">
                          <thead>
                            <tr>
                              <th className="p-2" />
                              {corrCols.map((col) => (
                                <th
                                  key={col}
                                  className="max-w-[110px] truncate px-2 py-1.5 text-left font-mono text-[11px] va-text-secondary"
                                >
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {corrCols.map((rowCol) => (
                              <tr key={rowCol}>
                                <th className="max-w-[130px] truncate pr-3 text-left font-mono text-[11px] va-text-secondary">
                                  {rowCol}
                                </th>
                                {corrCols.map((col) => {
                                  const val = matrix?.[rowCol]?.[col] ?? null;
                                  return (
                                    <td key={col}>
                                      <div
                                        className={`flex h-10 min-w-[74px] items-center justify-center rounded-lg border border-transparent font-mono text-[11px] font-medium ${correlationCellColor(
                                          val
                                        )}`}
                                      >
                                        {val !== null ? val.toFixed(2) : "—"}
                                      </div>
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <div>
                        <CardTitle>Pairwise Relationships</CardTitle>
                        <CardDescription>Sorted by strongest association magnitude</CardDescription>
                      </div>
                    </CardHeader>
                    <DataTableWrapper>
                      <DataTable>
                        <DataTableHead>
                          <tr>
                            <th className="px-4 py-3">Pair</th>
                            <th className="px-4 py-3 text-right">n</th>
                            <th className="px-4 py-3 text-right">Pearson r</th>
                            <th className="px-4 py-3 text-right">Spearman ρ</th>
                            <th className="px-4 py-3">Strength</th>
                          </tr>
                        </DataTableHead>
                        <DataTableBody>
                          {report.correlation_analysis.pairs.map((p) => (
                            <tr key={`${p.column_a}-${p.column_b}`}>
                              <td className="px-4 py-3 font-mono text-slate-100">
                                {p.column_a} × {p.column_b}
                              </td>
                              <td className="px-4 py-3 text-right font-mono">
                                {p.overlapping_rows}
                              </td>
                              <td className="px-4 py-3 text-right font-mono">
                                {formatStat(p.pearson_r, 3)}
                              </td>
                              <td className="px-4 py-3 text-right font-mono">
                                {formatStat(p.spearman_rho, 3)}
                              </td>
                              <td className="px-4 py-3">
                                <Badge
                                  variant={
                                    p.strength === "strong"
                                      ? p.direction === "positive"
                                        ? "cyan"
                                        : "rose"
                                      : "slate"
                                  }
                                  mono
                                >
                                  {p.strength} {p.direction}
                                </Badge>
                              </td>
                            </tr>
                          ))}
                        </DataTableBody>
                      </DataTable>
                    </DataTableWrapper>
                  </Card>
                </>
              )}
            </div>
          )}

          {/* TAB 5: Outliers */}
          {activeTab === "outliers" && (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>IQR Outlier Detection</CardTitle>
                  <CardDescription>
                    Non-destructive Tukey 1.5×IQR fence inspection (original data is never modified).
                  </CardDescription>
                </div>
                <Badge variant="amber" mono>
                  {report.outlier_analysis.total_outliers_detected} total outliers
                </Badge>
              </CardHeader>
              <DataTableWrapper>
                <DataTable>
                  <DataTableHead>
                    <tr>
                      <th className="px-4 py-3">Column</th>
                      <th className="px-4 py-3 text-right">Outliers</th>
                      <th className="px-4 py-3 text-right">%</th>
                      <th className="px-4 py-3 text-right">Lower / Upper Fence</th>
                      <th className="px-4 py-3">Sample Outliers</th>
                    </tr>
                  </DataTableHead>
                  <DataTableBody>
                    {report.outlier_analysis.columns.map((col) => (
                      <tr key={col.column}>
                        <td className="px-4 py-3 font-medium text-slate-100">{col.column}</td>
                        <td className="px-4 py-3 text-right font-mono">{col.outlier_count}</td>
                        <td className="px-4 py-3 text-right font-mono">
                          {formatPercent(col.outlier_percentage)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono">
                          {formatStat(col.lower_fence)} / {formatStat(col.upper_fence)}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] va-text-secondary">
                          {col.sample_outliers.length > 0
                            ? col.sample_outliers.slice(0, 5).join(", ")
                            : col.status !== "completed"
                              ? col.status
                              : "None"}
                        </td>
                      </tr>
                    ))}
                  </DataTableBody>
                </DataTable>
              </DataTableWrapper>
            </Card>
          )}

          {/* TAB 6: Date Analysis */}
          {activeTab === "dates" && (
            <div className="space-y-4">
              {report.date_analysis.columns.length === 0 ? (
                <EmptyState
                  title="No date columns detected"
                  description="No native datetime or date-formatted string columns were identified in this dataset."
                  icon={<Calendar className="h-5 w-5" />}
                />
              ) : (
                report.date_analysis.columns.map((d) => (
                  <Card key={d.column} className="p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-100">{d.column}</h3>
                        <p className="mt-0.5 text-xs va-text-secondary">{d.range_summary}</p>
                      </div>
                      <Badge variant="cyan" mono>
                        {d.detection_method}
                      </Badge>
                    </div>
                    <div className="mt-4 grid gap-3 sm:grid-cols-4 font-mono text-xs">
                      <div className="rounded-xl border va-border va-elevated p-3">
                        <span className="block text-[10px] va-text-muted">Min Date</span>
                        <span className="mt-1 block text-slate-100">{d.min_date}</span>
                      </div>
                      <div className="rounded-xl border va-border va-elevated p-3">
                        <span className="block text-[10px] va-text-muted">Max Date</span>
                        <span className="mt-1 block text-slate-100">{d.max_date}</span>
                      </div>
                      <div className="rounded-xl border va-border va-elevated p-3">
                        <span className="block text-[10px] va-text-muted">Valid / Invalid</span>
                        <span className="mt-1 block text-slate-100">
                          {d.valid_date_count} / {d.invalid_date_count}
                        </span>
                      </div>
                      <div className="rounded-xl border va-border va-elevated p-3">
                        <span className="block text-[10px] va-text-muted">Ordering</span>
                        <span className="mt-1 block text-slate-100">{d.monotonic_order}</span>
                      </div>
                    </div>
                  </Card>
                ))
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
