import { useMemo, useState } from "react";
import { Play, Sparkles } from "lucide-react";
import type { AnalysisReport, DatasetOverview } from "../types/dataset";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, TextInput } from "./ui";

interface InsightsScreenProps {
  overview: DatasetOverview | null;
  report: AnalysisReport | null;
  running: boolean;
  onRunAnalysis: () => void;
  onGoToDatasets: () => void;
}

export function InsightsScreen({
  overview,
  report,
  running,
  onRunAnalysis,
  onGoToDatasets,
}: InsightsScreenProps) {
  const [importanceFilter, setImportanceFilter] = useState<"all" | "high" | "medium" | "info">("all");
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const insights = report?.automated_insights ?? [];
    const q = search.trim().toLowerCase();
    return insights.filter((item) => {
      const matchImp = importanceFilter === "all" || item.importance === importanceFilter;
      const matchText =
        !q ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.columns.some((c) => c.toLowerCase().includes(q));
      return matchImp && matchText;
    });
  }, [report, importanceFilter, search]);

  if (!overview) {
    return (
      <EmptyState
        title="No active dataset selected"
        description="Select or upload a dataset first to inspect evidence-verified insights."
        actionLabel="Go to Datasets"
        onAction={onGoToDatasets}
        icon={<Sparkles className="h-5 w-5" />}
      />
    );
  }

  if (!report) {
    return (
      <EmptyState
        title="Autonomous insights require analysis"
        description={`Run the Phase 3 analysis engine on "${overview.dataset_name}" to extract statistically verified insights.`}
        actionLabel={running ? "Running..." : "Run Autonomous Analysis"}
        onAction={onRunAnalysis}
        icon={<Sparkles className="h-5 w-5" />}
      />
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Card className="p-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-lg font-semibold text-slate-100">Evidence-Verified Insights</h1>
            <p className="mt-0.5 text-xs va-text-secondary">
              {report.automated_insights.length} statistically derived findings for{" "}
              <span className="font-mono text-cyan-300">{overview.dataset_name}</span>
            </p>
          </div>
          <Button
            variant="secondary"
            loading={running}
            icon={<Play className="h-3.5 w-3.5" />}
            onClick={onRunAnalysis}
          >
            Refresh Insights
          </Button>
        </div>

        <div className="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="w-full sm:max-w-xs">
            <TextInput
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search insights or columns..."
              aria-label="Search insights"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(["all", "high", "medium", "info"] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setImportanceFilter(lvl)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                  importanceFilter === lvl
                    ? "bg-violet-600 text-white"
                    : "va-elevated va-text-secondary hover:text-white"
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card className="p-10 text-center text-xs va-text-muted">
          No insights match the selected filter.
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((item) => (
            <Card key={item.id}>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      item.importance === "high"
                        ? "rose"
                        : item.importance === "medium"
                          ? "amber"
                          : "cyan"
                    }
                    mono
                  >
                    {item.importance}
                  </Badge>
                  <CardTitle className="text-xs font-mono uppercase">{item.category}</CardTitle>
                </div>
                <Badge variant="violet" mono>
                  {item.method}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-xs leading-relaxed text-slate-100">{item.description}</p>
                <div className="flex flex-wrap gap-1.5">
                  {item.columns.map((col) => (
                    <Badge key={col} variant="teal" mono>
                      col: {col}
                    </Badge>
                  ))}
                </div>
                <div className="rounded-xl border va-border va-elevated p-3 font-mono text-[11px] va-text-secondary">
                  {item.supporting_evidence}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
