import {
  Activity,
  ArrowRight,
  BarChart3,
  Bot,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Server,
  ShieldCheck,
  UploadCloud,
  Wrench,
} from "lucide-react";
import type {
  AnalysisReport,
  CleaningReport,
  DatasetOverview,
  MLExperimentReport,
  NavSection,
  VerificationReport,
  WorkflowStateRecord,
  WorkspaceSummary,
} from "../types/dataset";
import { formatInteger, formatPercent, formatTimestamp } from "../utils/format";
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
  ErrorState,
  MetricDisplay,
  SectionHeader,
  SkeletonCards,
} from "./ui";

interface DashboardScreenProps {
  summary: WorkspaceSummary | null;
  loading: boolean;
  error: string | null;
  activeOverview: DatasetOverview | null;
  activeAnalysis: AnalysisReport | null;
  activeCleaning: CleaningReport | null;
  activeMlExperiment?: MLExperimentReport | null;
  activeVerification?: VerificationReport | null;
  activeWorkflow?: WorkflowStateRecord | null;
  onRetry: () => void;
  onNavigate: (section: NavSection) => void;
  onSelectDataset: (datasetId: string, targetSection?: NavSection) => void;
}

export function DashboardScreen({
  summary,
  loading,
  error,
  activeOverview,
  activeAnalysis,
  activeCleaning,
  activeMlExperiment = null,
  activeVerification = null,
  activeWorkflow = null,
  onRetry,
  onNavigate,
  onSelectDataset,
}: DashboardScreenProps) {
  if (loading && !summary) {
    return (
      <div className="mx-auto max-w-7xl space-y-6">
        <SkeletonCards count={4} />
      </div>
    );
  }

  if (error && !summary) {
    return (
      <div className="mx-auto max-w-4xl">
        <ErrorState title="Backend Summary Unavailable" message={error} onRetry={onRetry} />
      </div>
    );
  }

  const counts = summary?.counts;
  const recentDatasets = summary?.recent_datasets ?? [];
  const recentAnalyses = summary?.recent_analyses ?? [];
  const recentPreparations = summary?.recent_preparations ?? [];
  const recentVerifications = summary?.recent_verifications ?? [];
  const recentWorkflows = summary?.recent_workflows ?? [];
  const sys = summary?.system_info;

  const workflowSteps = [
    {
      label: "01 · Ingestion & Profiling",
      done: Boolean(activeOverview),
      detail: activeOverview
        ? `${activeOverview.dataset_name} (${formatInteger(activeOverview.row_count)} rows)`
        : "Upload or select a dataset in Data Library",
      action: () => onNavigate("datasets"),
    },
    {
      label: "02 · Statistical Analysis",
      done: Boolean(activeAnalysis),
      detail: activeAnalysis
        ? `${activeAnalysis.automated_insights.length} insight(s) · ${activeAnalysis.outlier_analysis.total_outliers_detected} outlier(s)`
        : activeOverview
          ? "Ready inside Analysis Studio"
          : "Requires active dataset",
      action: () => onNavigate("analysis"),
    },
    {
      label: "03 · Preparation Lab",
      done: Boolean(activeCleaning),
      detail: activeCleaning
        ? `${activeCleaning.operations_performed.length} op(s) · ${activeCleaning.missing_values_after} missing`
        : activeOverview
          ? "Stage reproducible cleaning rules"
          : "Requires active dataset",
      action: () => onNavigate("preparation"),
    },
    {
      label: "04 · Machine Learning",
      done: Boolean(activeMlExperiment),
      detail: activeMlExperiment
        ? `${activeMlExperiment.task_type} · Best: ${activeMlExperiment.comparison.best_model_name || "N/A"}`
        : activeOverview
          ? "Select target & train baselines"
          : "Requires active dataset",
      action: () => onNavigate("ml"),
    },
    {
      label: "05 · Evidence Vault",
      done: Boolean(activeVerification),
      detail: activeVerification
        ? `${activeVerification.overall_status} · ${activeVerification.passed_checks}/${activeVerification.total_checks} verified`
        : activeOverview
          ? "Recompute hashes & claims"
          : "Requires active dataset",
      action: () => onNavigate("verification"),
    },
    {
      label: "06 · AI Agent",
      done: Boolean(activeWorkflow),
      detail: activeWorkflow
        ? `${activeWorkflow.status} · ${activeWorkflow.progress_percentage}%`
        : activeOverview
          ? "Plan & run autonomous workflow"
          : "Requires active dataset",
      action: () => onNavigate("agent"),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      {/* Editorial Masthead */}
      <EditorialHeading
        eyebrow="VARIANALYST · EVIDENCE-VERIFIED PLATFORM"
        title="Intelligence, with evidence."
        subtitle="Transform raw datasets into reproducible statistical studies, audited ML baselines, and cryptographically fingerprinted analytical reports."
        badges={summary && <Badge variant="cyan" mono>v{summary.version}</Badge>}
        actions={
          <>
            <Button
              variant="primary"
              size="lg"
              icon={<UploadCloud className="h-4 w-4" />}
              onClick={() => onNavigate("datasets")}
            >
              Ingest Dataset
            </Button>
            <Button
              variant="cyan"
              size="lg"
              icon={<BarChart3 className="h-4 w-4" />}
              onClick={() => onNavigate("analysis")}
            >
              Start New Analysis
            </Button>
            {activeOverview && (
              <Button
                variant="secondary"
                size="lg"
                icon={<Bot className="h-4 w-4" />}
                onClick={() => onNavigate("agent")}
              >
                AI Agent
              </Button>
            )}
          </>
        }
      />

      {/* Editorial KPI Telemetry */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <MetricDisplay
          label="Total Datasets"
          value={counts ? formatInteger(counts.total_datasets) : "—"}
          sublabel="CSV & Excel library"
          icon={<Database className="h-4 w-4 text-[#9274D8]" />}
        />
        <MetricDisplay
          label="Completed Analyses"
          value={counts ? formatInteger(counts.completed_analyses) : "—"}
          sublabel="Statistical studies"
          icon={<BarChart3 className="h-4 w-4 text-[#91B9D9]" />}
        />
        <MetricDisplay
          label="Prepared Datasets"
          value={counts ? formatInteger(counts.prepared_datasets) : "—"}
          sublabel="Reproducible outputs"
          icon={<Wrench className="h-4 w-4 text-[#79B99B]" />}
        />
        <MetricDisplay
          label="Trained ML Models"
          value={
            counts?.available_ml_models !== null && counts?.available_ml_models !== undefined
              ? formatInteger(counts.available_ml_models)
              : "0"
          }
          sublabel={sys?.ml_status || "Serialized pipelines"}
          icon={<Cpu className="h-4 w-4 text-[#9274D8]" />}
        />
        <MetricDisplay
          label="Verification Reports"
          value={counts ? formatInteger(counts.verification_reports ?? 0) : "—"}
          sublabel="Audited runs"
          icon={<ShieldCheck className="h-4 w-4 text-[#79B99B]" />}
        />
        <MetricDisplay
          label="Agent Workflows"
          value={counts ? formatInteger(counts.agent_workflows ?? 0) : "—"}
          sublabel="Orchestrated traces"
          icon={<Bot className="h-4 w-4 text-[#91B9D9]" />}
        />
      </section>

      {/* Pipeline Provenance Track */}
      <Card interactive>
        <CardHeader>
          <div>
            <CardTitle>Analytical Pipeline Track</CardTitle>
            <CardDescription>
              {activeOverview
                ? `Active provenance trajectory for ${activeOverview.dataset_name}`
                : "Select or upload a dataset to track analytical progress end-to-end"}
            </CardDescription>
          </div>
          {activeOverview && (
            <Badge variant="cyan" mono>
              ID: {activeOverview.dataset_id.slice(0, 12)}
            </Badge>
          )}
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {workflowSteps.map((step) => (
              <button
                key={step.label}
                type="button"
                onClick={step.action}
                className={`flex flex-col justify-between rounded-xl border p-4 text-left transition ${
                  step.done
                    ? "border-[#79B99B]/35 bg-[#79B99B]/[0.07] hover:border-[#79B99B]/55"
                    : "va-border va-elevated hover:border-[#9274D8]/45"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#F0F0F2]">
                    {step.label}
                  </span>
                  {step.done ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#79B99B]" />
                  ) : (
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 va-text-muted" />
                  )}
                </div>
                <p className="mt-2.5 text-xs va-text-secondary">{step.detail}</p>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Recent Activity Matrix */}
      <div className="space-y-4">
        <SectionHeader
          title="Recent Research Activity"
          description="Live telemetry synchronized with stored datasets, analytical studies, audits, and agent workflows."
        />

        <div className="grid gap-6 lg:grid-cols-12">
          <Card interactive className="lg:col-span-6">
            <CardHeader>
              <div>
                <CardTitle>Recent Datasets</CardTitle>
                <CardDescription>Open any ingested file inside Data Library</CardDescription>
              </div>
              <Button size="sm" variant="ghost" onClick={() => onNavigate("datasets")}>
                Open Library
              </Button>
            </CardHeader>
            <CardContent>
              {recentDatasets.length === 0 ? (
                <EmptyState
                  title="No datasets uploaded"
                  description="Upload a CSV or Excel workbook in Data Library to inspect schema and quality."
                  actionLabel="Open Data Library"
                  onAction={() => onNavigate("datasets")}
                />
              ) : (
                <div className="space-y-2.5">
                  {recentDatasets.slice(0, 5).map((ds) => (
                    <button
                      key={ds.dataset_id}
                      type="button"
                      onClick={() => onSelectDataset(ds.dataset_id, "datasets")}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border va-border va-elevated px-4 py-3 text-left transition hover:border-[#9274D8]/45"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-semibold text-[#F0F0F2]">
                            {ds.dataset_name}
                          </span>
                          <Badge variant="slate" mono>
                            {ds.file_type}
                          </Badge>
                        </div>
                        <p className="mt-1 font-mono text-[11px] va-text-muted">
                          {formatInteger(ds.row_count)} rows · {ds.column_count} cols ·{" "}
                          {formatPercent(ds.total_missing_percentage)} missing
                        </p>
                      </div>
                      <Badge variant={ds.quality_score >= 80 ? "emerald" : "amber"} mono>
                        <ShieldCheck className="h-3 w-3" />
                        {ds.quality_score}/100
                      </Badge>
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card interactive className="lg:col-span-6">
            <CardHeader>
              <div>
                <CardTitle>Recent Statistical Analyses</CardTitle>
                <CardDescription>Autonomous statistical and correlation reports</CardDescription>
              </div>
              <Activity className="h-4 w-4 text-[#91B9D9]" />
            </CardHeader>
            <CardContent>
              {recentAnalyses.length === 0 ? (
                <EmptyState
                  title="No analyses completed yet"
                  description="Select a dataset and run Analysis Studio to generate correlations, outlier checks, and insights."
                  actionLabel="Open Analysis Studio"
                  onAction={() => onNavigate("analysis")}
                  icon={<BarChart3 className="h-5 w-5" />}
                />
              ) : (
                <div className="space-y-2.5">
                  {recentAnalyses.slice(0, 5).map((item) => (
                    <button
                      key={item.dataset_id}
                      type="button"
                      onClick={() => onSelectDataset(item.dataset_id, "analysis")}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border va-border va-elevated px-4 py-3 text-left transition hover:border-[#91B9D9]/45"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#F0F0F2]">
                          {item.dataset_name}
                        </p>
                        <p className="mt-1 flex items-center gap-1.5 font-mono text-[11px] va-text-muted">
                          <Clock className="h-3 w-3" />
                          {formatTimestamp(item.generated_at)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge variant="violet" mono>
                          {item.insights_count} insights
                        </Badge>
                        <Badge variant="cyan" mono>
                          {item.total_outliers_detected} outliers
                        </Badge>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <Card interactive className="lg:col-span-6">
            <CardHeader>
              <div>
                <CardTitle>Evidence Vault Audits</CardTitle>
                <CardDescription>Independent verification checks &amp; SHA-256 lineage</CardDescription>
              </div>
              <Button size="sm" variant="ghost" onClick={() => onNavigate("verification")}>
                Open Vault
              </Button>
            </CardHeader>
            <CardContent>
              {recentVerifications.length === 0 ? (
                <EmptyState
                  title="No verification audits run"
                  description="Verify dataset SHA-256 integrity, statistical checks, cleaning provenance, and ML leakage safety."
                  actionLabel="Open Evidence Vault"
                  onAction={() => onNavigate("verification")}
                  icon={<ShieldCheck className="h-5 w-5" />}
                />
              ) : (
                <div className="space-y-2.5">
                  {recentVerifications.slice(0, 4).map((ver) => (
                    <button
                      key={ver.verification_id}
                      type="button"
                      onClick={() => onSelectDataset(ver.dataset_id, "verification")}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border va-border va-elevated px-4 py-3 text-left transition hover:border-[#79B99B]/45"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#F0F0F2]">
                          {ver.dataset_name}
                        </p>
                        <p className="mt-1 font-mono text-[11px] va-text-muted">
                          {ver.passed_checks}/{ver.total_checks} passed · {ver.evidence_count} evidence
                        </p>
                      </div>
                      <Badge
                        variant={
                          ver.overall_status === "PASS"
                            ? "emerald"
                            : ver.overall_status === "WARNING"
                              ? "amber"
                              : "rose"
                        }
                        mono
                      >
                        {ver.overall_status}
                      </Badge>
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card interactive className="lg:col-span-6">
            <CardHeader>
              <div>
                <CardTitle>Autonomous AI Agent Workflows</CardTitle>
                <CardDescription>Deterministic tool plans &amp; execution traces</CardDescription>
              </div>
              <Button size="sm" variant="ghost" onClick={() => onNavigate("agent")}>
                Open Agent
              </Button>
            </CardHeader>
            <CardContent>
              {recentWorkflows.length === 0 ? (
                <EmptyState
                  title="No agent workflows executed"
                  description="Use the AI Agent workspace to inspect plans and orchestrate verified end-to-end pipelines."
                  actionLabel="Launch Agent"
                  onAction={() => onNavigate("agent")}
                  icon={<Bot className="h-5 w-5" />}
                />
              ) : (
                <div className="space-y-2.5">
                  {recentWorkflows.slice(0, 4).map((wf) => (
                    <button
                      key={wf.workflow_id}
                      type="button"
                      onClick={() => onSelectDataset(wf.dataset_id, "agent")}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border va-border va-elevated px-4 py-3 text-left transition hover:border-[#9274D8]/45"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#F0F0F2]">
                          {wf.user_instruction}
                        </p>
                        <p className="mt-1 font-mono text-[11px] va-text-muted">
                          {wf.steps_count} steps · {wf.progress_percentage}% · {formatTimestamp(wf.created_at)}
                        </p>
                      </div>
                      <Badge
                        variant={
                          wf.status === "completed"
                            ? "emerald"
                            : wf.status === "failed"
                              ? "rose"
                              : wf.status === "running"
                                ? "cyan"
                                : "amber"
                        }
                        mono
                      >
                        {wf.status}
                      </Badge>
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Recent Preparations & System Info */}
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader>
              <div>
                <CardTitle>Recent Preparation Lab Runs</CardTitle>
                <CardDescription>Audited cleaning transformations &amp; outputs</CardDescription>
              </div>
              <Wrench className="h-4 w-4 text-[#79B99B]" />
            </CardHeader>
            <CardContent>
              {recentPreparations.length === 0 ? (
                <p className="py-6 text-center text-xs va-text-muted">
                  No datasets have been cleaned yet. Visit Preparation Lab to configure transformations.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {recentPreparations.slice(0, 4).map((prep) => (
                    <button
                      key={prep.prepared_dataset_id}
                      type="button"
                      onClick={() => onSelectDataset(prep.original_dataset_id, "preparation")}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border va-border va-elevated px-4 py-3 text-left transition hover:border-[#79B99B]/45"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#F0F0F2]">
                          {prep.prepared_dataset_name}
                        </p>
                        <p className="mt-1 font-mono text-[11px] va-text-muted">
                          Rows {prep.rows_before}→{prep.rows_after} · Missing{" "}
                          {prep.missing_values_before}→{prep.missing_values_after}
                        </p>
                      </div>
                      <Badge variant="teal" mono>
                        {prep.operations_performed.length} ops
                      </Badge>
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader>
              <div>
                <CardTitle>System Specification</CardTitle>
                <CardDescription>Live backend constraints &amp; active modules</CardDescription>
              </div>
              <Server className="h-4 w-4 text-[#9274D8]" />
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex items-center justify-between rounded-xl border va-border va-elevated px-3.5 py-2.5">
                <span className="va-text-secondary">Supported Formats</span>
                <span className="font-mono text-[#F0F0F2]">
                  {sys?.supported_formats.join(", ") || ".csv, .xlsx"}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border va-border va-elevated px-3.5 py-2.5">
                <span className="va-text-secondary">Max Upload Size</span>
                <span className="font-mono text-[#F0F0F2]">{sys?.max_upload_mb ?? 25} MB</span>
              </div>
              <div className="flex items-center justify-between rounded-xl border va-border va-elevated px-3.5 py-2.5">
                <span className="va-text-secondary">High Missing Threshold</span>
                <span className="font-mono text-[#F0F0F2]">
                  {sys?.high_missing_threshold_pct ?? 20}%
                </span>
              </div>
              {sys?.active_phases && (
                <div className="rounded-xl border va-border va-elevated p-3.5">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] va-text-muted">
                    Verified Backend Capabilities
                  </p>
                  <ul className="mt-2 space-y-1.5 text-[11px] va-text-secondary">
                    {sys.active_phases.map((phase) => (
                      <li key={phase} className="flex items-center gap-2">
                        <CheckCircle2 className="h-3 w-3 shrink-0 text-[#79B99B]" />
                        <span>{phase}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
