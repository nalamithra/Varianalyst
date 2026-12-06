import { useState } from "react";
import { Download, Eye, FileText, Settings } from "lucide-react";
import {
  API_BASE_URL,
  getMlModelDownloadUrl,
  getPreparedDownloadUrl,
} from "../api/client";
import type {
  AnalysisReport,
  CleaningReport,
  DatasetOverview,
  DatasetProfile,
  DatasetQuality,
  MLExperimentReport,
  VerificationReport,
  WorkflowStateRecord,
  WorkspaceSummary,
} from "../types/dataset";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EditorialHeading,
  EmptyState,
  Modal,
  SelectInput,
} from "./ui";

function downloadJsonFile(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

/* ---------------- Reports ---------------- */

interface ReportArtifact {
  title: string;
  phase: string;
  available: boolean;
  filename: string;
  data: unknown;
  description: string;
}

export function ReportsScreen({
  overview,
  profile,
  quality,
  analysis,
  cleaningReport,
  mlExperiment,
  verificationReport,
  workflowReport,
  onGoToDatasets,
}: {
  overview: DatasetOverview | null;
  profile: DatasetProfile | null;
  quality: DatasetQuality | null;
  analysis: AnalysisReport | null;
  cleaningReport: CleaningReport | null;
  mlExperiment: MLExperimentReport | null;
  verificationReport: VerificationReport | null;
  workflowReport: WorkflowStateRecord | null;
  onGoToDatasets: () => void;
}) {
  const [previewArtifact, setPreviewArtifact] = useState<ReportArtifact | null>(null);

  if (!overview) {
    return (
      <EmptyState
        title="No active dataset reports"
        description="Upload or select a dataset first to inspect and export its JSON reports, prepared datasets, and trained model artifacts."
        actionLabel="Go to Datasets"
        onAction={onGoToDatasets}
        icon={<FileText className="h-5 w-5" />}
      />
    );
  }

  const baseName = overview.dataset_name.replace(/\.[^.]+$/, "");

  const artifacts: ReportArtifact[] = [
    {
      title: "Dataset Profile Report",
      phase: "Phase 2",
      available: Boolean(profile),
      filename: `${baseName}_profile.json`,
      data: profile,
      description: "Column dtypes, missing counts, unique counts, and descriptive stats.",
    },
    {
      title: "Data Quality Audit Report",
      phase: "Phase 2",
      available: Boolean(quality),
      filename: `${baseName}_quality.json`,
      data: quality,
      description: "Verified defects, missing-value breakdown, and advisory type hints.",
    },
    {
      title: "Autonomous Analysis Report",
      phase: "Phase 3",
      available: Boolean(analysis),
      filename: `${baseName}_analysis.json`,
      data: analysis,
      description: "Numerical/categorical distributions, correlations, outliers, dates, insights.",
    },
    {
      title: "Data Cleaning & Preparation Report",
      phase: "Phase 4",
      available: Boolean(cleaningReport),
      filename: `${baseName}_cleaning_report.json`,
      data: cleaningReport,
      description: "Operations performed, fitted scalers, before/after diff, and history.",
    },
    {
      title: "Machine Learning Experiment Report",
      phase: "Phase 5",
      available: Boolean(mlExperiment),
      filename: `${baseName}_ml_experiment.json`,
      data: mlExperiment,
      description: "Task detection, split configuration, model leaderboard, CV scores, and feature importance.",
    },
    {
      title: "Evidence Verification Report",
      phase: "Phase 6",
      available: Boolean(verificationReport),
      filename: `${baseName}_verification_report.json`,
      data: verificationReport,
      description: "SHA-256 dataset fingerprints, independent verification checks, and evidence registry.",
    },
    {
      title: "AI Agent Workflow Report",
      phase: "Phase 7",
      available: Boolean(workflowReport),
      filename: `${baseName}_agent_workflow.json`,
      data: workflowReport,
      description: "Execution plan, step trace, structured logs, and aggregated verified results.",
    },
  ];

  const readyCount = artifacts.filter((a) => a.available).length;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <EditorialHeading
        eyebrow="REPORTS CENTER"
        title="Exportable Reports & Artifacts"
        subtitle={`Inspect, preview, and export verified analytical reports and serialized pipelines for ${overview.dataset_name}.`}
        badges={
          <Badge variant="violet" mono>
            {readyCount} / {artifacts.length} Reports Ready
          </Badge>
        }
      />

      <div className="grid gap-4 md:grid-cols-2">
        {artifacts.map((art) => (
          <Card key={art.title}>
            <CardHeader>
              <div>
                <div className="flex items-center gap-2">
                  <Badge variant="cyan">{art.phase}</Badge>
                  <CardTitle>{art.title}</CardTitle>
                </div>
                <CardDescription className="mt-1">{art.description}</CardDescription>
              </div>
              <Badge variant={art.available ? "emerald" : "slate"} mono>
                {art.available ? "Ready" : "Not generated"}
              </Badge>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={!art.available}
                icon={<Eye className="h-3.5 w-3.5" />}
                onClick={() => setPreviewArtifact(art)}
              >
                Preview JSON
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={!art.available}
                icon={<Download className="h-3.5 w-3.5" />}
                onClick={() => downloadJsonFile(art.filename, art.data)}
              >
                Export JSON
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Direct Binary / File Downloads */}
      {(cleaningReport || mlExperiment) && (
        <div className="grid gap-4 md:grid-cols-2">
          {cleaningReport && (
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    Prepared Dataset ({cleaningReport.prepared_dataset_name})
                  </h3>
                  <p className="mt-0.5 text-xs va-text-secondary">
                    Download cleaned dataset directly from the backend.
                  </p>
                </div>
                <a
                  href={getPreparedDownloadUrl(
                    overview.dataset_id,
                    cleaningReport.prepared_dataset_id
                  )}
                  download
                  className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-violet-500"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download {cleaningReport.output_format.toUpperCase()}
                </a>
              </div>
            </Card>
          )}

          {mlExperiment && mlExperiment.comparison.best_model_name && (
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    Best Trained Model ({mlExperiment.comparison.best_model_name})
                  </h3>
                  <p className="mt-0.5 text-xs va-text-secondary">
                    Download serialized scikit-learn `.joblib` pipeline.
                  </p>
                </div>
                <a
                  href={getMlModelDownloadUrl(
                    overview.dataset_id,
                    mlExperiment.comparison.best_model_name,
                    mlExperiment.experiment_id
                  )}
                  download
                  className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-teal-500"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .joblib
                </a>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Report Preview Modal */}
      <Modal
        open={Boolean(previewArtifact)}
        onClose={() => setPreviewArtifact(null)}
        title={previewArtifact?.title || "Report Preview"}
        subtitle={previewArtifact ? `${previewArtifact.phase} · ${previewArtifact.filename}` : undefined}
        maxWidthClass="max-w-3xl"
      >
        {previewArtifact && (
          <div className="space-y-4">
            <pre className="max-h-[55vh] overflow-auto rounded-xl border va-border bg-[#04070e] p-4 font-mono text-[11px] text-slate-200">
              {JSON.stringify(previewArtifact.data, null, 2)}
            </pre>
            <div className="flex justify-end gap-2 border-t va-border pt-3">
              <Button variant="ghost" onClick={() => setPreviewArtifact(null)}>
                Close
              </Button>
              <Button
                variant="primary"
                icon={<Download className="h-3.5 w-3.5" />}
                onClick={() => downloadJsonFile(previewArtifact.filename, previewArtifact.data)}
              >
                Download JSON
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ---------------- Settings ---------------- */

export function SettingsScreen({
  summary,
  pageSize,
  onChangePageSize,
}: {
  summary: WorkspaceSummary | null;
  pageSize: number;
  onChangePageSize: (size: number) => void;
}) {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <EditorialHeading
        eyebrow="SETTINGS"
        title="Workspace Preferences & Environment"
        subtitle="Configure display preferences and inspect live FastAPI backend runtime limits."
        badges={<Settings className="h-4 w-4 text-[#9274D8]" />}
      />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Display Preferences</CardTitle>
            <CardDescription>Saved locally in your browser</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="max-w-xs">
          <SelectInput
            label="Default Table Preview Page Size"
            value={pageSize}
            onChange={(e) => onChangePageSize(Number(e.target.value))}
          >
            {[10, 15, 25, 50].map((size) => (
              <option key={size} value={size}>
                {size} rows per page
              </option>
            ))}
          </SelectInput>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Backend Configuration</CardTitle>
            <CardDescription>Live values from FastAPI environment</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-2.5 text-xs">
          <div className="flex items-center justify-between rounded-xl border va-border va-elevated px-4 py-2.5">
            <span className="va-text-secondary">Configured API Base URL</span>
            <span className="font-mono text-cyan-300">
              {API_BASE_URL || `${window.location.origin} (proxied to http://127.0.0.1:8000)`}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-xl border va-border va-elevated px-4 py-2.5">
            <span className="va-text-secondary">Backend Version</span>
            <span className="font-mono text-slate-200">{summary?.version ?? "—"}</span>
          </div>
          <div className="flex items-center justify-between rounded-xl border va-border va-elevated px-4 py-2.5">
            <span className="va-text-secondary">Max Upload Size Limit</span>
            <span className="font-mono text-slate-200">
              {summary?.system_info.max_upload_mb ?? "—"} MB
            </span>
          </div>
          <div className="flex items-center justify-between rounded-xl border va-border va-elevated px-4 py-2.5">
            <span className="va-text-secondary">High / Critical Missing Thresholds</span>
            <span className="font-mono text-slate-200">
              {summary
                ? `${summary.system_info.high_missing_threshold_pct}% / ${summary.system_info.critical_missing_threshold_pct}%`
                : "—"}
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
