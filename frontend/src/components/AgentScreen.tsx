import { useEffect, useState } from "react";
import {
  Activity,
  Bot,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileCheck2,
  History,
  ListChecks,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Square,
  Terminal,
  Wrench,
  XCircle,
} from "lucide-react";
import type {
  AgentPlanRequestPayload,
  AgentToolsResponse,
  DatasetOverview,
  DatasetProfile,
  MLTaskChoice,
  StepExecutionStatus,
  WorkflowListResponse,
  WorkflowPlan,
  WorkflowRunStatus,
  WorkflowStateRecord,
} from "../types/dataset";
import { formatTimestamp } from "../utils/format";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CheckboxControl,
  EditorialHeading,
  EmptyState,
  ErrorState,
  Modal,
  SelectInput,
  SkeletonCards,
  Tabs,
  TextInput,
  type TabItem,
} from "./ui";

interface AgentScreenProps {
  overview: DatasetOverview | null;
  profile: DatasetProfile | null;
  tools: AgentToolsResponse | null;
  plan: WorkflowPlan | null;
  workflows: WorkflowListResponse | null;
  activeWorkflow: WorkflowStateRecord | null;
  loading: boolean;
  planning: boolean;
  running: boolean;
  error: string | null;
  onPlan: (payload: AgentPlanRequestPayload) => Promise<void>;
  onRun: (payload: AgentPlanRequestPayload, existingWorkflowId?: string | null) => Promise<void>;
  onCancelWorkflow: (workflowId: string) => Promise<void>;
  onSelectWorkflow: (workflowId: string) => Promise<void>;
  onRefresh: () => void;
  onGoToDatasets: () => void;
}

type AgentTab = "plan" | "execution" | "results" | "history";

const INSTRUCTION_PRESETS = [
  {
    label: "Explore & Verify",
    instruction: "Inspect dataset profile, run statistical analysis, summarize key insights, and verify all evidence.",
    authorizeCleaning: false,
    authorizeMl: false,
  },
  {
    label: "Clean & Verify",
    instruction: "Analyze dataset quality, apply recommended safe data preparation, and verify lineage and statistics.",
    authorizeCleaning: true,
    authorizeMl: false,
  },
  {
    label: "End-to-End Pipeline",
    instruction: "Analyze the dataset, prepare features, train baseline ML models for the selected target, and run verification.",
    authorizeCleaning: true,
    authorizeMl: true,
  },
];

function workflowStatusVariant(
  status: WorkflowRunStatus
): "emerald" | "amber" | "rose" | "cyan" | "violet" | "slate" {
  if (status === "completed") return "emerald";
  if (status === "running") return "cyan";
  if (status === "failed") return "rose";
  if (status === "cancelled" || status === "partial") return "amber";
  return "violet";
}

function stepStatusVariant(
  status: StepExecutionStatus
): "emerald" | "amber" | "rose" | "cyan" | "slate" {
  if (status === "completed") return "emerald";
  if (status === "running") return "cyan";
  if (status === "failed") return "rose";
  if (status === "skipped" || status === "cancelled") return "amber";
  return "slate";
}

export function AgentScreen({
  overview,
  profile,
  tools,
  plan,
  workflows,
  activeWorkflow,
  loading,
  planning,
  running,
  error,
  onPlan,
  onRun,
  onCancelWorkflow,
  onSelectWorkflow,
  onRefresh,
  onGoToDatasets,
}: AgentScreenProps) {
  const [activeTab, setActiveTab] = useState<AgentTab>("plan");
  const [instruction, setInstruction] = useState(
    "Analyze the dataset, highlight statistical insights, and run evidence verification."
  );
  const [targetColumn, setTargetColumn] = useState("");
  const [taskType, setTaskType] = useState<MLTaskChoice>("auto");
  const [authorizeCleaning, setAuthorizeCleaning] = useState(false);
  const [authorizeMl, setAuthorizeMl] = useState(false);
  const [maxRetries, setMaxRetries] = useState("1");
  const [toolsModalOpen, setToolsModalOpen] = useState(false);

  // Sync default tab when workflow completes or gets selected
  useEffect(() => {
    if (activeWorkflow) {
      setActiveTab(activeWorkflow.results ? "results" : "execution");
    }
  }, [activeWorkflow?.workflow_id]);

  // Poll active workflow state automatically if it is running
  useEffect(() => {
    if (!activeWorkflow || activeWorkflow.status !== "running") return;
    const handle = window.setInterval(() => {
      void onSelectWorkflow(activeWorkflow.workflow_id);
    }, 1500);
    return () => window.clearInterval(handle);
  }, [activeWorkflow?.workflow_id, activeWorkflow?.status, onSelectWorkflow]);

  if (!overview) {
    return (
      <div className="mx-auto max-w-4xl">
        <EmptyState
          title="No dataset selected for AI Agent"
          description="Upload or select a dataset first so the autonomous orchestration engine can interpret your goal, plan safe tool steps, and execute verified analytics."
          actionLabel="Go to Datasets"
          onAction={onGoToDatasets}
          icon={<Bot className="h-6 w-6" />}
        />
      </div>
    );
  }

  if (loading && !workflows && !plan && !activeWorkflow) {
    return (
      <div className="mx-auto max-w-7xl space-y-6">
        <SkeletonCards count={4} />
      </div>
    );
  }

  const columns = profile?.columns.map((c) => c.name) ?? [];

  function buildPayload(): AgentPlanRequestPayload {
    return {
      instruction: instruction.trim(),
      target_column: targetColumn || null,
      task_type: taskType,
      authorize_cleaning: authorizeCleaning,
      authorize_ml: authorizeMl,
      max_retries: Math.min(3, Math.max(0, Math.floor(Number(maxRetries) || 1))),
    };
  }

  async function handleGeneratePlan() {
    if (instruction.trim().length < 2) return;
    await onPlan(buildPayload());
    setActiveTab("plan");
  }

  async function handleRunWorkflow() {
    if (instruction.trim().length < 2) return;
    const reuseId =
      plan && plan.user_instruction === instruction.trim() && plan.dataset_id === overview?.dataset_id
        ? plan.workflow_id
        : null;
    setActiveTab("execution");
    await onRun(buildPayload(), reuseId);
    setActiveTab("results");
  }

  const shownPlan = activeWorkflow?.plan ?? plan;
  const aggResults = activeWorkflow?.results ?? null;

  const tabItems: TabItem<AgentTab>[] = [
    {
      id: "plan",
      label: "Execution Plan",
      icon: <ListChecks className="h-3.5 w-3.5" />,
      badge: shownPlan?.steps.length,
    },
    {
      id: "execution",
      label: "Execution & Logs",
      icon: <Terminal className="h-3.5 w-3.5" />,
      badge: activeWorkflow?.steps.length,
    },
    {
      id: "results",
      label: "Unified Results",
      icon: <FileCheck2 className="h-3.5 w-3.5" />,
      badge: aggResults?.completed_steps.length,
    },
    {
      id: "history",
      label: "Workflow History",
      icon: <History className="h-3.5 w-3.5" />,
      badge: workflows?.count,
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Editorial Agent Workspace Header */}
      <EditorialHeading
        eyebrow="AI AGENT WORKSPACE"
        title="Autonomous Analytics Workflow Orchestrator"
        subtitle="Describe your analytical goal in natural language, review deterministic execution plans and governance gates before execution, and inspect verified step traces."
        badges={
          <>
            <Badge variant="cyan" mono>
              {overview.dataset_name}
            </Badge>
            {activeWorkflow && (
              <Badge variant={workflowStatusVariant(activeWorkflow.status)} mono>
                {activeWorkflow.status} ({activeWorkflow.progress_percentage}%)
              </Badge>
            )}
          </>
        }
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              icon={<Wrench className="h-3.5 w-3.5" />}
              onClick={() => setToolsModalOpen(true)}
            >
              Registered Tools ({tools?.tools_count ?? 0})
            </Button>
            <Button
              variant="secondary"
              size="sm"
              loading={loading}
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={onRefresh}
            >
              Refresh
            </Button>
          </>
        }
      />

      {error && <ErrorState title="AI Agent Error" message={error} onRetry={onRefresh} />}

      {/* Instruction Composer & Governance Controls */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Workflow Instruction &amp; Authorization</CardTitle>
            <CardDescription>
              Describe your analytics goal in natural language, review permissions, then plan or run
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {INSTRUCTION_PRESETS.map((preset) => (
              <Button
                key={preset.label}
                size="sm"
                variant="ghost"
                onClick={() => {
                  setInstruction(preset.instruction);
                  setAuthorizeCleaning(preset.authorizeCleaning);
                  setAuthorizeMl(preset.authorizeMl);
                }}
              >
                {preset.label}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="agent-instruction-input"
              className="block text-xs font-medium text-slate-200"
            >
              Natural-Language Instruction
            </label>
            <textarea
              id="agent-instruction-input"
              rows={3}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="e.g. Analyze the dataset, clean missing values safely, train baseline ML models for target column X, and verify evidence."
              className="w-full rounded-xl border va-border va-elevated px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div className="grid gap-4 md:grid-cols-4">
            <SelectInput
              label="Target Column (Optional / Required for ML)"
              value={targetColumn}
              onChange={(e) => setTargetColumn(e.target.value)}
            >
              <option value="">None selected (no supervised ML)</option>
              {columns.map((col) => (
                <option key={col} value={col}>
                  {col}
                </option>
              ))}
            </SelectInput>

            <SelectInput
              label="ML Task Override"
              value={taskType}
              onChange={(e) => setTaskType(e.target.value as MLTaskChoice)}
            >
              <option value="auto">Auto-detect task</option>
              <option value="classification">Classification</option>
              <option value="regression">Regression</option>
            </SelectInput>

            <TextInput
              label="Max Retries per Step (0–3)"
              type="number"
              min="0"
              max="3"
              value={maxRetries}
              onChange={(e) => setMaxRetries(e.target.value)}
            />

            <div className="flex flex-col justify-end gap-2">
              <CheckboxControl
                checked={authorizeCleaning}
                onChange={setAuthorizeCleaning}
                label="Authorize Data Cleaning"
              />
              <CheckboxControl
                checked={authorizeMl}
                onChange={setAuthorizeMl}
                label="Authorize ML Training"
              />
            </div>
          </div>

          {authorizeMl && !targetColumn && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-300" />
              <span>
                ML training authorization is enabled, but no target column is selected. Select a
                target column above before planning ML steps.
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t va-border pt-4">
            <span className="text-xs va-text-muted">
              Only registered sandboxed analytics tools can execute; raw code execution is blocked.
            </span>
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant="secondary"
                loading={planning}
                disabled={instruction.trim().length < 2 || running}
                icon={<ClipboardList className="h-3.5 w-3.5" />}
                onClick={() => void handleGeneratePlan()}
              >
                {planning ? "Planning..." : "Generate Execution Plan"}
              </Button>
              <Button
                variant="primary"
                loading={running}
                disabled={instruction.trim().length < 2 || planning}
                icon={<Play className="h-3.5 w-3.5" />}
                onClick={() => void handleRunWorkflow()}
              >
                {running ? "Executing Workflow..." : "Start Autonomous Workflow"}
              </Button>
              {activeWorkflow && activeWorkflow.status === "running" && (
                <Button
                  variant="danger"
                  icon={<Square className="h-3.5 w-3.5" />}
                  onClick={() => void onCancelWorkflow(activeWorkflow.workflow_id)}
                >
                  Cancel Workflow
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Active Progress Bar when workflow exists */}
      {activeWorkflow && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-cyan-400" />
              <span className="font-mono text-slate-100">
                Workflow {activeWorkflow.workflow_id.slice(0, 12)}
              </span>
              <Badge variant={workflowStatusVariant(activeWorkflow.status)} mono>
                {activeWorkflow.status}
              </Badge>
            </div>
            <span className="font-mono text-cyan-300">{activeWorkflow.progress_percentage}%</span>
          </div>
          <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-violet-500 via-cyan-400 to-teal-400 transition-all duration-300"
              style={{ width: `${activeWorkflow.progress_percentage}%` }}
            />
          </div>
        </Card>
      )}

      <Tabs items={tabItems} activeId={activeTab} onChange={setActiveTab} />

      {/* TAB 1: Plan Preview */}
      {activeTab === "plan" && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Planned Execution Steps</CardTitle>
              <CardDescription>
                {shownPlan
                  ? `Deterministic plan (${shownPlan.planning_mode}) · Intents: ${shownPlan.detected_intents.join(", ")}`
                  : "Click Generate Execution Plan to inspect steps before executing"}
              </CardDescription>
            </div>
            {shownPlan && (
              <Badge variant="violet" mono>
                {shownPlan.workflow_id.slice(0, 10)}
              </Badge>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            {!shownPlan ? (
              <EmptyState
                title="No execution plan generated yet"
                description="Review your instruction above and click Generate Execution Plan to inspect step order, dependencies, parameters, and risk notes."
                actionLabel="Generate Execution Plan"
                onAction={() => void handleGeneratePlan()}
                icon={<Sparkles className="h-6 w-6" />}
              />
            ) : (
              <>
                {shownPlan.risks_and_limitations.length > 0 && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-3.5 text-xs text-amber-100">
                    <p className="font-semibold text-amber-200">Plan Risks &amp; Governance Notes</p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-5 text-amber-100/80">
                      {shownPlan.risks_and_limitations.map((risk, idx) => (
                        <li key={idx}>{risk}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="space-y-3">
                  {shownPlan.steps.map((step, index) => (
                    <div
                      key={step.step_id}
                      className="rounded-xl border va-border va-elevated p-4 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="violet" mono>
                            #{index + 1} {step.step_id}
                          </Badge>
                          <Badge variant="cyan" mono>
                            {step.tool_name}
                          </Badge>
                          {step.retryable && <Badge variant="slate">Retryable</Badge>}
                        </div>
                        {step.depends_on.length > 0 && (
                          <span className="font-mono text-[11px] va-text-muted">
                            Depends on: {step.depends_on.join(", ")}
                          </span>
                        )}
                      </div>
                      <p className="mt-2 font-medium text-slate-100">{step.description}</p>
                      <p className="mt-1 va-text-secondary">Expected: {step.expected_output}</p>
                      {Object.keys(step.parameters).length > 0 && (
                        <pre className="mt-2 overflow-x-auto rounded-lg border va-border bg-[#04070e] p-2.5 font-mono text-[11px] text-slate-300">
                          {JSON.stringify(step.parameters, null, 2)}
                        </pre>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 2: Execution & Logs */}
      {activeTab === "execution" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader>
              <div>
                <CardTitle>Step Execution Status</CardTitle>
                <CardDescription>Live state of every orchestrated pipeline tool</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {!activeWorkflow ? (
                <p className="py-8 text-center text-xs va-text-muted">
                  Start a workflow or select one from history to inspect execution steps.
                </p>
              ) : (
                <div className="space-y-3">
                  {activeWorkflow.steps.map((step) => (
                    <div
                      key={step.step_id}
                      className="rounded-xl border va-border va-elevated p-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {step.status === "completed" ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                          ) : step.status === "failed" ? (
                            <XCircle className="h-4 w-4 text-rose-400" />
                          ) : (
                            <Clock className="h-4 w-4 text-cyan-400" />
                          )}
                          <span className="font-mono font-semibold text-slate-100">
                            {step.tool_name}
                          </span>
                          <Badge variant={stepStatusVariant(step.status)} mono>
                            {step.status}
                          </Badge>
                        </div>
                        <span className="font-mono text-[11px] va-text-muted">
                          {step.attempts} attempt(s)
                          {step.duration_ms !== null ? ` · ${step.duration_ms} ms` : ""}
                        </span>
                      </div>
                      <p className="mt-1.5 va-text-secondary">{step.description}</p>
                      {step.error && (
                        <p className="mt-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 font-mono text-[11px] text-rose-200">
                          {step.error_code ? `[${step.error_code}] ` : ""}
                          {step.error}
                        </p>
                      )}
                      {step.output_summary && (
                        <pre className="mt-2 max-h-40 overflow-auto rounded-lg border va-border bg-[#04070e] p-2.5 font-mono text-[11px] text-cyan-200">
                          {JSON.stringify(step.output_summary, null, 2)}
                        </pre>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader>
              <div>
                <CardTitle>Execution Log Stream</CardTitle>
                <CardDescription>Audit log recorded by workflow orchestrator</CardDescription>
              </div>
              <Terminal className="h-4 w-4 text-violet-400" />
            </CardHeader>
            <CardContent>
              {!activeWorkflow || activeWorkflow.logs.length === 0 ? (
                <p className="py-8 text-center text-xs va-text-muted">No logs recorded yet.</p>
              ) : (
                <div className="max-h-[520px] space-y-2 overflow-y-auto pr-1 font-mono text-[11px]">
                  {activeWorkflow.logs.map((entry, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border va-border bg-[#04070e] p-2.5 text-slate-300"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] va-text-muted">
                        <span>
                          [{entry.level}] {entry.step_id ? `step=${entry.step_id}` : "orchestrator"}
                        </span>
                        <span>{formatTimestamp(entry.timestamp)}</span>
                      </div>
                      <p className="mt-1 text-slate-200">{entry.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: Unified Results */}
      {activeTab === "results" && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Aggregated Workflow Results</CardTitle>
              <CardDescription>
                Combined insights, cleaning summaries, ML metrics, and evidence verification
              </CardDescription>
            </div>
            {aggResults && (
              <Badge variant={workflowStatusVariant(aggResults.final_execution_status)} mono>
                {aggResults.final_execution_status}
              </Badge>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            {!aggResults ? (
              <EmptyState
                title="No workflow results yet"
                description="Execute a workflow to view unified multi-phase analytics and evidence references."
              />
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-3 text-xs">
                  <div className="rounded-xl border va-border va-elevated p-3.5">
                    <p className="va-text-muted">Completed Steps</p>
                    <p className="mt-1 font-mono text-lg font-semibold text-emerald-300">
                      {aggResults.completed_steps.length} / {aggResults.execution_plan.step_count}
                    </p>
                  </div>
                  <div className="rounded-xl border va-border va-elevated p-3.5">
                    <p className="va-text-muted">Detected Intents</p>
                    <p className="mt-1 font-mono text-xs text-slate-100">
                      {aggResults.execution_plan.detected_intents.join(", ") || "—"}
                    </p>
                  </div>
                  <div className="rounded-xl border va-border va-elevated p-3.5">
                    <p className="va-text-muted">Evidence References</p>
                    <p className="mt-1 font-mono text-lg font-semibold text-cyan-300">
                      {aggResults.evidence_references.length}
                    </p>
                  </div>
                </div>

                {(aggResults.warnings.length > 0 || aggResults.limitations.length > 0) && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-3.5 text-xs text-amber-100">
                    <p className="font-semibold text-amber-200">Warnings &amp; Limitations</p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-5">
                      {[...aggResults.warnings, ...aggResults.limitations].map((msg, i) => (
                        <li key={i}>{msg}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="grid gap-4 md:grid-cols-2">
                  {(
                    [
                      { title: "Analysis Summary", payload: aggResults.analysis_summaries },
                      { title: "Data Preparation Summary", payload: aggResults.cleaning_summaries },
                      { title: "Machine Learning Results", payload: aggResults.ml_evaluation_results },
                      { title: "Evidence Verification Summary", payload: aggResults.verification_results },
                    ] as { title: string; payload: Record<string, unknown> | null }[]
                  ).map(({ title, payload }) => (
                    <div
                      key={title}
                      className="rounded-xl border va-border va-elevated p-4 text-xs"
                    >
                      <p className="font-semibold text-slate-100">{title}</p>
                      {payload ? (
                        <pre className="mt-2 max-h-64 overflow-auto rounded-lg border va-border bg-[#04070e] p-3 font-mono text-[11px] text-slate-200">
                          {JSON.stringify(payload, null, 2)}
                        </pre>
                      ) : (
                        <p className="mt-2 va-text-muted">Not executed in this workflow.</p>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 4: Workflow History */}
      {activeTab === "history" && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Autonomous Workflow History</CardTitle>
              <CardDescription>
                Persisted plans and execution traces for {overview.dataset_name}
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {!workflows || workflows.workflows.length === 0 ? (
              <p className="py-8 text-center text-xs va-text-muted">
                No agent workflows recorded for this dataset yet.
              </p>
            ) : (
              workflows.workflows.map((wf) => (
                <div
                  key={wf.workflow_id}
                  className="flex flex-col justify-between gap-3 rounded-xl border va-border va-elevated p-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={workflowStatusVariant(wf.status)} mono>
                        {wf.status} ({wf.progress_percentage}%)
                      </Badge>
                      <span className="font-mono text-xs text-slate-400">
                        {wf.workflow_id.slice(0, 12)}
                      </span>
                    </div>
                    <p className="truncate text-xs font-medium text-slate-100">
                      {wf.user_instruction}
                    </p>
                    <p className="text-[11px] va-text-muted">
                      {wf.steps_count} step(s) · {formatTimestamp(wf.created_at)}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void onSelectWorkflow(wf.workflow_id)}
                  >
                    Open Trace
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* Registered Tools Modal */}
      <Modal
        open={toolsModalOpen}
        onClose={() => setToolsModalOpen(false)}
        title="Registered Agent Tool Registry"
        subtitle="Strict allowlist of deterministic analytics tools available to the orchestrator"
        maxWidthClass="max-w-2xl"
      >
        {!tools ? (
          <p className="text-xs va-text-muted">No tools loaded.</p>
        ) : (
          <div className="space-y-2.5">
            {tools.tools.map((tool) => (
              <div
                key={tool.name}
                className="rounded-xl border va-border va-elevated p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-cyan-300">{tool.name}</span>
                  <div className="flex items-center gap-2">
                    <Badge variant="violet">{tool.phase}</Badge>
                    <Badge variant={tool.retryable ? "emerald" : "slate"}>
                      {tool.retryable ? "Retryable" : "Non-retryable"}
                    </Badge>
                  </div>
                </div>
                <p className="mt-1.5 va-text-secondary">{tool.description}</p>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
