import { useMemo, useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  History,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Wrench,
} from "lucide-react";
import { getPreparedDownloadUrl } from "../api/client";
import type {
  CategoricalStandardisationRuleInput,
  CleaningPipelineRequestPayload,
  CleaningRecommendations,
  CleaningReport,
  DatasetOverview,
  DatasetPreviewResponse,
  DatasetProfile,
  ImputationRuleInput,
  OutlierTreatmentRuleInput,
  ScalingRuleInput,
  TypeConversionRuleInput,
} from "../types/dataset";
import { formatInteger } from "../utils/format";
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

interface PreparationScreenProps {
  overview: DatasetOverview | null;
  profile: DatasetProfile | null;
  recommendations: CleaningRecommendations | null;
  report: CleaningReport | null;
  preparedPreview: DatasetPreviewResponse | null;
  loading: boolean;
  running: boolean;
  previewLoading: boolean;
  error: string | null;
  onRunCleaning: (payload: CleaningPipelineRequestPayload) => Promise<void>;
  onPagePreparedPreview: (page: number) => void;
  onRetry: () => void;
  onGoToDatasets: () => void;
}

type PrepTab = "configure" | "report" | "preview";

export function PreparationScreen({
  overview,
  profile,
  recommendations,
  report,
  preparedPreview,
  loading,
  running,
  previewLoading,
  error,
  onRunCleaning,
  onPagePreparedPreview,
  onRetry,
  onGoToDatasets,
}: PreparationScreenProps) {
  const [activeTab, setActiveTab] = useState<PrepTab>("configure");
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Explicit user-selected cleaning operations
  const [dropColumns, setDropColumns] = useState<string[]>([]);
  const [dropRowsAnyMissing, setDropRowsAnyMissing] = useState(false);
  const [removeDuplicates, setRemoveDuplicates] = useState(false);
  const [duplicateKeep, setDuplicateKeep] = useState<"first" | "last">("first");

  const [imputations, setImputations] = useState<ImputationRuleInput[]>([]);
  const [typeConversions, setTypeConversions] = useState<TypeConversionRuleInput[]>([]);
  const [catRules, setCatRules] = useState<CategoricalStandardisationRuleInput[]>([]);
  const [outlierRules, setOutlierRules] = useState<OutlierTreatmentRuleInput[]>([]);
  const [scalingRules, setScalingRules] = useState<ScalingRuleInput[]>([]);
  const [outputFormat, setOutputFormat] = useState<"csv" | "xlsx">("csv");

  // Builder draft states
  const columns = profile?.columns ?? [];
  const allColNames = columns.map((c) => c.name);
  const numericColNames = columns
    .filter((c) => c.inferred_kind === "numeric")
    .map((c) => c.name);
  const textColNames = columns
    .filter((c) => c.inferred_kind === "categorical" || c.inferred_kind === "text")
    .map((c) => c.name);

  const [impCol, setImpCol] = useState("");
  const [impStrategy, setImpStrategy] = useState<"mean" | "median" | "mode" | "constant">("median");
  const [impFillVal, setImpFillVal] = useState("");

  const [convCol, setConvCol] = useState("");
  const [convTarget, setConvTarget] =
    useState<TypeConversionRuleInput["target_type"]>("float");

  const [catCol, setCatCol] = useState("");
  const [catCase, setCatCase] = useState<"none" | "lower" | "upper" | "title">("lower");
  const [catStrip, setCatStrip] = useState(true);
  const [catNormWs, setCatNormWs] = useState(true);
  const [catNormNulls, setCatNormNulls] = useState(false);

  const [outCol, setOutCol] = useState("");
  const [outMult, setOutMult] = useState("1.5");

  const [scaleCol, setScaleCol] = useState("");
  const [scaleMethod, setScaleMethod] = useState<"minmax" | "standard" | "robust">("standard");

  const selectedOperationsCount = useMemo(() => {
    return (
      dropColumns.length +
      (dropRowsAnyMissing ? 1 : 0) +
      (removeDuplicates ? 1 : 0) +
      imputations.length +
      typeConversions.length +
      catRules.length +
      outlierRules.length +
      scalingRules.length
    );
  }, [
    dropColumns.length,
    dropRowsAnyMissing,
    removeDuplicates,
    imputations.length,
    typeConversions.length,
    catRules.length,
    outlierRules.length,
    scalingRules.length,
  ]);

  if (!overview || !profile) {
    return (
      <EmptyState
        title="No active dataset for preparation"
        description="Upload or select a dataset first to inspect cleaning recommendations and run reproducible Phase 4 transformations."
        actionLabel="Go to Datasets"
        onAction={onGoToDatasets}
        icon={<Wrench className="h-5 w-5" />}
      />
    );
  }

  if (loading && !recommendations) {
    return (
      <div className="mx-auto max-w-7xl space-y-6">
        <SkeletonCards count={4} />
      </div>
    );
  }

  function applyRecommendedOp(op: { operation: string; target: string | null; suggested_config: Record<string, unknown> }) {
    if (op.operation === "remove_duplicates") {
      setRemoveDuplicates(true);
      setDuplicateKeep((op.suggested_config.keep as "first" | "last") || "first");
    } else if (op.operation === "drop_column" && op.target) {
      setDropColumns((prev) => (prev.includes(op.target!) ? prev : [...prev, op.target!]));
    } else if (op.operation === "impute_missing" && op.target) {
      const strategy = (op.suggested_config.strategy as ImputationRuleInput["strategy"]) || "median";
      setImputations((prev) => [
        ...prev.filter((r) => r.column !== op.target),
        { column: op.target!, strategy },
      ]);
    } else if (op.operation === "type_conversion" && op.target) {
      const targetType =
        (op.suggested_config.target_type as TypeConversionRuleInput["target_type"]) || "float";
      setTypeConversions((prev) => [
        ...prev.filter((r) => r.column !== op.target),
        { column: op.target!, target_type: targetType },
      ]);
    } else if (op.operation === "categorical_standardisation" && op.target) {
      setCatRules((prev) => [
        ...prev.filter((r) => r.column !== op.target),
        {
          column: op.target!,
          strip_whitespace: true,
          normalize_whitespace: true,
          case: (op.suggested_config.case as CategoricalStandardisationRuleInput["case"]) || "lower",
          normalize_missing_tokens: false,
        },
      ]);
    } else if (op.operation === "outlier_iqr_cap" && op.target) {
      setOutlierRules((prev) => [
        ...prev.filter((r) => r.column !== op.target),
        { column: op.target!, method: "iqr_cap", iqr_multiplier: 1.5 },
      ]);
    }
  }

  const hasDestructiveOps =
    dropColumns.length > 0 || dropRowsAnyMissing || removeDuplicates;

  async function handleExecutePipeline() {
    const payload: CleaningPipelineRequestPayload = {
      drop_missing: {
        drop_columns: dropColumns,
        drop_rows_any_missing: dropRowsAnyMissing,
        drop_rows_subset: [],
      },
      imputations,
      duplicates: {
        remove_duplicates: removeDuplicates,
        subset: null,
        keep: duplicateKeep,
      },
      type_conversions: typeConversions,
      categorical_standardisation: catRules,
      outlier_treatments: outlierRules,
      numerical_scaling: scalingRules,
      output_format: outputFormat,
    };
    setConfirmOpen(false);
    await onRunCleaning(payload);
    setActiveTab("report");
  }

  function handleRequestExecute() {
    if (hasDestructiveOps) {
      setConfirmOpen(true);
      return;
    }
    void handleExecutePipeline();
  }

  const tabItems: TabItem<PrepTab>[] = [
    {
      id: "configure",
      label: "Pipeline Builder",
      icon: <Wrench className="h-3.5 w-3.5" />,
      badge: selectedOperationsCount,
    },
    {
      id: "report",
      label: "Cleaning Report & Diff",
      icon: <History className="h-3.5 w-3.5" />,
      badge: report ? report.operations_performed.length : undefined,
    },
    {
      id: "preview",
      label: "Prepared Preview",
      icon: <Download className="h-3.5 w-3.5" />,
      badge: report ? report.rows_after : undefined,
    },
  ];

  const effectiveImpCol = impCol || allColNames[0] || "";
  const effectiveConvCol = convCol || allColNames[0] || "";
  const effectiveCatCol = catCol || textColNames[0] || allColNames[0] || "";
  const effectiveOutCol = outCol || numericColNames[0] || "";
  const effectiveScaleCol = scaleCol || numericColNames[0] || "";

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Editorial Preparation Lab Header */}
      <EditorialHeading
        eyebrow="PREPARATION LAB"
        title="Data Cleaning & Preparation"
        subtitle="Explicit, reproducible transformations. Original uploaded datasets remain strictly immutable."
        badges={
          <>
            <Badge variant="teal" mono>
              Original: {overview.dataset_name} ({overview.dataset_id.slice(0, 8)})
            </Badge>
            {report && (
              <Badge variant="cyan" mono>
                Prepared: {report.prepared_dataset_name} ({report.prepared_dataset_id.slice(0, 8)})
              </Badge>
            )}
          </>
        }
        actions={
          <>
            {report && (
              <a
                href={getPreparedDownloadUrl(overview.dataset_id, report.prepared_dataset_id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#91B9D9]/35 bg-[#91B9D9]/15 px-3 py-2 text-xs font-medium text-[#B8D4EA] transition hover:bg-[#91B9D9]/25"
              >
                <Download className="h-3.5 w-3.5" />
                Download {report.prepared_dataset_name}
              </a>
            )}
            <Button
              variant="primary"
              loading={running}
              disabled={selectedOperationsCount === 0}
              icon={<Play className="h-3.5 w-3.5" />}
              onClick={handleRequestExecute}
            >
              Run Cleaning Pipeline ({selectedOperationsCount})
            </Button>
          </>
        }
      />

      {error && <ErrorState title="Cleaning Pipeline Error" message={error} onRetry={onRetry} />}

      <Tabs items={tabItems} activeId={activeTab} onChange={setActiveTab} />

      {/* TAB 1: Explicit Pipeline Configuration */}
      {activeTab === "configure" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            {/* Backend Cleaning Recommendations */}
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Recommended Operations</CardTitle>
                  <CardDescription>
                    Detected from actual dataset inspection. Click Add to queue any suggestion.
                  </CardDescription>
                </div>
                <Sparkles className="h-4 w-4 text-violet-400" />
              </CardHeader>
              <CardContent>
                {!recommendations || recommendations.recommended_operations.length === 0 ? (
                  <p className="py-4 text-center text-xs va-text-muted">
                    No automatic remediation recommendations detected for this dataset.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {recommendations.recommended_operations.map((op, idx) => (
                      <div
                        key={idx}
                        className="flex flex-col justify-between gap-3 rounded-xl border va-border va-elevated p-3.5 sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <Badge variant="violet" mono>
                              {op.operation}
                            </Badge>
                            {op.target && (
                              <Badge variant="cyan" mono>
                                {op.target}
                              </Badge>
                            )}
                          </div>
                          <p className="mt-1.5 text-xs va-text-secondary">{op.reason}</p>
                        </div>
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<Plus className="h-3 w-3" />}
                          onClick={() => applyRecommendedOp(op)}
                        >
                          Add
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Missing Values & Duplicates */}
            <div className="grid gap-6 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Missing-Value Imputation</CardTitle>
                    <CardDescription>Mean, median, mode, or constant fill</CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <SelectInput
                    label="Column"
                    value={effectiveImpCol}
                    onChange={(e) => setImpCol(e.target.value)}
                  >
                    {allColNames.map((col) => (
                      <option key={col} value={col}>
                        {col}
                      </option>
                    ))}
                  </SelectInput>
                  <SelectInput
                    label="Strategy"
                    value={impStrategy}
                    onChange={(e) =>
                      setImpStrategy(e.target.value as ImputationRuleInput["strategy"])
                    }
                  >
                    <option value="median">Median (numerical)</option>
                    <option value="mean">Mean (numerical)</option>
                    <option value="mode">Mode (most frequent)</option>
                    <option value="constant">Constant fill value</option>
                  </SelectInput>
                  {impStrategy === "constant" && (
                    <TextInput
                      label="Fill Value"
                      value={impFillVal}
                      onChange={(e) => setImpFillVal(e.target.value)}
                      placeholder="e.g. Unknown or 0"
                    />
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Plus className="h-3 w-3" />}
                    onClick={() => {
                      if (!effectiveImpCol) return;
                      if (impStrategy === "constant" && !impFillVal.trim()) return;
                      setImputations((prev) => [
                        ...prev.filter((r) => r.column !== effectiveImpCol),
                        {
                          column: effectiveImpCol,
                          strategy: impStrategy,
                          fill_value: impStrategy === "constant" ? impFillVal : undefined,
                        },
                      ]);
                    }}
                  >
                    Queue Imputation
                  </Button>

                  <div className="border-t va-border pt-3 space-y-2.5">
                    <CheckboxControl
                      checked={dropRowsAnyMissing}
                      onChange={setDropRowsAnyMissing}
                      label="Drop rows containing any missing values"
                      description="Explicitly removes incomplete rows"
                    />
                    <div className="space-y-1.5">
                      <span className="block text-xs font-medium va-text-secondary">
                        Drop specific columns
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {allColNames.map((col) => {
                          const marked = dropColumns.includes(col);
                          return (
                            <button
                              key={col}
                              type="button"
                              onClick={() =>
                                setDropColumns((prev) =>
                                  marked ? prev.filter((c) => c !== col) : [...prev, col]
                                )
                              }
                              className={`rounded-md border px-2 py-1 font-mono text-[11px] transition ${
                                marked
                                  ? "border-rose-500/45 bg-rose-500/20 text-rose-200"
                                  : "va-border va-elevated va-text-muted hover:text-slate-200"
                              }`}
                            >
                              {marked ? `× ${col}` : col}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Duplicates &amp; Type Conversions</CardTitle>
                    <CardDescription>Explicit deduplication and safe casting</CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2.5 rounded-xl border va-border va-elevated p-3">
                    <CheckboxControl
                      checked={removeDuplicates}
                      onChange={setRemoveDuplicates}
                      label="Remove exact duplicate rows"
                      description={`${overview.duplicate_row_count} duplicate row(s) detected`}
                    />
                    {removeDuplicates && (
                      <SelectInput
                        label="Keep occurrence"
                        value={duplicateKeep}
                        onChange={(e) => setDuplicateKeep(e.target.value as "first" | "last")}
                      >
                        <option value="first">Keep first</option>
                        <option value="last">Keep last</option>
                      </SelectInput>
                    )}
                  </div>

                  <div className="space-y-3 border-t va-border pt-3">
                    <SelectInput
                      label="Convert Column Type"
                      value={effectiveConvCol}
                      onChange={(e) => setConvCol(e.target.value)}
                    >
                      {allColNames.map((col) => (
                        <option key={col} value={col}>
                          {col}
                        </option>
                      ))}
                    </SelectInput>
                    <SelectInput
                      label="Target Type"
                      value={convTarget}
                      onChange={(e) =>
                        setConvTarget(e.target.value as TypeConversionRuleInput["target_type"])
                      }
                    >
                      <option value="float">Float (numeric)</option>
                      <option value="int">Integer (exact)</option>
                      <option value="datetime">Datetime</option>
                      <option value="boolean">Boolean</option>
                      <option value="string">String</option>
                    </SelectInput>
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<Plus className="h-3 w-3" />}
                      onClick={() => {
                        if (!effectiveConvCol) return;
                        setTypeConversions((prev) => [
                          ...prev.filter((r) => r.column !== effectiveConvCol),
                          { column: effectiveConvCol, target_type: convTarget },
                        ]);
                      }}
                    >
                      Queue Type Conversion
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Categorical Standardisation, Scaling & Outlier Capping */}
            <div className="grid gap-6 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Categorical Standardisation</CardTitle>
                    <CardDescription>Whitespace and case normalization</CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <SelectInput
                    label="Text Column"
                    value={effectiveCatCol}
                    onChange={(e) => setCatCol(e.target.value)}
                  >
                    {allColNames.map((col) => (
                      <option key={col} value={col}>
                        {col}
                      </option>
                    ))}
                  </SelectInput>
                  <SelectInput
                    label="Text Case"
                    value={catCase}
                    onChange={(e) =>
                      setCatCase(e.target.value as CategoricalStandardisationRuleInput["case"])
                    }
                  >
                    <option value="none">Preserve existing case</option>
                    <option value="lower">lowercase</option>
                    <option value="upper">UPPERCASE</option>
                    <option value="title">Title Case</option>
                  </SelectInput>
                  <CheckboxControl
                    checked={catStrip}
                    onChange={setCatStrip}
                    label="Strip leading/trailing whitespace"
                  />
                  <CheckboxControl
                    checked={catNormWs}
                    onChange={setCatNormWs}
                    label="Collapse repeated internal spaces"
                  />
                  <CheckboxControl
                    checked={catNormNulls}
                    onChange={setCatNormNulls}
                    label="Normalize missing text tokens (N/A, null)"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Plus className="h-3 w-3" />}
                    onClick={() => {
                      if (!effectiveCatCol) return;
                      setCatRules((prev) => [
                        ...prev.filter((r) => r.column !== effectiveCatCol),
                        {
                          column: effectiveCatCol,
                          strip_whitespace: catStrip,
                          normalize_whitespace: catNormWs,
                          case: catCase,
                          normalize_missing_tokens: catNormNulls,
                        },
                      ]);
                    }}
                  >
                    Queue Standardisation
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Numerical Scaling &amp; Outlier Capping</CardTitle>
                    <CardDescription>scikit-learn scalers and IQR fence capping</CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {numericColNames.length === 0 ? (
                    <p className="text-xs va-text-muted">
                      No numerical columns currently available (convert text columns to numeric first if needed).
                    </p>
                  ) : (
                    <>
                      <div className="space-y-2.5">
                        <SelectInput
                          label="Scale Numerical Column"
                          value={effectiveScaleCol}
                          onChange={(e) => setScaleCol(e.target.value)}
                        >
                          {numericColNames.map((col) => (
                            <option key={col} value={col}>
                              {col}
                            </option>
                          ))}
                        </SelectInput>
                        <SelectInput
                          label="Scaler"
                          value={scaleMethod}
                          onChange={(e) =>
                            setScaleMethod(e.target.value as ScalingRuleInput["method"])
                          }
                        >
                          <option value="standard">StandardScaler (Z-score)</option>
                          <option value="minmax">MinMaxScaler ([0, 1])</option>
                          <option value="robust">RobustScaler (Median / IQR)</option>
                        </SelectInput>
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<Plus className="h-3 w-3" />}
                          onClick={() => {
                            if (!effectiveScaleCol) return;
                            setScalingRules((prev) => [
                              ...prev.filter((r) => r.column !== effectiveScaleCol),
                              { column: effectiveScaleCol, method: scaleMethod },
                            ]);
                          }}
                        >
                          Queue Scaling
                        </Button>
                      </div>

                      <div className="border-t va-border pt-3 space-y-2.5">
                        <SelectInput
                          label="IQR Outlier Capping Column"
                          value={effectiveOutCol}
                          onChange={(e) => setOutCol(e.target.value)}
                        >
                          {numericColNames.map((col) => (
                            <option key={col} value={col}>
                              {col}
                            </option>
                          ))}
                        </SelectInput>
                        <TextInput
                          label="IQR Multiplier"
                          type="number"
                          step="0.1"
                          min="0.5"
                          max="5"
                          value={outMult}
                          onChange={(e) => setOutMult(e.target.value)}
                        />
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<Plus className="h-3 w-3" />}
                          onClick={() => {
                            if (!effectiveOutCol) return;
                            const mult = Number(outMult) || 1.5;
                            setOutlierRules((prev) => [
                              ...prev.filter((r) => r.column !== effectiveOutCol),
                              { column: effectiveOutCol, method: "iqr_cap", iqr_multiplier: mult },
                            ]);
                          }}
                        >
                          Queue IQR Capping
                        </Button>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Right Rail: Queued Operations Summary */}
          <div className="lg:col-span-4">
            <Card className="sticky top-22">
              <CardHeader>
                <div>
                  <CardTitle>Selected Operations Summary</CardTitle>
                  <CardDescription>Executed in deterministic order</CardDescription>
                </div>
                <Badge variant="violet" mono>
                  {selectedOperationsCount}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-4">
                <SelectInput
                  label="Prepared Output Format"
                  value={outputFormat}
                  onChange={(e) => setOutputFormat(e.target.value as "csv" | "xlsx")}
                >
                  <option value="csv">CSV (.csv)</option>
                  <option value="xlsx">Excel (.xlsx)</option>
                </SelectInput>

                {selectedOperationsCount === 0 ? (
                  <div className="rounded-xl border border-dashed va-border va-elevated p-5 text-center text-xs va-text-muted">
                    Select operations from recommendations or the builders to stage your cleaning pipeline.
                  </div>
                ) : (
                  <div className="space-y-2 text-xs">
                    {dropColumns.map((col) => (
                      <div
                        key={`drop-${col}`}
                        className="flex items-center justify-between rounded-lg border va-border va-elevated px-3 py-2"
                      >
                        <span>
                          Drop column <strong className="font-mono">{col}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => setDropColumns((p) => p.filter((c) => c !== col))}
                          aria-label={`Remove drop ${col}`}
                          className="text-rose-300 hover:text-rose-200"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    {dropRowsAnyMissing && (
                      <div className="flex items-center justify-between rounded-lg border va-border va-elevated px-3 py-2">
                        <span>Drop rows with missing values</span>
                        <button
                          type="button"
                          onClick={() => setDropRowsAnyMissing(false)}
                          className="text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                    {removeDuplicates && (
                      <div className="flex items-center justify-between rounded-lg border va-border va-elevated px-3 py-2">
                        <span>Deduplicate (keep {duplicateKeep})</span>
                        <button
                          type="button"
                          onClick={() => setRemoveDuplicates(false)}
                          className="text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                    {catRules.map((r) => (
                      <div
                        key={`cat-${r.column}`}
                        className="flex items-center justify-between rounded-lg border va-border va-elevated px-3 py-2"
                      >
                        <span>
                          Standardise <strong className="font-mono">{r.column}</strong> ({r.case})
                        </span>
                        <button
                          type="button"
                          onClick={() => setCatRules((p) => p.filter((x) => x.column !== r.column))}
                          className="text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    {typeConversions.map((r) => (
                      <div
                        key={`conv-${r.column}`}
                        className="flex items-center justify-between rounded-lg border va-border va-elevated px-3 py-2"
                      >
                        <span>
                          Cast <strong className="font-mono">{r.column}</strong> → {r.target_type}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setTypeConversions((p) => p.filter((x) => x.column !== r.column))
                          }
                          className="text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    {imputations.map((r) => (
                      <div
                        key={`imp-${r.column}`}
                        className="flex items-center justify-between rounded-lg border va-border va-elevated px-3 py-2"
                      >
                        <span>
                          Impute <strong className="font-mono">{r.column}</strong> ({r.strategy})
                        </span>
                        <button
                          type="button"
                          onClick={() => setImputations((p) => p.filter((x) => x.column !== r.column))}
                          className="text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    {outlierRules.map((r) => (
                      <div
                        key={`out-${r.column}`}
                        className="flex items-center justify-between rounded-lg border va-border va-elevated px-3 py-2"
                      >
                        <span>
                          IQR cap <strong className="font-mono">{r.column}</strong> (×{r.iqr_multiplier})
                        </span>
                        <button
                          type="button"
                          onClick={() => setOutlierRules((p) => p.filter((x) => x.column !== r.column))}
                          className="text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    {scalingRules.map((r) => (
                      <div
                        key={`scale-${r.column}`}
                        className="flex items-center justify-between rounded-lg border va-border va-elevated px-3 py-2"
                      >
                        <span>
                          Scale <strong className="font-mono">{r.column}</strong> ({r.method})
                        </span>
                        <button
                          type="button"
                          onClick={() => setScalingRules((p) => p.filter((x) => x.column !== r.column))}
                          className="text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <Button
                  className="w-full"
                  loading={running}
                  disabled={selectedOperationsCount === 0}
                  icon={<Play className="h-3.5 w-3.5" />}
                  onClick={handleRequestExecute}
                >
                  Run Cleaning Pipeline
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: Before-and-After Cleaning Report */}
      {activeTab === "report" &&
        (!report ? (
          <EmptyState
            title="No cleaning report generated yet"
            description="Configure your desired cleaning operations and run the pipeline to inspect before-and-after metrics and fitted parameters."
            actionLabel="Go to Pipeline Builder"
            onAction={() => setActiveTab("configure")}
          />
        ) : (
          <div className="space-y-6">
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card className="p-5">
                <p className="text-xs va-text-muted">Rows (Before → After)</p>
                <p className="mt-2 flex items-center gap-2 font-mono text-xl font-semibold">
                  <span>{formatInteger(report.rows_before)}</span>
                  <ArrowRight className="h-4 w-4 text-teal-400" />
                  <span className="text-teal-300">{formatInteger(report.rows_after)}</span>
                </p>
              </Card>
              <Card className="p-5">
                <p className="text-xs va-text-muted">Columns (Before → After)</p>
                <p className="mt-2 flex items-center gap-2 font-mono text-xl font-semibold">
                  <span>{report.columns_before}</span>
                  <ArrowRight className="h-4 w-4 text-teal-400" />
                  <span className="text-teal-300">{report.columns_after}</span>
                </p>
              </Card>
              <Card className="p-5">
                <p className="text-xs va-text-muted">Missing Values</p>
                <p className="mt-2 flex items-center gap-2 font-mono text-xl font-semibold">
                  <span>{formatInteger(report.missing_values_before)}</span>
                  <ArrowRight className="h-4 w-4 text-teal-400" />
                  <span className="text-teal-300">
                    {formatInteger(report.missing_values_after)}
                  </span>
                </p>
              </Card>
              <Card className="p-5">
                <p className="text-xs va-text-muted">Duplicates</p>
                <p className="mt-2 flex items-center gap-2 font-mono text-xl font-semibold">
                  <span>{formatInteger(report.duplicate_count_before)}</span>
                  <ArrowRight className="h-4 w-4 text-teal-400" />
                  <span className="text-teal-300">
                    {formatInteger(report.duplicate_count_after)}
                  </span>
                </p>
              </Card>
            </section>

            <div className="grid gap-6 lg:grid-cols-12">
              <Card className="lg:col-span-7">
                <CardHeader>
                  <div>
                    <CardTitle>Transformation History</CardTitle>
                    <CardDescription>
                      Prepared ID: {report.prepared_dataset_id.slice(0, 12)}
                    </CardDescription>
                  </div>
                  <Badge variant="teal" mono>
                    {report.transformation_history.length} steps
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {report.transformation_history.map((step, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border va-border va-elevated p-3 font-mono text-[11px]"
                    >
                      <span className="text-violet-300">
                        Step {String(step.step ?? idx + 1)} · {String(step.operation)}
                      </span>
                      <pre className="mt-1.5 overflow-x-auto text-[10px] va-text-secondary">
                        {JSON.stringify(step, null, 2)}
                      </pre>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card className="lg:col-span-5">
                <CardHeader>
                  <div>
                    <CardTitle>Type Changes &amp; Fitted Scalers</CardTitle>
                    <CardDescription>Reproducible transformation parameters</CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4 text-xs">
                  {report.data_type_changes.length > 0 && (
                    <div className="space-y-2">
                      <p className="font-semibold va-text-secondary">Data Type Changes</p>
                      {report.data_type_changes.map((c) => (
                        <div
                          key={c.column}
                          className="flex items-center justify-between rounded-lg border va-border va-elevated px-3 py-2 font-mono"
                        >
                          <span>{c.column}</span>
                          <span className="text-cyan-300">
                            {c.previous_dtype} → {c.new_dtype}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {report.scaling_summary.length > 0 && (
                    <div className="space-y-2">
                      <p className="font-semibold va-text-secondary">Fitted Scaling Parameters</p>
                      {report.scaling_summary.map((s) => (
                        <div
                          key={s.column}
                          className="rounded-lg border va-border va-elevated p-3 font-mono text-[11px]"
                        >
                          <p className="text-teal-300">
                            {s.column} ({s.method})
                          </p>
                          <p className="mt-1 va-text-muted">
                            {JSON.stringify(s.fitted_parameters)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {report.warnings_and_limitations.length > 0 && (
                    <div className="space-y-2">
                      <p className="font-semibold text-amber-300">Warnings</p>
                      {report.warnings_and_limitations.map((w, idx) => (
                        <p
                          key={idx}
                          className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-2.5 text-amber-200"
                        >
                          {w}
                        </p>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        ))}

      {/* TAB 3: Prepared Dataset Preview */}
      {activeTab === "preview" &&
        (!report || !preparedPreview ? (
          <EmptyState
            title="No prepared dataset preview available"
            description="Run the cleaning pipeline first to preview and download the prepared output."
            actionLabel="Go to Pipeline Builder"
            onAction={() => setActiveTab("configure")}
          />
        ) : (
          <Card>
            <CardHeader>
              <div>
                <CardTitle>{preparedPreview.dataset_name}</CardTitle>
                <CardDescription>
                  Showing rows {preparedPreview.pagination.start_row}–
                  {preparedPreview.pagination.end_row} of{" "}
                  {formatInteger(preparedPreview.pagination.total_rows)}
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!preparedPreview.pagination.has_previous || previewLoading}
                  onClick={() =>
                    onPagePreparedPreview(preparedPreview.pagination.page - 1)
                  }
                  icon={<ChevronLeft className="h-3.5 w-3.5" />}
                >
                  Prev
                </Button>
                <span className="font-mono text-xs va-text-secondary">
                  {preparedPreview.pagination.page} / {preparedPreview.pagination.total_pages}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!preparedPreview.pagination.has_next || previewLoading}
                  onClick={() =>
                    onPagePreparedPreview(preparedPreview.pagination.page + 1)
                  }
                  icon={<ChevronRight className="h-3.5 w-3.5" />}
                >
                  Next
                </Button>
              </div>
            </CardHeader>
            <DataTableWrapper>
              <DataTable>
                <DataTableHead>
                  <tr>
                    <th className="px-3 py-3 font-mono">#</th>
                    {preparedPreview.columns.map((col) => (
                      <th key={col.name} className="min-w-[130px] px-4 py-3">
                        <span className="block text-slate-200">{col.name}</span>
                        <span className="font-mono text-[10px] va-text-muted">{col.dtype}</span>
                      </th>
                    ))}
                  </tr>
                </DataTableHead>
                <DataTableBody>
                  {preparedPreview.rows.map((row) => (
                    <tr key={row.row_number}>
                      <td className="px-3 py-2.5 font-mono text-[11px] va-text-muted">
                        {row.row_number}
                      </td>
                      {preparedPreview.columns.map((col) => {
                        const v = row.values[col.name];
                        return (
                          <td key={col.name} className="max-w-[240px] truncate px-4 py-2.5 font-mono">
                            {v === null || v === undefined ? (
                              <span className="rounded bg-rose-500/10 px-1.5 py-0.5 text-[10px] italic text-rose-300">
                                null
                              </span>
                            ) : (
                              String(v)
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </DataTableBody>
              </DataTable>
            </DataTableWrapper>
          </Card>
        ))}
      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Confirm Destructive Cleaning Operations"
        subtitle="Review row/column removal operations before writing a prepared dataset"
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4 text-xs leading-relaxed va-text-secondary">
          <p>
            You have staged operations that remove columns or rows from the prepared copy
            (your original uploaded dataset remains unmodified):
          </p>
          <ul className="list-disc space-y-1 pl-5 text-slate-200">
            {dropColumns.length > 0 && (
              <li>
                Drop {dropColumns.length} column(s):{" "}
                <span className="font-mono text-amber-300">{dropColumns.join(", ")}</span>
              </li>
            )}
            {dropRowsAnyMissing && (
              <li>Drop every row containing one or more missing values.</li>
            )}
            {removeDuplicates && (
              <li>Remove exact duplicate rows (keep {duplicateKeep}).</li>
            )}
          </ul>
          <div className="flex justify-end gap-2 border-t va-border pt-3">
            <Button variant="ghost" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={running}
              icon={<Play className="h-3.5 w-3.5" />}
              onClick={() => void handleExecutePipeline()}
            >
              Confirm &amp; Execute Pipeline
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
