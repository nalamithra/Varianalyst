import { useEffect, useMemo, useState } from "react";
import {
  Award,
  CheckCircle2,
  Cpu,
  Download,
  History,
  Info,
  Layers,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { fetchMlModelDetail, getMlModelDownloadUrl } from "../api/client";
import type {
  DatasetOverview,
  MLExperimentListResponse,
  MLExperimentReport,
  MLModelDetail,
  MLRecommendations,
  MLTaskChoice,
  MLTrainRequestPayload,
} from "../types/dataset";
import { formatInteger, formatStat as formatNumber, formatTimestamp } from "../utils/format";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CheckboxControl,
  DataTable,
  DataTableBody,
  DataTableHead,
  DataTableWrapper,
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

interface MachineLearningScreenProps {
  overview: DatasetOverview | null;
  recommendations: MLRecommendations | null;
  experiments: MLExperimentListResponse | null;
  experimentReport: MLExperimentReport | null;
  usePreparedSource: boolean;
  loading: boolean;
  training: boolean;
  error: string | null;
  onToggleSource: (usePrepared: boolean) => void;
  onRefresh: () => void;
  onTrain: (payload: MLTrainRequestPayload) => Promise<void>;
  onSelectExperiment: (experimentId: string) => Promise<void>;
  onGoToDatasets: () => void;
}

type MlTab = "configure" | "results" | "history";

function formatModelLabel(name: string): string {
  return name
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function MachineLearningScreen({
  overview,
  recommendations,
  experiments,
  experimentReport,
  usePreparedSource,
  loading,
  training,
  error,
  onToggleSource,
  onRefresh,
  onTrain,
  onSelectExperiment,
  onGoToDatasets,
}: MachineLearningScreenProps) {
  const [activeTab, setActiveTab] = useState<MlTab>("configure");

  const [targetColumn, setTargetColumn] = useState("");
  const [taskType, setTaskType] = useState<MLTaskChoice>("auto");
  const [selectedFeatures, setSelectedFeatures] = useState<string[]>([]);
  const [selectedModels, setSelectedModels] = useState<string[]>([]);
  const [testSize, setTestSize] = useState("0.2");
  const [randomState, setRandomState] = useState("42");
  const [numericImputation, setNumericImputation] = useState<"mean" | "median">("median");
  const [categoricalImputation, setCategoricalImputation] = useState<"most_frequent" | "constant">(
    "most_frequent"
  );
  const [scalingStrategy, setScalingStrategy] = useState<
    "standard" | "minmax" | "robust" | "none"
  >("standard");
  const [enableCv, setEnableCv] = useState(true);
  const [cvFolds, setCvFolds] = useState("5");

  const [inspectedModelName, setInspectedModelName] = useState<string | null>(null);
  const [modelDetail, setModelDetail] = useState<MLModelDetail | null>(null);
  const [modelDetailLoading, setModelDetailLoading] = useState(false);
  const [modelDetailError, setModelDetailError] = useState<string | null>(null);

  // Sync defaults when recommendations load for active dataset
  useEffect(() => {
    if (!recommendations) return;
    const firstTarget = recommendations.candidate_targets[0]?.column ?? "";
    setTargetColumn((prev) => {
      if (prev && recommendations.candidate_targets.some((c) => c.column === prev)) {
        return prev;
      }
      return firstTarget;
    });
    setSelectedFeatures(
      recommendations.default_usable_features.filter((f) => f !== (targetColumn || firstTarget))
    );
    if (recommendations.default_split_config) {
      setTestSize(String(recommendations.default_split_config.test_size));
      setRandomState(String(recommendations.default_split_config.random_state));
      setCvFolds(String(recommendations.default_split_config.cv_folds));
    }
  }, [recommendations]);

  const effectiveCandidate = useMemo(() => {
    return recommendations?.candidate_targets.find((c) => c.column === targetColumn) ?? null;
  }, [recommendations, targetColumn]);

  const effectiveTask = useMemo(() => {
    if (taskType !== "auto") return taskType;
    return effectiveCandidate?.recommended_task ?? "classification";
  }, [taskType, effectiveCandidate]);

  const availableModels = useMemo(() => {
    if (!recommendations) return [];
    return effectiveTask === "regression"
      ? recommendations.available_regression_models
      : recommendations.available_classification_models;
  }, [recommendations, effectiveTask]);

  useEffect(() => {
    if (availableModels.length > 0) {
      setSelectedModels(availableModels);
    }
  }, [availableModels]);

  // Exclude target from feature selection automatically when target changes
  useEffect(() => {
    if (!targetColumn || !recommendations) return;
    setSelectedFeatures((prev) => {
      const usable = recommendations.default_usable_features.filter((col) => col !== targetColumn);
      const retained = prev.filter((col) => col !== targetColumn && usable.includes(col));
      return retained.length > 0 ? retained : usable;
    });
  }, [targetColumn, recommendations]);

  const [focusedModelName, setFocusedModelName] = useState<string | null>(null);

  useEffect(() => {
    if (experimentReport) {
      setFocusedModelName(
        experimentReport.comparison.best_non_dummy_model ||
          experimentReport.comparison.best_model_name ||
          experimentReport.models[0]?.model_name ||
          null
      );
    }
  }, [experimentReport]);

  if (!overview) {
    return (
      <div className="mx-auto max-w-4xl">
        <EmptyState
          title="No dataset selected for Machine Learning"
          description="Upload or select a dataset first to inspect problem recommendations and train supervised baseline models."
          actionLabel="Go to Datasets"
          onAction={onGoToDatasets}
          icon={<Cpu className="h-6 w-6" />}
        />
      </div>
    );
  }

  if (loading && !recommendations) {
    return (
      <div className="mx-auto max-w-7xl space-y-6">
        <SkeletonCards count={4} />
      </div>
    );
  }

  const usableFeaturePool = (recommendations?.default_usable_features ?? []).filter(
    (col) => col !== targetColumn
  );

  async function handleRunTraining() {
    if (!targetColumn || selectedFeatures.length === 0) return;
    const parsedTestSize = Math.min(0.5, Math.max(0.1, Number(testSize) || 0.2));
    const parsedSeed = Math.max(0, Math.floor(Number(randomState) || 42));
    const parsedFolds = Math.min(10, Math.max(2, Math.floor(Number(cvFolds) || 5)));

    await onTrain({
      target_column: targetColumn,
      feature_columns: selectedFeatures,
      task_type: taskType,
      models: selectedModels.length > 0 ? selectedModels : availableModels,
      test_size: parsedTestSize,
      random_state: parsedSeed,
      numeric_imputation: numericImputation,
      categorical_imputation: categoricalImputation,
      scaling_strategy: scalingStrategy,
      enable_cv: enableCv,
      cv_folds: parsedFolds,
    });
    setActiveTab("results");
  }

  async function handleInspectModel(modelName: string) {
    if (!overview || !experimentReport) return;
    setInspectedModelName(modelName);
    setModelDetail(null);
    setModelDetailError(null);
    setModelDetailLoading(true);
    try {
      const detail = await fetchMlModelDetail(
        overview.dataset_id,
        modelName,
        experimentReport.experiment_id
      );
      setModelDetail(detail);
    } catch (err) {
      setModelDetailError(err instanceof Error ? err.message : "Failed to load model metadata");
    } finally {
      setModelDetailLoading(false);
    }
  }

  const activeModelResult =
    experimentReport?.models.find((m) => m.model_name === focusedModelName) ??
    experimentReport?.models[0] ??
    null;

  const tabItems: TabItem<MlTab>[] = [
    { id: "configure", label: "Model Setup & Training", icon: <Cpu className="h-3.5 w-3.5" /> },
    {
      id: "results",
      label: "Evaluation & Leaderboard",
      icon: <Award className="h-3.5 w-3.5" />,
      badge: experimentReport ? experimentReport.models.length : undefined,
    },
    {
      id: "history",
      label: "Experiment History",
      icon: <History className="h-3.5 w-3.5" />,
      badge: experiments?.experiments_count ?? undefined,
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Editorial Studio Header */}
      <EditorialHeading
        eyebrow="MACHINE LEARNING STUDIO"
        title={`${overview.dataset_name} — Baseline Supervised Modeling`}
        subtitle="Explicit target and feature selection, stratified splits fit strictly on training data, k-fold cross-validation, dummy baselines, and serialized .joblib pipelines."
        badges={
          <>
            {recommendations && (
              <Badge
                variant={recommendations.source_kind.includes("prepared") ? "teal" : "cyan"}
                mono
              >
                Source:{" "}
                {recommendations.source_kind.includes("prepared")
                  ? "prepared dataset"
                  : "raw uploaded dataset"}
              </Badge>
            )}
            <Badge variant="emerald">Leakage-Safe Fit on Train Split Only</Badge>
          </>
        }
        actions={
          <>
            <div className="flex items-center rounded-xl border va-border va-elevated p-1 text-xs">
              <button
                type="button"
                onClick={() => onToggleSource(true)}
                className={`rounded-lg px-2.5 py-1.5 font-medium transition ${
                  usePreparedSource
                    ? "bg-[#9274D8] text-[#0B0C10] font-semibold"
                    : "va-text-secondary hover:text-[#F0F0F2]"
                }`}
              >
                Use Prepared (if available)
              </button>
              <button
                type="button"
                onClick={() => onToggleSource(false)}
                className={`rounded-lg px-2.5 py-1.5 font-medium transition ${
                  !usePreparedSource
                    ? "bg-[#9274D8] text-[#0B0C10] font-semibold"
                    : "va-text-secondary hover:text-[#F0F0F2]"
                }`}
              >
                Use Raw Dataset
              </button>
            </div>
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

      {error && <ErrorState title="Machine Learning Error" message={error} onRetry={onRefresh} />}

      <Tabs items={tabItems} activeId={activeTab} onChange={setActiveTab} />

      {/* TAB 1: Configure & Train */}
      {activeTab === "configure" && recommendations && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            {!recommendations.ml_ready && (
              <Card className="border-amber-500/35 bg-amber-500/[0.06] p-4 text-xs text-amber-200">
                <div className="flex items-center gap-2 font-semibold">
                  <ShieldAlert className="h-4 w-4 text-amber-300" />
                  Dataset ML Readiness Notice
                </div>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-amber-100/80">
                  {recommendations.warnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </Card>
            )}

            {/* Target Recommendations */}
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Detected Problem &amp; Target Selection</CardTitle>
                  <CardDescription>
                    Select a target column below to configure task type and candidate models
                  </CardDescription>
                </div>
                <Badge variant="cyan" mono>
                  {recommendations.candidate_targets.length} candidates
                </Badge>
              </CardHeader>
              <CardContent className="space-y-4">
                {recommendations.candidate_targets.length === 0 ? (
                  <EmptyState
                    title="No valid target columns detected"
                    description="At least 2 non-constant columns are required for supervised modeling."
                  />
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {recommendations.candidate_targets.map((cand) => {
                      const active = cand.column === targetColumn;
                      return (
                        <button
                          key={cand.column}
                          type="button"
                          onClick={() => setTargetColumn(cand.column)}
                          className={`rounded-xl border p-3.5 text-left transition ${
                            active
                              ? "border-violet-500/70 bg-violet-500/15"
                              : "va-border va-elevated hover:border-violet-500/40"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-semibold text-slate-100">
                              {cand.column}
                            </span>
                            <Badge
                              variant={
                                cand.recommended_task === "classification" ? "violet" : "cyan"
                              }
                            >
                              {cand.recommended_task}
                            </Badge>
                          </div>
                          <p className="mt-1.5 text-[11px] leading-relaxed va-text-secondary">
                            {cand.reason}
                          </p>
                          <p className="mt-2 font-mono text-[10px] va-text-muted">
                            dtype: {cand.dtype} · unique: {cand.unique_count} · missing:{" "}
                            {cand.missing_count}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}

                {recommendations.excluded_features.length > 0 && (
                  <div className="rounded-xl border va-border va-elevated p-3 text-xs">
                    <p className="font-semibold text-slate-200">
                      Automatically Excluded Columns ({recommendations.excluded_features.length})
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {recommendations.excluded_features.map((ex) => (
                        <Badge key={ex.column} variant="slate" mono>
                          {ex.column} ({ex.reason})
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Feature Selection */}
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Input Feature Columns</CardTitle>
                  <CardDescription>
                    Target column (<span className="font-mono">{targetColumn || "none"}</span>) is
                    strictly excluded from input features
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setSelectedFeatures(usableFeaturePool)}
                  >
                    Select All
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setSelectedFeatures([])}>
                    Clear
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {usableFeaturePool.length === 0 ? (
                  <p className="text-xs va-text-muted">
                    No usable feature columns remaining for the selected target.
                  </p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {usableFeaturePool.map((col) => {
                      const checked = selectedFeatures.includes(col);
                      return (
                        <CheckboxControl
                          key={col}
                          checked={checked}
                          onChange={(next) =>
                            setSelectedFeatures((prev) =>
                              next ? [...prev, col] : prev.filter((f) => f !== col)
                            )
                          }
                          label={col}
                        />
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Model Selection */}
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Baseline &amp; Candidate Models</CardTitle>
                  <CardDescription>
                    Dummy baseline provides a strict sanity benchmark alongside real estimators
                  </CardDescription>
                </div>
                <Badge variant="cyan">{effectiveTask}</Badge>
              </CardHeader>
              <CardContent>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {availableModels.map((modelName) => {
                    const checked = selectedModels.includes(modelName);
                    const isDummy = modelName.startsWith("dummy_");
                    return (
                      <div
                        key={modelName}
                        className="flex items-center justify-between rounded-xl border va-border va-elevated px-3.5 py-2.5"
                      >
                        <CheckboxControl
                          checked={checked}
                          onChange={(next) =>
                            setSelectedModels((prev) =>
                              next ? [...prev, modelName] : prev.filter((m) => m !== modelName)
                            )
                          }
                          label={formatModelLabel(modelName)}
                        />
                        {isDummy && <Badge variant="slate">Baseline</Badge>}
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Right Rail: Split, Preprocessing & Execute */}
          <div className="lg:col-span-4">
            <Card className="sticky top-22">
              <CardHeader>
                <div>
                  <CardTitle>Experiment Configuration</CardTitle>
                  <CardDescription>Reproducible split &amp; leakage-safe transforms</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <SelectInput
                  label="Task Override"
                  value={taskType}
                  onChange={(e) => setTaskType(e.target.value as MLTaskChoice)}
                >
                  <option value="auto">
                    Auto ({effectiveCandidate?.recommended_task || "detect"})
                  </option>
                  <option value="classification">Classification</option>
                  <option value="regression">Regression</option>
                </SelectInput>

                <div className="grid grid-cols-2 gap-3">
                  <TextInput
                    label="Test Split (0.1–0.5)"
                    type="number"
                    step="0.05"
                    min="0.1"
                    max="0.5"
                    value={testSize}
                    onChange={(e) => setTestSize(e.target.value)}
                  />
                  <TextInput
                    label="Random Seed"
                    type="number"
                    min="0"
                    value={randomState}
                    onChange={(e) => setRandomState(e.target.value)}
                  />
                </div>

                <SelectInput
                  label="Numeric Imputation"
                  value={numericImputation}
                  onChange={(e) =>
                    setNumericImputation(e.target.value as "mean" | "median")
                  }
                >
                  <option value="median">Median (recommended)</option>
                  <option value="mean">Mean</option>
                </SelectInput>

                <SelectInput
                  label="Categorical Imputation"
                  value={categoricalImputation}
                  onChange={(e) =>
                    setCategoricalImputation(e.target.value as "most_frequent" | "constant")
                  }
                >
                  <option value="most_frequent">Most Frequent (Mode)</option>
                  <option value="constant">Constant ("__missing__")</option>
                </SelectInput>

                <SelectInput
                  label="Feature Scaling"
                  value={scalingStrategy}
                  onChange={(e) =>
                    setScalingStrategy(
                      e.target.value as "standard" | "minmax" | "robust" | "none"
                    )
                  }
                >
                  <option value="standard">StandardScaler (Z-score)</option>
                  <option value="minmax">MinMaxScaler (0..1)</option>
                  <option value="robust">RobustScaler (IQR)</option>
                  <option value="none">None (no numeric scaling)</option>
                </SelectInput>

                <div className="space-y-2 border-t va-border pt-3">
                  <CheckboxControl
                    checked={enableCv}
                    onChange={setEnableCv}
                    label="Enable K-Fold Cross-Validation"
                    description="Evaluated strictly on training split"
                  />
                  {enableCv && (
                    <TextInput
                      label="CV Folds (2–10)"
                      type="number"
                      min="2"
                      max="10"
                      value={cvFolds}
                      onChange={(e) => setCvFolds(e.target.value)}
                    />
                  )}
                </div>

                <div className="rounded-xl border va-border va-elevated p-3 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="va-text-muted">Target:</span>
                    <span className="font-mono text-slate-100">{targetColumn || "—"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="va-text-muted">Features:</span>
                    <span className="font-mono text-slate-100">{selectedFeatures.length}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="va-text-muted">Models:</span>
                    <span className="font-mono text-slate-100">{selectedModels.length}</span>
                  </div>
                </div>

                <Button
                  className="w-full"
                  loading={training}
                  disabled={!targetColumn || selectedFeatures.length === 0 || selectedModels.length === 0}
                  icon={<Play className="h-3.5 w-3.5" />}
                  onClick={() => void handleRunTraining()}
                >
                  {training ? "Training Models..." : "Train & Evaluate Models"}
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: Results & Leaderboard */}
      {activeTab === "results" && (
        <div className="space-y-6">
          {!experimentReport ? (
            <EmptyState
              title="No ML experiment run yet"
              description="Select a target column and train baseline models to compare metrics, confusion matrices, and feature importance."
              actionLabel="Configure Training"
              onAction={() => setActiveTab("configure")}
              icon={<Sparkles className="h-6 w-6" />}
            />
          ) : (
            <>
              {/* Summary Strip */}
              <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card className="p-5">
                  <p className="text-xs va-text-muted">Best Model</p>
                  <p className="mt-2 text-base font-semibold text-slate-100">
                    {formatModelLabel(experimentReport.comparison.best_model_name || "N/A")}
                  </p>
                  <p className="mt-1 font-mono text-xs text-emerald-300">
                    {experimentReport.comparison.primary_metric}:{" "}
                    {formatNumber(experimentReport.comparison.best_model_score, 4)}
                  </p>
                </Card>

                <Card className="p-5">
                  <p className="text-xs va-text-muted">Task &amp; Target</p>
                  <p className="mt-2 font-mono text-base font-semibold text-slate-100">
                    {experimentReport.target_column}
                  </p>
                  <Badge variant="violet" className="mt-1">
                    {experimentReport.task_type}
                  </Badge>
                </Card>

                <Card className="p-5">
                  <p className="text-xs va-text-muted">Train / Test Split</p>
                  <p className="mt-2 font-mono text-base font-semibold text-slate-100">
                    {formatInteger(experimentReport.split_config.train_rows)} /{" "}
                    {formatInteger(experimentReport.split_config.test_rows)}
                  </p>
                  <p className="mt-1 text-xs va-text-secondary">
                    Seed {experimentReport.split_config.random_state} ·{" "}
                    {experimentReport.split_config.stratified ? "Stratified" : "Unstratified"}
                  </p>
                </Card>

                <Card className="p-5">
                  <p className="text-xs va-text-muted">Dummy Baseline</p>
                  <p className="mt-2 font-mono text-base font-semibold text-slate-100">
                    {formatNumber(experimentReport.comparison.dummy_baseline_score, 4)}
                  </p>
                  <p className="mt-1 text-xs va-text-secondary">
                    {experimentReport.comparison.dummy_baseline_model
                      ? formatModelLabel(experimentReport.comparison.dummy_baseline_model)
                      : "Baseline check"}
                  </p>
                </Card>
              </section>

              {experimentReport.warnings_and_limitations.length > 0 && (
                <Card className="border-amber-500/30 bg-amber-500/[0.06] p-4 text-xs text-amber-100">
                  <p className="font-semibold text-amber-200">Experiment Warnings &amp; Limitations</p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-5 text-amber-100/80">
                    {experimentReport.warnings_and_limitations.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </Card>
              )}

              {/* Leaderboard Table */}
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Model Comparison Leaderboard</CardTitle>
                    <CardDescription>
                      Ranked by {experimentReport.comparison.primary_metric} on held-out test split (
                      {experimentReport.split_config.test_rows} rows)
                    </CardDescription>
                  </div>
                  <Badge variant="cyan" mono>
                    Exp: {experimentReport.experiment_id.slice(0, 10)}
                  </Badge>
                </CardHeader>
                <DataTableWrapper>
                  <DataTable>
                    <DataTableHead>
                      <tr>
                        <th className="px-4 py-3">Rank</th>
                        <th className="px-4 py-3">Model</th>
                        <th className="px-4 py-3">{experimentReport.comparison.primary_metric}</th>
                        <th className="px-4 py-3">
                          {experimentReport.task_type === "classification" ? "Accuracy" : "RMSE"}
                        </th>
                        <th className="px-4 py-3">CV Mean ± Std</th>
                        <th className="px-4 py-3">vs Dummy</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </DataTableHead>
                    <DataTableBody>
                      {experimentReport.comparison.leaderboard.map((entry) => {
                        const selected = entry.model_name === activeModelResult?.model_name;
                        const secondaryMetric =
                          experimentReport.task_type === "classification"
                            ? entry.metrics.accuracy
                            : entry.metrics.rmse;
                        return (
                          <tr
                            key={entry.model_name}
                            onClick={() => setFocusedModelName(entry.model_name)}
                            className={`cursor-pointer transition hover:bg-white/[0.03] ${
                              selected ? "bg-violet-500/10" : ""
                            }`}
                          >
                            <td className="px-4 py-3 font-mono font-semibold text-slate-200">
                              #{entry.rank}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <span className="font-medium text-slate-100">
                                  {formatModelLabel(entry.model_name)}
                                </span>
                                {entry.is_baseline_dummy && <Badge variant="slate">Dummy</Badge>}
                                {entry.rank === 1 && (
                                  <Badge variant="emerald">
                                    <CheckCircle2 className="h-3 w-3" /> Top
                                  </Badge>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 font-mono font-semibold text-cyan-300">
                              {formatNumber(entry.primary_score, 4)}
                            </td>
                            <td className="px-4 py-3 font-mono text-slate-200">
                              {formatNumber(secondaryMetric, 4)}
                            </td>
                            <td className="px-4 py-3 font-mono text-slate-300">
                              {entry.cv_mean !== null
                                ? `${formatNumber(entry.cv_mean, 4)} ± ${formatNumber(entry.cv_std, 4)}`
                                : "—"}
                            </td>
                            <td className="px-4 py-3">
                              {entry.is_baseline_dummy ? (
                                <span className="text-xs va-text-muted">Reference</span>
                              ) : entry.beats_dummy_baseline ? (
                                <Badge variant="emerald" mono>
                                  +{formatNumber(entry.improvement_over_dummy, 4)}
                                </Badge>
                              ) : (
                                <Badge variant="amber" mono>
                                  {formatNumber(entry.improvement_over_dummy, 4)}
                                </Badge>
                              )}
                            </td>
                            <td
                              className="px-4 py-3 text-right"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-2">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  icon={<Info className="h-3.5 w-3.5" />}
                                  onClick={() => void handleInspectModel(entry.model_name)}
                                >
                                  Inspect
                                </Button>
                                <a
                                  href={getMlModelDownloadUrl(
                                    experimentReport.dataset_id,
                                    entry.model_name,
                                    experimentReport.experiment_id
                                  )}
                                  download
                                  className="inline-flex items-center gap-1 rounded-lg border va-border va-elevated px-2.5 py-1 text-[11px] font-medium text-teal-300 transition hover:border-teal-400/50"
                                >
                                  <Download className="h-3 w-3" /> .joblib
                                </a>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </DataTableBody>
                  </DataTable>
                </DataTableWrapper>
              </Card>

              {/* Focused Model Details: Metrics + Confusion Matrix + Feature Importance */}
              {activeModelResult && (
                <div className="grid gap-6 lg:grid-cols-12">
                  {/* Left: Evaluation Metrics & Confusion Matrix */}
                  <Card className="lg:col-span-6">
                    <CardHeader>
                      <div>
                        <CardTitle>
                          {formatModelLabel(activeModelResult.model_name)} — Metrics
                        </CardTitle>
                        <CardDescription>
                          Held-out test evaluation &amp; cross-validation stability
                        </CardDescription>
                      </div>
                      <Badge variant="violet">{activeModelResult.task_type}</Badge>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {activeModelResult.task_type === "classification" ? (
                        <>
                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                            {[
                              ["Accuracy", activeModelResult.metrics.accuracy],
                              ["F1 (Weighted)", activeModelResult.metrics.f1_weighted],
                              ["Precision (W)", activeModelResult.metrics.precision_weighted],
                              ["Recall (W)", activeModelResult.metrics.recall_weighted],
                              ["F1 (Macro)", activeModelResult.metrics.f1_macro],
                              ["ROC AUC", activeModelResult.metrics.roc_auc],
                            ].map(([label, val]) => (
                              <div
                                key={String(label)}
                                className="rounded-xl border va-border va-elevated p-3"
                              >
                                <p className="text-[11px] va-text-muted">{label}</p>
                                <p className="mt-1 font-mono text-base font-semibold text-slate-100">
                                  {formatNumber(val as number | null | undefined, 4)}
                                </p>
                              </div>
                            ))}
                          </div>

                          {activeModelResult.metrics.confusion_matrix && (
                            <div className="space-y-2">
                              <p className="text-xs font-semibold text-slate-200">
                                Confusion Matrix (Rows = Actual, Columns = Predicted)
                              </p>
                              <div className="overflow-x-auto rounded-xl border va-border">
                                <table className="w-full text-center font-mono text-xs">
                                  <thead className="bg-white/[0.03] text-[11px] va-text-muted">
                                    <tr>
                                      <th className="px-3 py-2 text-left">Actual \ Pred</th>
                                      {activeModelResult.metrics.confusion_matrix.labels.map(
                                        (lbl) => (
                                          <th key={String(lbl)} className="px-3 py-2">
                                            {String(lbl)}
                                          </th>
                                        )
                                      )}
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-white/[0.06]">
                                    {activeModelResult.metrics.confusion_matrix.matrix.map(
                                      (row, rIdx) => (
                                        <tr key={rIdx}>
                                          <td className="px-3 py-2 text-left font-semibold text-slate-300">
                                            {String(
                                              activeModelResult.metrics.confusion_matrix?.labels[
                                                rIdx
                                              ] ?? rIdx
                                            )}
                                          </td>
                                          {row.map((cell, cIdx) => (
                                            <td
                                              key={cIdx}
                                              className={`px-3 py-2 ${
                                                rIdx === cIdx
                                                  ? "bg-teal-500/15 font-semibold text-teal-200"
                                                  : "text-slate-300"
                                              }`}
                                            >
                                              {cell}
                                            </td>
                                          ))}
                                        </tr>
                                      )
                                    )}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="grid grid-cols-2 gap-3">
                          {[
                            ["R² Score", activeModelResult.metrics.r2],
                            ["RMSE", activeModelResult.metrics.rmse],
                            ["MAE", activeModelResult.metrics.mae],
                            ["MSE", activeModelResult.metrics.mse],
                          ].map(([label, val]) => (
                            <div
                              key={String(label)}
                              className="rounded-xl border va-border va-elevated p-3"
                            >
                              <p className="text-[11px] va-text-muted">{label}</p>
                              <p className="mt-1 font-mono text-base font-semibold text-slate-100">
                                {formatNumber(val as number | null | undefined, 4)}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      {activeModelResult.cross_validation.enabled && (
                        <div className="rounded-xl border va-border va-elevated p-3 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-200">
                              {activeModelResult.cross_validation.folds}-Fold Cross-Validation (
                              {activeModelResult.cross_validation.metric})
                            </span>
                            <span className="font-mono text-cyan-300">
                              {formatNumber(activeModelResult.cross_validation.mean, 4)} ±{" "}
                              {formatNumber(activeModelResult.cross_validation.std, 4)}
                            </span>
                          </div>
                          {activeModelResult.cross_validation.scores.length > 0 && (
                            <p className="mt-1.5 font-mono text-[11px] va-text-muted">
                              Fold scores:{" "}
                              {activeModelResult.cross_validation.scores
                                .map((s) => formatNumber(s, 4))
                                .join(", ")}
                            </p>
                          )}
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* Right: Feature Importance */}
                  <Card className="lg:col-span-6">
                    <CardHeader>
                      <div>
                        <CardTitle>Feature Importance</CardTitle>
                        <CardDescription>
                          {activeModelResult.feature_importance.supported
                            ? `Method: ${activeModelResult.feature_importance.method}`
                            : "Feature attribution is not provided for dummy baselines"}
                        </CardDescription>
                      </div>
                      <Layers className="h-4 w-4 text-violet-400" />
                    </CardHeader>
                    <CardContent>
                      {!activeModelResult.feature_importance.supported ||
                      activeModelResult.feature_importance.by_original_feature.length === 0 ? (
                        <p className="py-8 text-center text-xs va-text-muted">
                          Select a trained Logistic/Linear, Decision Tree, or Random Forest model in
                          the leaderboard to inspect feature importance.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {activeModelResult.feature_importance.by_original_feature
                            .slice(0, 12)
                            .map((item) => {
                              const maxImp = Math.max(
                                ...activeModelResult.feature_importance.by_original_feature.map(
                                  (f) => f.importance
                                ),
                                0.0001
                              );
                              const widthPct = Math.min(100, (item.importance / maxImp) * 100);
                              return (
                                <div key={item.feature} className="space-y-1">
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="font-mono text-slate-200">{item.feature}</span>
                                    <span className="font-mono text-cyan-300">
                                      {formatNumber(item.importance, 4)}
                                    </span>
                                  </div>
                                  <div className="h-2 overflow-hidden rounded-full bg-white/[0.06]">
                                    <div
                                      className="h-full rounded-full bg-gradient-to-r from-violet-500 to-cyan-400"
                                      style={{ width: `${Math.max(4, widthPct)}%` }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 3: Experiment History */}
      {activeTab === "history" && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Saved ML Experiments</CardTitle>
              <CardDescription>
                Reproducible training runs persisted on the backend for {overview.dataset_name}
              </CardDescription>
            </div>
            <Badge variant="violet" mono>
              {experiments?.experiments_count ?? 0} saved
            </Badge>
          </CardHeader>
          <CardContent>
            {!experiments || experiments.experiments.length === 0 ? (
              <EmptyState
                title="No saved experiments yet"
                description="Run a training job to persist experiment metrics, leaderboards, and .joblib pipelines."
                actionLabel="Configure First Experiment"
                onAction={() => setActiveTab("configure")}
              />
            ) : (
              <div className="space-y-2.5">
                {experiments.experiments.map((exp) => (
                  <div
                    key={exp.experiment_id}
                    className="flex flex-col justify-between gap-3 rounded-xl border va-border va-elevated p-4 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-100">
                          {exp.experiment_id.slice(0, 12)}
                        </span>
                        <Badge variant="violet">{exp.task_type}</Badge>
                        <Badge variant="cyan" mono>
                          Target: {exp.target_column}
                        </Badge>
                      </div>
                      <p className="text-xs va-text-secondary">
                        Best: <strong>{formatModelLabel(exp.best_model_name || "N/A")}</strong> (
                        {exp.primary_metric}: {formatNumber(exp.best_model_score, 4)}) ·{" "}
                        {exp.models_count} model(s) · {formatTimestamp(exp.created_at)}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        void onSelectExperiment(exp.experiment_id).then(() =>
                          setActiveTab("results")
                        );
                      }}
                    >
                      Load Experiment
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Model Metadata Modal */}
      <Modal
        open={Boolean(inspectedModelName)}
        onClose={() => setInspectedModelName(null)}
        title={inspectedModelName ? `Model Artifact: ${formatModelLabel(inspectedModelName)}` : "Model"}
        subtitle={
          experimentReport
            ? `Experiment ${experimentReport.experiment_id.slice(0, 12)} · Target ${experimentReport.target_column}`
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {modelDetailLoading ? (
          <SkeletonCards count={2} />
        ) : modelDetailError ? (
          <ErrorState title="Metadata Unavailable" message={modelDetailError} />
        ) : modelDetail ? (
          <div className="space-y-4 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border va-border va-elevated p-3">
                <p className="va-text-muted">Artifact Format</p>
                <p className="mt-1 font-mono text-slate-100">
                  {modelDetail.artifact_saved
                    ? `${modelDetail.artifact_format || "joblib"} (persisted)`
                    : "Not persisted"}
                </p>
              </div>
              <div className="rounded-xl border va-border va-elevated p-3">
                <p className="va-text-muted">Scaling / Imputation</p>
                <p className="mt-1 font-mono text-slate-100">
                  {modelDetail.preprocessing.scaling_strategy} · num:{" "}
                  {modelDetail.preprocessing.numeric_imputation} · cat:{" "}
                  {modelDetail.preprocessing.categorical_imputation}
                </p>
              </div>
            </div>
            <div className="rounded-xl border va-border va-elevated p-3">
              <p className="font-semibold text-slate-200">
                Input Features ({modelDetail.feature_columns.length})
              </p>
              <p className="mt-1 font-mono text-[11px] va-text-secondary">
                {modelDetail.feature_columns.join(", ")}
              </p>
            </div>
            <pre className="max-h-64 overflow-auto rounded-xl border va-border bg-[#04070e] p-3 font-mono text-[11px] text-slate-200">
              {JSON.stringify(modelDetail.metrics, null, 2)}
            </pre>
            {modelDetail.artifact_saved && (
              <div className="flex justify-end">
                <a
                  href={getMlModelDownloadUrl(
                    modelDetail.dataset_id,
                    modelDetail.model_name,
                    modelDetail.experiment_id
                  )}
                  download
                  className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-violet-500"
                >
                  <Download className="h-3.5 w-3.5" /> Download Saved .joblib Pipeline
                </a>
              </div>
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
