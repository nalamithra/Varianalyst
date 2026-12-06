import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { ColumnProfile, DatasetProfile, InferredKind } from "../types/dataset";
import { formatBytes, formatInteger, formatPercent, formatStat } from "../utils/format";

interface ColumnExplorerScreenProps {
  profile: DatasetProfile;
}

const KIND_FILTERS: { value: "all" | InferredKind; label: string }[] = [
  { value: "all", label: "All" },
  { value: "numeric", label: "Numeric" },
  { value: "categorical", label: "Categorical" },
  { value: "boolean", label: "Boolean" },
  { value: "datetime", label: "Datetime" },
  { value: "text", label: "Text" },
];

export function ColumnExplorerScreen({ profile }: ColumnExplorerScreenProps) {
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | InferredKind>("all");
  const [selectedColumnName, setSelectedColumnName] = useState<string>(
    profile.columns[0]?.name || ""
  );

  const filteredColumns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profile.columns.filter((col) => {
      const matchesKind = kindFilter === "all" || col.inferred_kind === kindFilter;
      const matchesSearch =
        !q || col.name.toLowerCase().includes(q) || col.dtype.toLowerCase().includes(q);
      return matchesKind && matchesSearch;
    });
  }, [profile.columns, search, kindFilter]);

  useEffect(() => {
    if (
      filteredColumns.length > 0 &&
      !filteredColumns.some((col) => col.name === selectedColumnName)
    ) {
      setSelectedColumnName(filteredColumns[0].name);
    }
  }, [filteredColumns, selectedColumnName]);

  const activeColumn: ColumnProfile | undefined =
    filteredColumns.find((col) => col.name === selectedColumnName) || filteredColumns[0];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Filter Toolbar */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border va-surface va-border p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 va-text-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter columns by name or dtype..."
            aria-label="Filter columns"
            className="w-full rounded-lg border va-border va-elevated py-2 pl-9 pr-3 text-xs text-[var(--va-text)] placeholder:text-[var(--va-text-muted)] focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {KIND_FILTERS.map((filter) => (
            <button
              key={filter.value}
              type="button"
              onClick={() => setKindFilter(filter.value)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                kindFilter === filter.value
                  ? "bg-indigo-600 text-white"
                  : "va-elevated va-text-secondary hover:text-[var(--va-text)]"
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </section>

      {/* Master-Detail Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Column Inventory */}
        <section className="overflow-hidden rounded-2xl border va-surface va-border lg:col-span-7">
          <div className="border-b va-border px-5 py-3.5">
            <h3 className="text-sm font-semibold">
              Columns ({filteredColumns.length} of {profile.column_count})
            </h3>
          </div>

          {filteredColumns.length === 0 ? (
            <div className="px-5 py-12 text-center text-xs va-text-muted">
              No columns match the current filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b va-border va-elevated va-text-muted">
                    <th className="px-4 py-2.5 font-medium">Column</th>
                    <th className="px-4 py-2.5 font-medium">Type</th>
                    <th className="px-4 py-2.5 font-medium text-right">Missing</th>
                    <th className="px-4 py-2.5 font-medium text-right">Unique</th>
                  </tr>
                </thead>
                <tbody className="divide-y va-border">
                  {filteredColumns.map((col) => {
                    const isSelected = activeColumn?.name === col.name;
                    return (
                      <tr
                        key={col.name}
                        onClick={() => setSelectedColumnName(col.name)}
                        className={`cursor-pointer transition ${
                          isSelected ? "bg-indigo-500/12" : "hover:bg-white/[0.025]"
                        }`}
                      >
                        <td className="px-4 py-3 font-medium">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                isSelected ? "bg-indigo-400" : "bg-transparent"
                              }`}
                            />
                            <span className="truncate">{col.name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] va-text-secondary">
                          {col.inferred_kind}{" "}
                          <span className="va-text-muted">({col.dtype})</span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono">
                          <span
                            className={
                              col.missing_count > 0 ? "text-amber-300" : "va-text-secondary"
                            }
                          >
                            {formatInteger(col.missing_count)} ({formatPercent(col.missing_percentage)})
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono va-text-secondary">
                          {formatInteger(col.unique_count)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Column Detail Inspector */}
        <section className="rounded-2xl border va-surface va-border p-5 lg:col-span-5">
          {!activeColumn ? (
            <div className="py-12 text-center text-xs va-text-muted">
              Select a column to inspect its statistics.
            </div>
          ) : (
            <div className="space-y-5">
              <div className="border-b va-border pb-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="truncate text-base font-semibold">{activeColumn.name}</h3>
                  <span className="rounded bg-indigo-500/15 px-2 py-0.5 font-mono text-[11px] text-indigo-300">
                    {activeColumn.inferred_kind}
                  </span>
                </div>
                <p className="mt-1 font-mono text-xs va-text-muted">
                  Pandas dtype: {activeColumn.dtype} · Memory:{" "}
                  {formatBytes(activeColumn.memory_usage_bytes)}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border va-border va-elevated p-3">
                  <p className="text-[11px] va-text-muted">Non-Null</p>
                  <p className="mt-1 font-mono text-sm font-semibold">
                    {formatInteger(activeColumn.non_null_count)}
                  </p>
                </div>
                <div className="rounded-xl border va-border va-elevated p-3">
                  <p className="text-[11px] va-text-muted">Missing</p>
                  <p className="mt-1 font-mono text-sm font-semibold">
                    {formatInteger(activeColumn.missing_count)}
                  </p>
                </div>
                <div className="rounded-xl border va-border va-elevated p-3">
                  <p className="text-[11px] va-text-muted">Unique</p>
                  <p className="mt-1 font-mono text-sm font-semibold">
                    {formatInteger(activeColumn.unique_count)}
                  </p>
                </div>
              </div>

              {/* Numeric Statistics */}
              {activeColumn.numeric_stats && (
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider va-text-muted">
                    Numerical Summary
                  </h4>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    {[
                      ["Min", formatStat(activeColumn.numeric_stats.min)],
                      ["Max", formatStat(activeColumn.numeric_stats.max)],
                      ["Mean", formatStat(activeColumn.numeric_stats.mean)],
                      ["Median", formatStat(activeColumn.numeric_stats.median)],
                      ["Std Dev", formatStat(activeColumn.numeric_stats.std)],
                      ["Q25 / Q75", `${formatStat(activeColumn.numeric_stats.q25)} / ${formatStat(activeColumn.numeric_stats.q75)}`],
                      ["Zeros", formatInteger(activeColumn.numeric_stats.zeros_count)],
                      ["Negatives", formatInteger(activeColumn.numeric_stats.negative_count)],
                    ].map(([label, val]) => (
                      <div
                        key={label}
                        className="flex items-center justify-between rounded-lg border va-border va-elevated px-3 py-2"
                      >
                        <span className="va-text-secondary">{label}</span>
                        <span className="font-mono font-medium">{val}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Datetime Range */}
              {activeColumn.datetime_stats && (
                <div className="space-y-2.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wider va-text-muted">
                    Temporal Range
                  </h4>
                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between rounded-lg border va-border va-elevated px-3 py-2">
                      <span className="va-text-secondary">Earliest</span>
                      <span className="font-mono">{activeColumn.datetime_stats.min || "—"}</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg border va-border va-elevated px-3 py-2">
                      <span className="va-text-secondary">Latest</span>
                      <span className="font-mono">{activeColumn.datetime_stats.max || "—"}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Categorical / Top Values */}
              {activeColumn.categorical_stats && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold uppercase tracking-wider va-text-muted">
                      Top Observed Values
                    </h4>
                    {activeColumn.categorical_stats.avg_length !== null && (
                      <span className="font-mono text-[11px] va-text-muted">
                        Avg length: {activeColumn.categorical_stats.avg_length}
                      </span>
                    )}
                  </div>

                  {activeColumn.categorical_stats.top_values.length === 0 ? (
                    <p className="text-xs va-text-muted">No non-null values observed.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {activeColumn.categorical_stats.top_values.map((item, idx) => (
                        <div key={`${String(item.value)}-${idx}`} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="max-w-[200px] truncate font-mono">
                              {String(item.value)}
                            </span>
                            <span className="font-mono va-text-secondary">
                              {formatInteger(item.count)} ({formatPercent(item.percentage)})
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full rounded-full bg-indigo-500"
                              style={{ width: `${Math.min(100, Math.max(2, item.percentage))}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
