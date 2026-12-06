export type NavSection =
  | "overview"
  | "datasets"
  | "analysis"
  | "insights"
  | "preparation"
  | "ml"
  | "agent"
  | "verification"
  | "reports"
  | "settings";

export type DatasetSubTab = "workspace" | "overview" | "columns" | "quality";

export type SeverityLevel = "high" | "medium" | "low";

export type InferredKind = "numeric" | "categorical" | "boolean" | "datetime" | "text";

export interface DatasetListItem {
  dataset_id: string;
  dataset_name: string;
  file_type: string;
  file_size_bytes: number;
  uploaded_at: string;
  row_count: number;
  column_count: number;
  total_missing_values: number;
  total_missing_percentage: number;
  duplicate_row_count: number;
  quality_score: number;
  quality_status: string;
  detected_issues_count: number;
}

export interface DatasetListResponse {
  datasets: DatasetListItem[];
  supported_formats: string[];
  max_upload_mb: number;
}

export interface QualitySummary {
  quality_score: number;
  status_label: string;
  total_detected_issues: number;
  high_severity_count: number;
  medium_severity_count: number;
  low_severity_count: number;
  total_recommendations: number;
}

export interface UploadDatasetResponse {
  message: string;
  dataset_id: string;
  dataset_name: string;
  file_type: string;
  file_size_bytes: number;
  uploaded_at: string;
  summary: {
    row_count: number;
    column_count: number;
    total_missing_values: number;
    total_missing_percentage: number;
    duplicate_row_count: number;
    duplicate_row_percentage: number;
    memory_usage_bytes: number;
  };
  quality_summary: QualitySummary;
}

export interface DatasetOverview {
  dataset_id: string;
  dataset_name: string;
  file_type: string;
  file_size_bytes: number;
  uploaded_at: string;
  row_count: number;
  column_count: number;
  column_names: string[];
  total_cells: number;
  total_missing_values: number;
  total_missing_percentage: number;
  duplicate_row_count: number;
  duplicate_row_percentage: number;
  memory_usage_bytes: number;
  quality_summary: QualitySummary;
}

export interface PreviewColumnInfo {
  name: string;
  dtype: string;
  inferred_kind: InferredKind;
  missing_count: number;
  missing_percentage: number;
  unique_count: number;
}

export interface PreviewRow {
  row_number: number;
  values: Record<string, string | number | boolean | null>;
}

export interface PaginationInfo {
  page: number;
  page_size: number;
  total_rows: number;
  total_pages: number;
  start_row: number;
  end_row: number;
  has_next: boolean;
  has_previous: boolean;
}

export interface DatasetPreviewResponse {
  dataset_id: string;
  dataset_name: string;
  columns: PreviewColumnInfo[];
  rows: PreviewRow[];
  pagination: PaginationInfo;
  summary: {
    dataset_id: string;
    dataset_name: string;
    file_type: string;
    file_size_bytes: number;
    uploaded_at: string;
    row_count: number;
    column_count: number;
    total_missing_values: number;
    total_missing_percentage: number;
    duplicate_row_count: number;
    duplicate_row_percentage: number;
    memory_usage_bytes: number;
  };
  original_dataset_id?: string;
  prepared_dataset_id?: string;
}

export interface NumericStats {
  min: number | null;
  max: number | null;
  mean: number | null;
  median: number | null;
  std: number | null;
  q25: number | null;
  q75: number | null;
  zeros_count: number;
  negative_count: number;
}

export interface TopValueItem {
  value: string | number | boolean | null;
  count: number;
  percentage: number;
}

export interface CategoricalStats {
  most_frequent: string | number | boolean | null;
  most_frequent_count: number;
  avg_length: number | null;
  top_values: TopValueItem[];
}

export interface DatetimeStats {
  min: string | null;
  max: string | null;
}

export interface ColumnProfile {
  name: string;
  dtype: string;
  inferred_kind: InferredKind;
  non_null_count: number;
  missing_count: number;
  missing_percentage: number;
  unique_count: number;
  memory_usage_bytes: number;
  numeric_stats: NumericStats | null;
  categorical_stats: CategoricalStats | null;
  datetime_stats: DatetimeStats | null;
}

export interface DatasetProfile {
  dataset_id: string;
  dataset_name: string;
  file_type: string;
  file_size_bytes: number;
  uploaded_at: string;
  row_count: number;
  column_count: number;
  column_names: string[];
  total_cells: number;
  total_missing_values: number;
  total_missing_percentage: number;
  duplicate_row_count: number;
  duplicate_row_percentage: number;
  memory_usage_bytes: number;
  columns: ColumnProfile[];
}

export interface MissingColumnDetail {
  column: string;
  missing_count: number;
  missing_percentage: number;
  severity: SeverityLevel;
}

export interface MissingSummary {
  total_missing_values: number;
  total_missing_percentage: number;
  columns_with_missing: number;
  high_missing_columns_count: number;
  columns: MissingColumnDetail[];
}

export interface DuplicateSummary {
  duplicate_row_count: number;
  duplicate_row_percentage: number;
  total_rows: number;
  unique_rows: number;
}

export interface ConstantColumnInfo {
  column: string;
  unique_count: number;
  all_null: boolean;
}

export interface QualityIssue {
  id: string;
  category: string;
  severity: SeverityLevel;
  title: string;
  description: string;
  column: string | null;
  affected_count: number;
  affected_percentage: number;
  evidence: string;
}

export interface QualityRecommendation {
  id: string;
  category: string;
  priority: "advisory" | "info";
  title: string;
  description: string;
  column: string | null;
  evidence: string;
}

export interface DatasetQuality {
  dataset_id: string;
  dataset_name: string;
  summary: QualitySummary;
  missing_summary: MissingSummary;
  duplicate_summary: DuplicateSummary;
  constant_columns: ConstantColumnInfo[];
  detected_issues: QualityIssue[];
  recommendations: QualityRecommendation[];
}

/* ---------------- Phase 3: Autonomous Analysis Types ---------------- */

export interface HistogramBin {
  bin_start: number | null;
  bin_end: number | null;
  count: number;
}

export interface NumericalColumnAnalysis {
  column: string;
  dtype: string;
  count: number;
  missing_count: number;
  missing_percentage: number;
  unique_count: number;
  is_constant: boolean;
  mean: number | null;
  median: number | null;
  mode: string | number | boolean | null;
  modes: (string | number | boolean | null)[];
  mode_frequency: number;
  std: number | null;
  variance: number | null;
  min: number | null;
  max: number | null;
  range: number | null;
  quartiles: {
    q25: number | null;
    q50: number | null;
    q75: number | null;
  };
  iqr: number | null;
  skewness: number | null;
  distribution_summary: {
    shape: string;
    zeros_count: number;
    negative_count: number;
    positive_count: number;
    histogram: HistogramBin[];
  };
  method: string;
}

export interface CategoryFrequencyItem {
  value: string | number | boolean | null;
  count: number;
  proportion: number;
  percentage: number;
}

export interface CategoricalColumnAnalysis {
  column: string;
  dtype: string;
  count: number;
  missing_count: number;
  missing_percentage: number;
  unique_count: number;
  is_constant: boolean;
  is_high_cardinality: boolean;
  most_frequent: CategoryFrequencyItem | null;
  least_frequent: CategoryFrequencyItem | null;
  frequency_distribution: CategoryFrequencyItem[];
  truncated_categories_count: number;
  method: string;
}

export interface CorrelationPair {
  column_a: string;
  column_b: string;
  overlapping_rows: number;
  pearson_r: number | null;
  pearson_p_value: number | null;
  spearman_rho: number | null;
  spearman_p_value: number | null;
  recommended_method: "pearson" | "spearman";
  strength: string;
  direction: string;
}

export interface CorrelationAnalysis {
  status: string;
  eligible_columns: string[];
  excluded_columns: { column: string; reason: string }[];
  pearson_matrix: Record<string, Record<string, number | null>>;
  spearman_matrix: Record<string, Record<string, number | null>>;
  pairs: CorrelationPair[];
  strong_positive_relationships: CorrelationPair[];
  strong_negative_relationships: CorrelationPair[];
  warnings: string[];
  methods: string[];
}

export interface OutlierColumnReport {
  column: string;
  status: string;
  non_null_count: number;
  q1: number | null;
  q3: number | null;
  iqr: number | null;
  lower_fence: number | null;
  upper_fence: number | null;
  outlier_count: number;
  outlier_percentage: number;
  below_lower_count: number;
  above_upper_count: number;
  sample_outliers: (number | null)[];
  method: string;
}

export interface OutlierAnalysis {
  method: string;
  iqr_multiplier: number;
  columns_analyzed: number;
  columns_with_outliers: number;
  total_outliers_detected: number;
  columns: OutlierColumnReport[];
  warnings: string[];
}

export interface DateColumnAnalysis {
  column: string;
  source_dtype: string;
  detection_method: string;
  total_rows: number;
  valid_date_count: number;
  missing_count: number;
  invalid_date_count: number;
  min_date: string;
  max_date: string;
  range_days: number;
  range_summary: string;
  monotonic_order: string;
  method: string;
}

export interface AutomatedInsight {
  id: string;
  category: string;
  importance: "high" | "medium" | "info";
  description: string;
  columns: string[];
  calculated_values: Record<string, unknown>;
  method: string;
  supporting_evidence: string;
}

export interface AnalysisReport {
  dataset_id: string;
  generated_at: string;
  analysis_version: string;
  dataset_overview: {
    dataset_id: string;
    dataset_name: string;
    file_type: string;
    row_count: number;
    column_count: number;
    total_missing_values: number;
    total_missing_percentage: number;
    duplicate_row_count: number;
    duplicate_row_percentage: number;
  };
  numerical_analysis: {
    numerical_columns_count: number;
    columns: NumericalColumnAnalysis[];
    warnings: string[];
    method: string;
  };
  categorical_analysis: {
    categorical_columns_count: number;
    columns: CategoricalColumnAnalysis[];
    warnings: string[];
    method: string;
  };
  correlation_analysis: CorrelationAnalysis;
  outlier_analysis: OutlierAnalysis;
  date_analysis: {
    date_columns_count: number;
    detected_columns: string[];
    columns: DateColumnAnalysis[];
    warnings: string[];
    method: string;
  };
  automated_insights: AutomatedInsight[];
  warnings_and_limitations: string[];
}

/* ---------------- Phase 4: Data Cleaning & Preparation Types ---------------- */

export interface CleaningRecommendations {
  dataset_id: string;
  dataset_name: string;
  row_count: number;
  column_count: number;
  missing_values: {
    column: string;
    dtype: string;
    missing_count: number;
    missing_percentage: number;
    all_null: boolean;
    suggested_action: string;
  }[];
  duplicate_summary: {
    duplicate_row_count: number;
    duplicate_row_percentage: number;
  };
  type_conversion_candidates: {
    column: string;
    current_dtype: string;
    suggested_target_type: "float" | "datetime" | "int" | "boolean" | "string";
    parseable_rate: number;
    invalid_value_count: number;
  }[];
  categorical_standardisation_candidates: {
    column: string;
    has_leading_trailing_or_multi_whitespace: boolean;
    has_case_inconsistency: boolean;
    distinct_raw: number;
    distinct_lowercased: number;
  }[];
  outlier_treatment_candidates: {
    column: string;
    outlier_count: number;
    outlier_percentage: number;
    lower_fence: number;
    upper_fence: number;
  }[];
  scaling_candidates: {
    column: string;
    dtype: string;
    available_methods: ("minmax" | "standard" | "robust")[];
  }[];
  recommended_operations: {
    operation: string;
    target: string | null;
    reason: string;
    suggested_config: Record<string, unknown>;
  }[];
}

export interface ImputationRuleInput {
  column: string;
  strategy: "mean" | "median" | "mode" | "constant";
  fill_value?: string | number | boolean | null;
}

export interface TypeConversionRuleInput {
  column: string;
  target_type: "int" | "float" | "numeric" | "string" | "boolean" | "datetime";
}

export interface CategoricalStandardisationRuleInput {
  column: string;
  strip_whitespace: boolean;
  normalize_whitespace: boolean;
  case: "none" | "lower" | "upper" | "title";
  normalize_missing_tokens: boolean;
}

export interface OutlierTreatmentRuleInput {
  column: string;
  method: "iqr_cap";
  iqr_multiplier: number;
}

export interface ScalingRuleInput {
  column: string;
  method: "minmax" | "standard" | "robust";
  feature_range?: [number, number];
}

export interface CleaningPipelineRequestPayload {
  drop_missing: {
    drop_columns: string[];
    drop_rows_any_missing: boolean;
    drop_rows_subset: string[];
  };
  imputations: ImputationRuleInput[];
  duplicates: {
    remove_duplicates: boolean;
    subset?: string[] | null;
    keep: "first" | "last";
  };
  type_conversions: TypeConversionRuleInput[];
  categorical_standardisation: CategoricalStandardisationRuleInput[];
  outlier_treatments: OutlierTreatmentRuleInput[];
  numerical_scaling: ScalingRuleInput[];
  output_format?: "csv" | "xlsx" | null;
}

export interface CleaningReport {
  original_dataset_id: string;
  prepared_dataset_id: string;
  original_dataset_name: string;
  prepared_dataset_name: string;
  output_format: "csv" | "xlsx";
  generated_at: string;
  operations_performed: string[];
  parameters_used: Record<string, unknown>;
  rows_before: number;
  rows_after: number;
  columns_before: number;
  columns_after: number;
  missing_values_before: number;
  missing_values_after: number;
  duplicate_count_before: number;
  duplicate_count_after: number;
  data_type_changes: {
    column: string;
    previous_dtype: string;
    new_dtype: string;
    target_type: string;
    converted_non_null_count: number;
  }[];
  outlier_treatment_summary: {
    column: string;
    method: string;
    iqr_multiplier: number;
    status: string;
    affected_rows_count: number;
    capped_low_count: number;
    capped_high_count: number;
    lower_fence: number | null;
    upper_fence: number | null;
  }[];
  scaling_summary: {
    column: string;
    method: string;
    scaled_non_null_count: number;
    fitted_parameters: Record<string, unknown>;
  }[];
  warnings_and_limitations: string[];
  transformation_history: Record<string, unknown>[];
}

/* ---------------- Phase 5: Machine Learning Types ---------------- */

export type MLTaskType = "classification" | "regression";
export type MLTaskChoice = "auto" | MLTaskType;

export interface MLCandidateTarget {
  column: string;
  dtype: string;
  recommended_task: MLTaskType;
  reason: string;
  non_null_count: number;
  missing_count: number;
  unique_count: number;
  min_class_count?: number | null;
  recommended_models: string[];
  sample_values: unknown[];
}

export interface MLRecommendations {
  dataset_id: string;
  dataset_name: string;
  source_kind: "raw" | "prepared" | "uploaded_dataset" | "prepared_dataset";
  row_count: number;
  column_count: number;
  ml_ready: boolean;
  candidate_targets: MLCandidateTarget[];
  default_usable_features: string[];
  excluded_features: { column: string; reason: string }[];
  available_classification_models: string[];
  available_regression_models: string[];
  default_split_config: {
    test_size: number;
    random_state: number;
    cv_folds: number;
  };
  warnings: string[];
}

export interface MLTrainRequestPayload {
  target_column: string;
  feature_columns?: string[] | null;
  task_type: MLTaskChoice;
  models?: string[] | null;
  test_size: number;
  random_state: number;
  numeric_imputation: "mean" | "median";
  categorical_imputation: "most_frequent" | "constant";
  scaling_strategy: "standard" | "minmax" | "robust" | "none";
  enable_cv: boolean;
  cv_folds: number;
}

export interface MLClassificationMetrics {
  accuracy: number | null;
  precision_weighted: number | null;
  recall_weighted: number | null;
  f1_weighted: number | null;
  precision_macro: number | null;
  recall_macro: number | null;
  f1_macro: number | null;
  roc_auc: number | null;
  confusion_matrix: {
    labels: (string | number | boolean)[];
    matrix: number[][];
  };
}

export interface MLRegressionMetrics {
  r2: number | null;
  rmse: number | null;
  mae: number | null;
  mse: number | null;
}

export interface MLModelResult {
  model_name: string;
  task_type: MLTaskType;
  is_baseline_dummy: boolean;
  metrics: Partial<MLClassificationMetrics & MLRegressionMetrics>;
  cross_validation: {
    enabled: boolean;
    folds: number;
    metric: string;
    mean: number | null;
    std: number | null;
    scores: number[];
  };
  feature_importance: {
    supported: boolean;
    method: string | null;
    features: {
      transformed_feature: string;
      original_feature: string;
      importance: number;
    }[];
    by_original_feature: {
      feature: string;
      importance: number;
    }[];
  };
  preprocessing: {
    numeric_features: string[];
    categorical_features: string[];
    numeric_imputation: string;
    categorical_imputation: string;
    scaling_strategy: string;
  };
}

export interface MLLeaderboardEntry {
  rank: number;
  model_name: string;
  is_baseline_dummy: boolean;
  primary_metric: string;
  primary_score: number | null;
  cv_mean: number | null;
  cv_std: number | null;
  beats_dummy_baseline: boolean | null;
  improvement_over_dummy: number | null;
  metrics: Partial<MLClassificationMetrics & MLRegressionMetrics>;
}

export interface MLComparisonSummary {
  primary_metric: string;
  dummy_baseline_model: string | null;
  dummy_baseline_score: number | null;
  best_model_name: string | null;
  best_model_score: number | null;
  best_non_dummy_model: string | null;
  leaderboard: MLLeaderboardEntry[];
}

export interface MLExperimentReport {
  experiment_id: string;
  dataset_id: string;
  dataset_name: string;
  source_kind: "raw" | "prepared" | "uploaded_dataset" | "prepared_dataset";
  created_at: string;
  ml_engine_version: string;
  task_type: MLTaskType;
  task_detection_reason: string;
  target_column: string;
  class_labels: (string | number | boolean)[];
  feature_columns: string[];
  numeric_features: string[];
  categorical_features: string[];
  split_config: {
    test_size: number;
    random_state: number;
    stratified: boolean;
    total_usable_rows: number;
    train_rows: number;
    test_rows: number;
    test_row_indices: number[];
  };
  preprocessing_config: {
    leakage_safe_fit_on_train_only: boolean;
    numeric_imputation: string;
    categorical_imputation: string;
    scaling_strategy: string;
    categorical_encoding: string;
  };
  models: MLModelResult[];
  comparison: MLComparisonSummary;
  warnings_and_limitations: string[];
  saved_model_artifacts?: Record<string, string>;
  integrity?: Record<string, unknown>;
}

export interface MLExperimentListResponse {
  dataset_id: string;
  experiments_count: number;
  experiments: {
    experiment_id: string;
    dataset_id: string;
    created_at: string;
    task_type: MLTaskType;
    target_column: string;
    best_model_name: string | null;
    best_model_score: number | null;
    primary_metric: string | null;
    models_count: number;
  }[];
}

export interface MLComparisonResponse {
  experiment_id: string;
  dataset_id: string;
  dataset_name: string;
  task_type: MLTaskType;
  target_column: string;
  comparison: MLComparisonSummary;
  warnings_and_limitations: string[];
}

export interface MLModelDetail {
  experiment_id: string;
  dataset_id: string;
  created_at: string;
  task_type: MLTaskType;
  target_column: string;
  feature_columns: string[];
  model_name: string;
  is_baseline_dummy: boolean;
  metrics: Partial<MLClassificationMetrics & MLRegressionMetrics>;
  cross_validation: MLModelResult["cross_validation"];
  feature_importance: MLModelResult["feature_importance"];
  preprocessing: MLModelResult["preprocessing"];
  artifact_saved: boolean;
  artifact_format: string | null;
}

/* ---------------- Phase 6: Evidence Verification Types ---------------- */

export type VerificationStatus = "PASS" | "WARNING" | "FAIL";

export interface VerificationCheck {
  check_id: string;
  phase: string;
  category: string;
  target: string;
  metric: string;
  expected_value: unknown;
  recomputed_value: unknown;
  difference: number | null;
  tolerance: number | null;
  status: VerificationStatus;
  details: string;
}

export interface EvidenceRecord {
  evidence_id: string;
  dataset_id: string;
  prepared_dataset_id?: string | null;
  source_phase: string;
  operation: string;
  category: string;
  claim: string;
  actual_value: unknown;
  supporting_parameters: Record<string, unknown>;
  source_artifact_ref: string;
  timestamp: string;
  dataset_fingerprint: string | null;
}

export interface VerificationLineage {
  original_dataset_id: string;
  original_dataset_name: string;
  original_sha256: string | null;
  analysis_verified: boolean;
  prepared_dataset_id: string | null;
  prepared_sha256: string | null;
  ml_experiments_verified: string[];
}

export interface VerificationReport {
  verification_id: string;
  dataset_id: string;
  dataset_name: string;
  verification_timestamp: string;
  overall_status: VerificationStatus;
  total_checks: number;
  passed_checks: number;
  warning_checks: number;
  failed_checks: number;
  lineage: VerificationLineage;
  detailed_checks: VerificationCheck[];
  evidence_references: string[];
  evidence_registry: EvidenceRecord[];
  limitations_and_warnings: string[];
}

export interface VerificationHistoryResponse {
  dataset_id: string;
  count: number;
  history: {
    verification_id: string;
    dataset_id: string;
    verification_timestamp: string;
    overall_status: VerificationStatus;
    total_checks: number;
    passed_checks: number;
    warning_checks: number;
    failed_checks: number;
    evidence_count: number;
  }[];
}

export interface EvidenceRegistryResponse {
  dataset_id: string;
  verification_id: string;
  verification_timestamp: string;
  evidence_count: number;
  evidence_registry: EvidenceRecord[];
}

/* ---------------- Phase 7: Autonomous AI Agent Types ---------------- */

export type WorkflowRunStatus =
  | "planned"
  | "running"
  | "completed"
  | "failed"
  | "cancelled"
  | "partial";

export type StepExecutionStatus =
  | "planned"
  | "running"
  | "completed"
  | "skipped"
  | "failed"
  | "cancelled";

export interface AgentToolDefinition {
  name: string;
  description: string;
  phase: string;
  retryable: boolean;
  input_schema: Record<string, unknown>;
  output_summary_schema: Record<string, unknown>;
}

export interface AgentToolsResponse {
  tools_count: number;
  tools: AgentToolDefinition[];
}

export interface AgentPlanRequestPayload {
  instruction: string;
  target_column?: string | null;
  feature_columns?: string[] | null;
  task_type?: MLTaskChoice;
  authorize_ml?: boolean;
  authorize_cleaning?: boolean;
  cleaning_operations?: CleaningPipelineRequestPayload | null;
  ml_models?: string[] | null;
  max_retries?: number;
}

export interface AgentRunRequestPayload extends AgentPlanRequestPayload {
  workflow_id?: string | null;
}

export interface PlannedStep {
  step_id: string;
  tool_name: string;
  description: string;
  depends_on: string[];
  parameters: Record<string, unknown>;
  expected_output: string;
  retryable: boolean;
}

export interface WorkflowPlan {
  workflow_id: string;
  dataset_id: string;
  user_instruction: string;
  planning_mode: "deterministic_rule_based";
  detected_intents: string[];
  steps: PlannedStep[];
  risks_and_limitations: string[];
  created_at: string;
}

export interface WorkflowStepExecution {
  step_id: string;
  tool_name: string;
  description: string;
  depends_on: string[];
  status: StepExecutionStatus;
  attempts: number;
  started_at: string | null;
  completed_at: string | null;
  duration_ms: number | null;
  error: string | null;
  error_code: string | null;
  output_summary: Record<string, unknown> | null;
}

export interface WorkflowLogEntry {
  timestamp: string;
  level: "INFO" | "WARNING" | "ERROR" | string;
  step_id: string | null;
  message: string;
}

export interface WorkflowAggregatedResults {
  dataset_information: {
    dataset_id: string;
    dataset_name: string;
    row_count: number;
    column_count: number;
  };
  user_instruction: string;
  execution_plan: {
    planning_mode: string;
    detected_intents: string[];
    step_count: number;
  };
  completed_steps: string[];
  step_statuses: Record<string, StepExecutionStatus>;
  analysis_summaries: Record<string, unknown> | null;
  cleaning_summaries: Record<string, unknown> | null;
  ml_evaluation_results: Record<string, unknown> | null;
  verification_results: Record<string, unknown> | null;
  evidence_references: string[];
  warnings: string[];
  limitations: string[];
  final_execution_status: WorkflowRunStatus;
}

export interface WorkflowStateRecord {
  workflow_id: string;
  dataset_id: string;
  user_instruction: string;
  status: WorkflowRunStatus;
  cancel_requested: boolean;
  max_retries: number;
  progress_percentage: number;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  plan: WorkflowPlan;
  steps: WorkflowStepExecution[];
  logs: WorkflowLogEntry[];
  results: WorkflowAggregatedResults | null;
}

export interface WorkflowRunResponse {
  workflow_id: string;
  dataset_id: string;
  status: WorkflowRunStatus;
  progress_percentage: number;
  created_at: string;
  completed_at: string | null;
  results: WorkflowAggregatedResults;
}

export interface WorkflowListResponse {
  dataset_id: string;
  count: number;
  workflows: {
    workflow_id: string;
    dataset_id: string;
    user_instruction: string;
    status: WorkflowRunStatus;
    progress_percentage: number;
    created_at: string;
    completed_at: string | null;
    steps_count: number;
  }[];
}

/* ---------------- Workspace Summary ---------------- */

export interface WorkspaceSummary {
  application: string;
  version: string;
  status: string;
  counts: {
    total_datasets: number;
    completed_analyses: number;
    prepared_datasets: number;
    available_ml_models: number | null;
    verification_reports: number;
    agent_workflows: number;
  };
  recent_datasets: DatasetListItem[];
  recent_analyses: {
    dataset_id: string;
    dataset_name: string;
    generated_at: string;
    row_count: number;
    column_count: number;
    insights_count: number;
    total_outliers_detected: number;
  }[];
  recent_preparations: {
    original_dataset_id: string;
    prepared_dataset_id: string;
    original_dataset_name: string;
    prepared_dataset_name: string;
    output_format: string;
    generated_at: string;
    operations_performed: string[];
    rows_before: number;
    rows_after: number;
    missing_values_before: number;
    missing_values_after: number;
  }[];
  recent_verifications: {
    verification_id: string;
    dataset_id: string;
    dataset_name: string;
    verification_timestamp: string;
    overall_status: VerificationStatus;
    total_checks: number;
    passed_checks: number;
    warning_checks: number;
    failed_checks: number;
    evidence_count: number;
  }[];
  recent_workflows: {
    workflow_id: string;
    dataset_id: string;
    user_instruction: string;
    status: WorkflowRunStatus;
    progress_percentage: number;
    created_at: string;
    completed_at: string | null;
    steps_count: number;
  }[];
  system_info: {
    supported_formats: string[];
    max_upload_mb: number;
    high_missing_threshold_pct: number;
    critical_missing_threshold_pct: number;
    ml_status: string;
    active_phases: string[];
  };
}
