import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import * as apiClient from "./api/client";
import type {
  AgentToolsResponse,
  AnalysisReport,
  CleaningRecommendations,
  CleaningReport,
  DatasetOverview,
  DatasetPreviewResponse,
  DatasetProfile,
  DatasetQuality,
  MLExperimentListResponse,
  MLExperimentReport,
  MLRecommendations,
  UploadDatasetResponse,
  VerificationHistoryResponse,
  VerificationReport,
  WorkflowListResponse,
  WorkflowPlan,
  WorkflowRunResponse,
  WorkflowStateRecord,
  WorkspaceSummary,
} from "./types/dataset";

vi.mock("./api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./api/client")>();
  return {
    ...actual,
    fetchWorkspaceSummary: vi.fn(),
    fetchHealthStatus: vi.fn(),
    fetchRecentDatasets: vi.fn(),
    uploadDataset: vi.fn(),
    fetchDatasetOverview: vi.fn(),
    fetchDatasetPreview: vi.fn(),
    fetchDatasetProfile: vi.fn(),
    fetchDatasetQuality: vi.fn(),
    fetchDatasetAnalysis: vi.fn(),
    runDatasetAnalysis: vi.fn(),
    fetchCleaningRecommendations: vi.fn(),
    fetchCleaningReport: vi.fn(),
    fetchPreparedPreview: vi.fn(),
    runCleaningPipeline: vi.fn(),
    fetchMlRecommendations: vi.fn(),
    fetchMlExperiments: vi.fn(),
    fetchMlEvaluation: vi.fn(),
    trainMlModels: vi.fn(),
    fetchMlModelDetail: vi.fn(),
    fetchLatestVerification: vi.fn(),
    runDatasetVerification: vi.fn(),
    fetchVerificationHistory: vi.fn(),
    fetchEvidenceRegistry: vi.fn(),
    fetchVerificationById: vi.fn(),
    fetchAgentTools: vi.fn(),
    planAgentWorkflow: vi.fn(),
    runAgentWorkflow: vi.fn(),
    fetchAgentWorkflows: vi.fn(),
    fetchAgentWorkflowState: vi.fn(),
    cancelAgentWorkflow: vi.fn(),
  };
});

const DATASET_ID = "a".repeat(32);
const PREPARED_ID = "b".repeat(32);
const EXPERIMENT_ID = "c".repeat(32);
const VERIFICATION_ID = "d".repeat(32);
const WORKFLOW_ID = "e".repeat(32);

const MOCK_WORKSPACE_SUMMARY: WorkspaceSummary = {
  application: "Varianalyst",
  version: "0.7.0",
  status: "healthy",
  counts: {
    total_datasets: 1,
    completed_analyses: 1,
    prepared_datasets: 1,
    available_ml_models: 4,
    verification_reports: 1,
    agent_workflows: 1,
  },
  recent_datasets: [],
  recent_analyses: [],
  recent_preparations: [],
  recent_verifications: [],
  recent_workflows: [],
  system_info: {
    supported_formats: [".csv", ".xlsx"],
    max_upload_mb: 25,
    high_missing_threshold_pct: 20,
    critical_missing_threshold_pct: 50,
    ml_status: "Phase 5 active (1 experiment saved, 4 trained models)",
    active_phases: [
      "Phase 1: Core FastAPI Service",
      "Phase 2: Dataset Ingestion & Quality Engine",
      "Phase 3: Autonomous Statistical Analysis",
      "Phase 4: Data Cleaning & Preparation",
      "Phase 5: Supervised Machine Learning Engine",
      "Phase 6: Evidence Verification Engine",
      "Phase 7: Autonomous AI Agent Orchestration",
    ],
  },
};

const MOCK_OVERVIEW: DatasetOverview = {
  dataset_id: DATASET_ID,
  dataset_name: "clinical_trial.csv",
  file_type: "csv",
  file_size_bytes: 2048,
  uploaded_at: "2026-12-05T10:00:00+00:00",
  row_count: 120,
  column_count: 3,
  column_names: ["patient_id", "biomarker", "cohort"],
  total_cells: 360,
  total_missing_values: 12,
  total_missing_percentage: 3.33,
  duplicate_row_count: 4,
  duplicate_row_percentage: 3.33,
  memory_usage_bytes: 16384,
  quality_summary: {
    quality_score: 88,
    status_label: "Minor Issues",
    total_detected_issues: 2,
    high_severity_count: 0,
    medium_severity_count: 1,
    low_severity_count: 1,
    total_recommendations: 1,
  },
};

const MOCK_PREVIEW: DatasetPreviewResponse = {
  dataset_id: DATASET_ID,
  dataset_name: "clinical_trial.csv",
  columns: [
    {
      name: "patient_id",
      dtype: "int64",
      inferred_kind: "numeric",
      missing_count: 0,
      missing_percentage: 0,
      unique_count: 116,
    },
    {
      name: "biomarker",
      dtype: "float64",
      inferred_kind: "numeric",
      missing_count: 12,
      missing_percentage: 10,
      unique_count: 95,
    },
    {
      name: "cohort",
      dtype: "str",
      inferred_kind: "categorical",
      missing_count: 0,
      missing_percentage: 0,
      unique_count: 2,
    },
  ],
  rows: [
    { row_number: 1, values: { patient_id: 1, biomarker: 4.5, cohort: "Treatment" } },
    { row_number: 2, values: { patient_id: 2, biomarker: null, cohort: "Control" } },
  ],
  pagination: {
    page: 1,
    page_size: 15,
    total_rows: 120,
    total_pages: 8,
    start_row: 1,
    end_row: 15,
    has_next: true,
    has_previous: false,
  },
  summary: {
    dataset_id: DATASET_ID,
    dataset_name: "clinical_trial.csv",
    file_type: "csv",
    file_size_bytes: 2048,
    uploaded_at: "2026-12-05T10:00:00+00:00",
    row_count: 120,
    column_count: 3,
    total_missing_values: 12,
    total_missing_percentage: 3.33,
    duplicate_row_count: 4,
    duplicate_row_percentage: 3.33,
    memory_usage_bytes: 16384,
  },
};

const MOCK_PROFILE: DatasetProfile = {
  ...MOCK_OVERVIEW,
  columns: [
    {
      name: "biomarker",
      dtype: "float64",
      inferred_kind: "numeric",
      non_null_count: 108,
      missing_count: 12,
      missing_percentage: 10,
      unique_count: 95,
      memory_usage_bytes: 960,
      numeric_stats: {
        min: 1.2,
        max: 9.8,
        mean: 5.1,
        median: 4.9,
        std: 1.8,
        q25: 3.7,
        q75: 6.4,
        zeros_count: 0,
        negative_count: 0,
      },
      categorical_stats: null,
      datetime_stats: null,
    },
    {
      name: "cohort",
      dtype: "str",
      inferred_kind: "categorical",
      non_null_count: 120,
      missing_count: 0,
      missing_percentage: 0,
      unique_count: 2,
      memory_usage_bytes: 7200,
      numeric_stats: null,
      categorical_stats: {
        most_frequent: "Treatment",
        most_frequent_count: 64,
        avg_length: 8.1,
        top_values: [
          { value: "Treatment", count: 64, percentage: 53.33 },
          { value: "Control", count: 56, percentage: 46.67 },
        ],
      },
      datetime_stats: null,
    },
  ],
};

const MOCK_QUALITY: DatasetQuality = {
  dataset_id: DATASET_ID,
  dataset_name: "clinical_trial.csv",
  summary: MOCK_OVERVIEW.quality_summary,
  missing_summary: {
    total_missing_values: 12,
    total_missing_percentage: 3.33,
    columns_with_missing: 1,
    high_missing_columns_count: 0,
    columns: [
      {
        column: "biomarker",
        missing_count: 12,
        missing_percentage: 10,
        severity: "low",
      },
    ],
  },
  duplicate_summary: {
    duplicate_row_count: 4,
    duplicate_row_percentage: 3.33,
    total_rows: 120,
    unique_rows: 116,
  },
  constant_columns: [],
  detected_issues: [
    {
      id: "duplicates_1",
      category: "duplicate_records",
      severity: "medium",
      title: "Exact duplicate rows detected",
      description: "4 exact duplicate rows detected.",
      column: null,
      affected_count: 4,
      affected_percentage: 3.33,
      evidence: "4 duplicate rows out of 120 total rows",
    },
  ],
  recommendations: [],
};

const MOCK_ANALYSIS: AnalysisReport = {
  dataset_id: DATASET_ID,
  generated_at: "2026-12-05T10:05:00+00:00",
  analysis_version: "0.3.0",
  dataset_overview: {
    dataset_id: DATASET_ID,
    dataset_name: "clinical_trial.csv",
    file_type: "csv",
    row_count: 120,
    column_count: 3,
    total_missing_values: 12,
    total_missing_percentage: 3.33,
    duplicate_row_count: 4,
    duplicate_row_percentage: 3.33,
  },
  numerical_analysis: {
    numerical_columns_count: 1,
    columns: [
      {
        column: "biomarker",
        dtype: "float64",
        count: 108,
        missing_count: 12,
        missing_percentage: 10,
        unique_count: 95,
        is_constant: false,
        mean: 5.1,
        median: 4.9,
        mode: 4.9,
        modes: [4.9],
        mode_frequency: 4,
        std: 1.8,
        variance: 3.24,
        min: 1.2,
        max: 9.8,
        range: 8.6,
        quartiles: { q25: 3.7, q50: 4.9, q75: 6.4 },
        iqr: 2.7,
        skewness: 0.25,
        distribution_summary: {
          shape: "approximately_symmetric",
          zeros_count: 0,
          negative_count: 0,
          positive_count: 108,
          histogram: [
            { bin_start: 1.2, bin_end: 5.5, count: 60 },
            { bin_start: 5.5, bin_end: 9.8, count: 48 },
          ],
        },
        method: "pandas_numpy_scipy_descriptive_stats",
      },
    ],
    warnings: [],
    method: "pandas_numpy_scipy_descriptive_stats",
  },
  categorical_analysis: {
    categorical_columns_count: 1,
    columns: [
      {
        column: "cohort",
        dtype: "str",
        count: 120,
        missing_count: 0,
        missing_percentage: 0,
        unique_count: 2,
        is_constant: false,
        is_high_cardinality: false,
        most_frequent: { value: "Treatment", count: 64, proportion: 0.5333, percentage: 53.33 },
        least_frequent: { value: "Control", count: 56, proportion: 0.4667, percentage: 46.67 },
        frequency_distribution: [
          { value: "Treatment", count: 64, proportion: 0.5333, percentage: 53.33 },
          { value: "Control", count: 56, proportion: 0.4667, percentage: 46.67 },
        ],
        truncated_categories_count: 0,
        method: "pandas_value_counts_proportions",
      },
    ],
    warnings: [],
    method: "pandas_value_counts_proportions",
  },
  correlation_analysis: {
    status: "insufficient_numerical_columns",
    eligible_columns: ["biomarker"],
    excluded_columns: [],
    pearson_matrix: {},
    spearman_matrix: {},
    pairs: [],
    strong_positive_relationships: [],
    strong_negative_relationships: [],
    warnings: [],
    methods: ["scipy_pearsonr", "scipy_spearmanr"],
  },
  outlier_analysis: {
    method: "tukey_iqr_1.5",
    iqr_multiplier: 1.5,
    columns_analyzed: 1,
    columns_with_outliers: 0,
    total_outliers_detected: 0,
    columns: [],
    warnings: [],
  },
  date_analysis: {
    date_columns_count: 0,
    detected_columns: [],
    columns: [],
    warnings: [],
    method: "pandas_datetime_range",
  },
  automated_insights: [
    {
      id: "insight_1",
      category: "missing_values",
      importance: "medium",
      description: "Column 'biomarker' has 10% missing values.",
      columns: ["biomarker"],
      calculated_values: { missing_percentage: 10 },
      method: "null_cell_proportion",
      supporting_evidence: "12 null entries out of 120 rows (10%).",
    },
  ],
  warnings_and_limitations: [],
};

const MOCK_RECS: CleaningRecommendations = {
  dataset_id: DATASET_ID,
  dataset_name: "clinical_trial.csv",
  row_count: 120,
  column_count: 3,
  missing_values: [],
  duplicate_summary: { duplicate_row_count: 4, duplicate_row_percentage: 3.33 },
  type_conversion_candidates: [],
  categorical_standardisation_candidates: [],
  outlier_treatment_candidates: [],
  scaling_candidates: [],
  recommended_operations: [
    {
      operation: "remove_duplicates",
      target: null,
      reason: "4 exact duplicate row(s) detected.",
      suggested_config: { remove_duplicates: true, keep: "first" },
    },
  ],
};

const MOCK_CLEANING_REPORT: CleaningReport = {
  original_dataset_id: DATASET_ID,
  prepared_dataset_id: PREPARED_ID,
  original_dataset_name: "clinical_trial.csv",
  prepared_dataset_name: "prepared_clinical_trial.csv",
  output_format: "csv",
  generated_at: "2026-12-05T10:10:00+00:00",
  operations_performed: ["remove_duplicates"],
  parameters_used: { duplicates: { remove_duplicates: true, keep: "first" } },
  rows_before: 120,
  rows_after: 116,
  columns_before: 3,
  columns_after: 3,
  missing_values_before: 12,
  missing_values_after: 12,
  duplicate_count_before: 4,
  duplicate_count_after: 0,
  data_type_changes: [],
  outlier_treatment_summary: [],
  scaling_summary: [],
  warnings_and_limitations: [],
  transformation_history: [
    { step: 1, operation: "remove_duplicates", rows_removed: 4 },
  ],
};

const MOCK_ML_RECS: MLRecommendations = {
  dataset_id: DATASET_ID,
  dataset_name: "clinical_trial.csv",
  source_kind: "raw",
  row_count: 120,
  column_count: 3,
  ml_ready: true,
  candidate_targets: [
    {
      column: "cohort",
      dtype: "str",
      recommended_task: "classification",
      reason: "Binary categorical column (2 unique classes).",
      non_null_count: 120,
      missing_count: 0,
      unique_count: 2,
      min_class_count: 56,
      recommended_models: ["dummy_classifier", "logistic_regression", "random_forest_classifier"],
      sample_values: ["Treatment", "Control"],
    },
  ],
  default_usable_features: ["biomarker"],
  excluded_features: [{ column: "patient_id", reason: "High-cardinality identifier" }],
  available_classification_models: [
    "dummy_classifier",
    "logistic_regression",
    "decision_tree_classifier",
    "random_forest_classifier",
  ],
  available_regression_models: [
    "dummy_regressor",
    "linear_regression",
    "decision_tree_regressor",
    "random_forest_regressor",
  ],
  default_split_config: { test_size: 0.2, random_state: 42, cv_folds: 5 },
  warnings: [],
};

const MOCK_ML_EXPERIMENTS_EMPTY: MLExperimentListResponse = {
  dataset_id: DATASET_ID,
  experiments_count: 0,
  experiments: [],
};

const MOCK_ML_REPORT: MLExperimentReport = {
  experiment_id: EXPERIMENT_ID,
  dataset_id: DATASET_ID,
  dataset_name: "clinical_trial.csv",
  source_kind: "raw",
  created_at: "2026-12-06T10:00:00+00:00",
  ml_engine_version: "0.5.0",
  task_type: "classification",
  task_detection_reason: "Binary categorical target.",
  target_column: "cohort",
  class_labels: ["Control", "Treatment"],
  feature_columns: ["biomarker"],
  numeric_features: ["biomarker"],
  categorical_features: [],
  split_config: {
    test_size: 0.2,
    random_state: 42,
    stratified: true,
    total_usable_rows: 120,
    train_rows: 96,
    test_rows: 24,
    test_row_indices: [0, 1],
  },
  preprocessing_config: {
    leakage_safe_fit_on_train_only: true,
    numeric_imputation: "median",
    categorical_imputation: "most_frequent",
    scaling_strategy: "standard",
    categorical_encoding: "OneHotEncoder(handle_unknown='ignore')",
  },
  models: [
    {
      model_name: "random_forest_classifier",
      task_type: "classification",
      is_baseline_dummy: false,
      metrics: {
        accuracy: 0.9167,
        precision_weighted: 0.92,
        recall_weighted: 0.9167,
        f1_weighted: 0.9165,
        f1_macro: 0.915,
        roc_auc: 0.95,
        confusion_matrix: {
          labels: ["Control", "Treatment"],
          matrix: [
            [10, 1],
            [1, 12],
          ],
        },
      },
      cross_validation: {
        enabled: true,
        folds: 5,
        metric: "f1_weighted",
        mean: 0.89,
        std: 0.03,
        scores: [0.85, 0.9, 0.91, 0.88, 0.91],
      },
      feature_importance: {
        supported: true,
        method: "tree_gini_or_variance_importance",
        features: [{ transformed_feature: "biomarker", original_feature: "biomarker", importance: 1.0 }],
        by_original_feature: [{ feature: "biomarker", importance: 1.0 }],
      },
      preprocessing: {
        numeric_features: ["biomarker"],
        categorical_features: [],
        numeric_imputation: "median",
        categorical_imputation: "most_frequent",
        scaling_strategy: "standard",
      },
    },
  ],
  comparison: {
    primary_metric: "f1_weighted",
    dummy_baseline_model: "dummy_classifier",
    dummy_baseline_score: 0.5,
    best_model_name: "random_forest_classifier",
    best_model_score: 0.9165,
    best_non_dummy_model: "random_forest_classifier",
    leaderboard: [
      {
        rank: 1,
        model_name: "random_forest_classifier",
        is_baseline_dummy: false,
        primary_metric: "f1_weighted",
        primary_score: 0.9165,
        cv_mean: 0.89,
        cv_std: 0.03,
        beats_dummy_baseline: true,
        improvement_over_dummy: 0.4165,
        metrics: { accuracy: 0.9167, f1_weighted: 0.9165 },
      },
    ],
  },
  warnings_and_limitations: [],
};

const MOCK_VERIFICATION_REPORT: VerificationReport = {
  verification_id: VERIFICATION_ID,
  dataset_id: DATASET_ID,
  dataset_name: "clinical_trial.csv",
  verification_timestamp: "2026-12-06T10:15:00+00:00",
  overall_status: "PASS",
  total_checks: 2,
  passed_checks: 2,
  warning_checks: 0,
  failed_checks: 0,
  lineage: {
    original_dataset_id: DATASET_ID,
    original_dataset_name: "clinical_trial.csv",
    original_sha256: "f".repeat(64),
    analysis_verified: true,
    prepared_dataset_id: PREPARED_ID,
    prepared_sha256: "1".repeat(64),
    ml_experiments_verified: [EXPERIMENT_ID],
  },
  detailed_checks: [
    {
      check_id: "integrity_dataset_sha256",
      phase: "phase_2_integrity",
      category: "data_integrity",
      target: DATASET_ID,
      metric: "dataset_sha256",
      expected_value: "f".repeat(64),
      recomputed_value: "f".repeat(64),
      difference: null,
      tolerance: null,
      status: "PASS",
      details: "Uploaded dataset SHA-256 matches original ingestion fingerprint.",
    },
  ],
  evidence_references: ["ev_1"],
  evidence_registry: [
    {
      evidence_id: "ev_1",
      dataset_id: DATASET_ID,
      source_phase: "phase_2",
      operation: "dataset_ingestion",
      category: "data_integrity",
      claim: "Raw dataset SHA-256 matches ingested bytes.",
      actual_value: "f".repeat(64),
      supporting_parameters: {},
      source_artifact_ref: "clinical_trial.csv",
      timestamp: "2026-12-06T10:15:00+00:00",
      dataset_fingerprint: "f".repeat(64),
    },
  ],
  limitations_and_warnings: [],
};

const MOCK_VERIFICATION_HISTORY_EMPTY: VerificationHistoryResponse = {
  dataset_id: DATASET_ID,
  count: 0,
  history: [],
};

const MOCK_AGENT_TOOLS: AgentToolsResponse = {
  tools_count: 2,
  tools: [
    {
      name: "run_analysis",
      description: "Run statistical profiling & correlation analysis.",
      phase: "phase_3",
      retryable: true,
      input_schema: {},
      output_summary_schema: {},
    },
    {
      name: "run_verification",
      description: "Independently verify SHA-256 and analytical claims.",
      phase: "phase_6",
      retryable: true,
      input_schema: {},
      output_summary_schema: {},
    },
  ],
};

const MOCK_AGENT_WORKFLOWS_EMPTY: WorkflowListResponse = {
  dataset_id: DATASET_ID,
  count: 0,
  workflows: [],
};

const MOCK_WORKFLOW_PLAN: WorkflowPlan = {
  workflow_id: WORKFLOW_ID,
  dataset_id: DATASET_ID,
  user_instruction: "Analyze and verify evidence",
  planning_mode: "deterministic_rule_based",
  detected_intents: ["analysis", "verification"],
  steps: [
    {
      step_id: "step_1",
      tool_name: "run_analysis",
      description: "Compute autonomous dataset statistics and insights.",
      depends_on: [],
      parameters: {},
      expected_output: "AnalysisReport JSON",
      retryable: true,
    },
    {
      step_id: "step_2",
      tool_name: "run_verification",
      description: "Verify statistical claims and hashes.",
      depends_on: ["step_1"],
      parameters: {},
      expected_output: "VerificationReport JSON",
      retryable: true,
    },
  ],
  risks_and_limitations: [],
  created_at: "2026-12-06T10:20:00+00:00",
};

const MOCK_WORKFLOW_STATE: WorkflowStateRecord = {
  workflow_id: WORKFLOW_ID,
  dataset_id: DATASET_ID,
  user_instruction: "Analyze and verify evidence",
  status: "completed",
  cancel_requested: false,
  max_retries: 1,
  progress_percentage: 100,
  created_at: "2026-12-06T10:20:00+00:00",
  started_at: "2026-12-06T10:20:01+00:00",
  completed_at: "2026-12-06T10:20:03+00:00",
  plan: MOCK_WORKFLOW_PLAN,
  steps: [
    {
      step_id: "step_1",
      tool_name: "run_analysis",
      description: "Compute autonomous dataset statistics and insights.",
      depends_on: [],
      status: "completed",
      attempts: 1,
      started_at: "2026-12-06T10:20:01+00:00",
      completed_at: "2026-12-06T10:20:02+00:00",
      duration_ms: 120,
      error: null,
      error_code: null,
      output_summary: { insights_count: 1 },
    },
  ],
  logs: [
    {
      timestamp: "2026-12-06T10:20:01+00:00",
      level: "INFO",
      step_id: "step_1",
      message: "Completed run_analysis cleanly.",
    },
  ],
  results: {
    dataset_information: {
      dataset_id: DATASET_ID,
      dataset_name: "clinical_trial.csv",
      row_count: 120,
      column_count: 3,
    },
    user_instruction: "Analyze and verify evidence",
    execution_plan: {
      planning_mode: "deterministic_rule_based",
      detected_intents: ["analysis", "verification"],
      step_count: 2,
    },
    completed_steps: ["step_1", "step_2"],
    step_statuses: { step_1: "completed", step_2: "completed" },
    analysis_summaries: { insights_count: 1 },
    cleaning_summaries: null,
    ml_evaluation_results: null,
    verification_results: { overall_status: "PASS" },
    evidence_references: ["ev_1"],
    warnings: [],
    limitations: [],
    final_execution_status: "completed",
  },
};

describe("Varianalyst Full Platform UI (Phases 2-7)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiClient.fetchHealthStatus).mockResolvedValue({
      status: "healthy",
      application: "Varianalyst",
    });
    vi.mocked(apiClient.fetchWorkspaceSummary).mockResolvedValue(MOCK_WORKSPACE_SUMMARY);
    vi.mocked(apiClient.fetchRecentDatasets).mockResolvedValue({
      datasets: [],
      supported_formats: [".csv", ".xlsx"],
      max_upload_mb: 25,
    });
    vi.mocked(apiClient.fetchMlRecommendations).mockResolvedValue(MOCK_ML_RECS);
    vi.mocked(apiClient.fetchMlExperiments).mockResolvedValue(MOCK_ML_EXPERIMENTS_EMPTY);
    vi.mocked(apiClient.fetchVerificationHistory).mockResolvedValue(MOCK_VERIFICATION_HISTORY_EMPTY);
    vi.mocked(apiClient.fetchAgentTools).mockResolvedValue(MOCK_AGENT_TOOLS);
    vi.mocked(apiClient.fetchAgentWorkflows).mockResolvedValue(MOCK_AGENT_WORKFLOWS_EMPTY);
  });

  it("renders v3 GPU-particle Hero on / with 01-08 stages, real API ONLINE, and navigates to /app", async () => {
    window.history.replaceState({}, "", "/");
    render(<App />);

    expect(await screen.findByText("AN INTELLIGENCE PLATFORM")).toBeInTheDocument();
    expect(screen.getByText("VARIAN")).toBeInTheDocument();
    expect(screen.getByText("ALYST")).toBeInTheDocument();
    expect(screen.getByText(/Beyond data\./i)).toBeInTheDocument();
    expect(screen.getByText(/intelligence\./i)).toBeInTheDocument();
    expect(await screen.findByText("API ONLINE")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Explore the platform/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stage 01: Ingest" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stage 08: Report" })).toBeInTheDocument();

    const enterButtons = screen.getAllByRole("button", { name: /Enter the workspace/i });
    fireEvent.click(enterButtons[0]);
    expect(window.location.pathname).toBe("/app");

    expect(
      await screen.findByRole("heading", { name: "Intelligence, with evidence." })
    ).toBeInTheDocument();
    expect(screen.getByText("Total Datasets")).toBeInTheDocument();
    expect(screen.getByText("Completed Analyses")).toBeInTheDocument();
    expect(screen.getByText("Trained ML Models")).toBeInTheDocument();
    expect(screen.getByText("Verification Reports")).toBeInTheDocument();
    expect(screen.getByText("Agent Workflows")).toBeInTheDocument();

    // Clicking Sidebar brand returns cleanly to /
    fireEvent.click(screen.getByTitle("Return to Varianalyst home"));
    expect(window.location.pathname).toBe("/");
    expect(await screen.findByText(/Beyond data\./i)).toBeInTheDocument();
  });

  it("supports direct /app/agent deep-link route", async () => {
    window.history.replaceState({}, "", "/app/agent");
    render(<App />);
    expect(await screen.findByText("No dataset selected for AI Agent")).toBeInTheDocument();
  });

  it("supports uploading, Phase 3 analysis, Phase 4 cleaning confirmation, Phase 5 ML, Phase 6 Verification, Phase 7 AI Agent, and Reports", async () => {
    const uploadResponse: UploadDatasetResponse = {
      message: "Dataset uploaded and processed successfully.",
      dataset_id: DATASET_ID,
      dataset_name: "clinical_trial.csv",
      file_type: "csv",
      file_size_bytes: 2048,
      uploaded_at: "2026-12-05T10:00:00+00:00",
      summary: {
        row_count: 120,
        column_count: 3,
        total_missing_values: 12,
        total_missing_percentage: 3.33,
        duplicate_row_count: 4,
        duplicate_row_percentage: 3.33,
        memory_usage_bytes: 16384,
      },
      quality_summary: MOCK_OVERVIEW.quality_summary,
    };

    vi.mocked(apiClient.uploadDataset).mockImplementation(async (_file, onProgress) => {
      onProgress?.(100);
      return uploadResponse;
    });
    vi.mocked(apiClient.fetchDatasetOverview).mockResolvedValue(MOCK_OVERVIEW);
    vi.mocked(apiClient.fetchDatasetPreview).mockResolvedValue(MOCK_PREVIEW);
    vi.mocked(apiClient.fetchDatasetProfile).mockResolvedValue(MOCK_PROFILE);
    vi.mocked(apiClient.fetchDatasetQuality).mockResolvedValue(MOCK_QUALITY);
    vi.mocked(apiClient.fetchDatasetAnalysis).mockResolvedValue(MOCK_ANALYSIS);
    vi.mocked(apiClient.fetchCleaningRecommendations).mockResolvedValue(MOCK_RECS);
    vi.mocked(apiClient.fetchCleaningReport).mockRejectedValue(
      new apiClient.ApiError(404, "No cleaning report found")
    );
    vi.mocked(apiClient.runCleaningPipeline).mockImplementation(async () => {
      vi.mocked(apiClient.fetchCleaningReport).mockResolvedValue(MOCK_CLEANING_REPORT);
      return MOCK_CLEANING_REPORT;
    });
    vi.mocked(apiClient.fetchPreparedPreview).mockResolvedValue(MOCK_PREVIEW);
    vi.mocked(apiClient.fetchMlEvaluation).mockResolvedValue(MOCK_ML_REPORT);
    vi.mocked(apiClient.trainMlModels).mockImplementation(async () => {
      vi.mocked(apiClient.fetchMlExperiments).mockResolvedValue({
        dataset_id: DATASET_ID,
        experiments_count: 1,
        experiments: [
          {
            experiment_id: EXPERIMENT_ID,
            dataset_id: DATASET_ID,
            created_at: "2026-12-06T10:00:00+00:00",
            task_type: "classification",
            target_column: "cohort",
            best_model_name: "random_forest_classifier",
            best_model_score: 0.9165,
            primary_metric: "f1_weighted",
            models_count: 1,
          },
        ],
      });
      return MOCK_ML_REPORT;
    });
    vi.mocked(apiClient.fetchLatestVerification).mockResolvedValue(MOCK_VERIFICATION_REPORT);
    vi.mocked(apiClient.runDatasetVerification).mockResolvedValue(MOCK_VERIFICATION_REPORT);
    vi.mocked(apiClient.fetchVerificationHistory).mockResolvedValue({
      dataset_id: DATASET_ID,
      count: 1,
      history: [
        {
          verification_id: VERIFICATION_ID,
          dataset_id: DATASET_ID,
          verification_timestamp: "2026-12-06T10:15:00+00:00",
          overall_status: "PASS",
          total_checks: 2,
          passed_checks: 2,
          warning_checks: 0,
          failed_checks: 0,
          evidence_count: 1,
        },
      ],
    });
    vi.mocked(apiClient.fetchEvidenceRegistry).mockResolvedValue({
      dataset_id: DATASET_ID,
      verification_id: VERIFICATION_ID,
      verification_timestamp: "2026-12-06T10:15:00+00:00",
      evidence_count: 1,
      evidence_registry: MOCK_VERIFICATION_REPORT.evidence_registry,
    });
    vi.mocked(apiClient.planAgentWorkflow).mockResolvedValue(MOCK_WORKFLOW_PLAN);
    const mockRunRes: WorkflowRunResponse = {
      workflow_id: WORKFLOW_ID,
      dataset_id: DATASET_ID,
      status: "completed",
      progress_percentage: 100,
      created_at: "2026-12-06T10:20:00+00:00",
      completed_at: "2026-12-06T10:20:03+00:00",
      results: MOCK_WORKFLOW_STATE.results!,
    };
    vi.mocked(apiClient.runAgentWorkflow).mockResolvedValue(mockRunRes);
    vi.mocked(apiClient.fetchAgentWorkflowState).mockResolvedValue(MOCK_WORKFLOW_STATE);

    window.history.replaceState({}, "", "/app");
    render(<App />);

    // 1. Navigate to Data Library & upload
    fireEvent.click(await screen.findByRole("button", { name: /^Data Library$/i }));
    const fileInput = await screen.findByTestId("file-input");

    const badFile = new File(["hello"], "notes.txt", { type: "text/plain" });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(await screen.findByRole("alert")).toHaveTextContent(/Unsupported format/i);

    const csvFile = new File(["patient_id,biomarker,cohort\n1,4.5,Treatment\n"], "clinical_trial.csv", {
      type: "text/csv",
    });
    fireEvent.change(fileInput, { target: { files: [csvFile] } });
    expect(
      await screen.findByText(/clinical_trial\.csv processed successfully/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Inspect Dataset/i }));
    await waitFor(() => {
      expect(screen.getByText("Dataset Preview")).toBeInTheDocument();
    });

    // 2. Navigate to Analysis Studio workspace
    fireEvent.click(screen.getByRole("button", { name: /^Analysis Studio/i }));
    expect(await screen.findByText("Autonomous Data Analysis")).toBeInTheDocument();
    expect(screen.getByText(/Column 'biomarker' has 10% missing values/i)).toBeInTheDocument();

    // 3. Navigate to Preparation Lab & confirm destructive deduplication
    fireEvent.click(screen.getByRole("button", { name: /^Preparation Lab$/i }));
    expect(await screen.findByText("Recommended Operations")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Add$/i }));
    fireEvent.click(screen.getByRole("button", { name: /Run Cleaning Pipeline \(1\)/i }));
    expect(
      await screen.findByText("Confirm Destructive Cleaning Operations")
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Confirm & Execute Pipeline/i }));

    await waitFor(() => {
      expect(apiClient.runCleaningPipeline).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText("Transformation History")).toBeInTheDocument();

    // 4. Navigate to Machine Learning & train models
    fireEvent.click(screen.getByRole("button", { name: /^Machine Learning$/i }));
    expect(
      await screen.findByText(/Baseline Supervised Modeling/i)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Train & Evaluate Models/i }));
    await waitFor(() => {
      expect(apiClient.trainMlModels).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText("Model Comparison Leaderboard")).toBeInTheDocument();
    expect(screen.getByText(/Confusion Matrix/i)).toBeInTheDocument();

    // 5. Navigate to Evidence Vault & run audit
    fireEvent.click(screen.getByRole("button", { name: /^Evidence Vault$/i }));
    const runVerButtons = await screen.findAllByRole("button", { name: /Run Verification Audit/i });
    fireEvent.click(runVerButtons[0]);
    await waitFor(() => {
      expect(apiClient.runDatasetVerification).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText("Cryptographic Provenance & Pipeline Lineage")).toBeInTheDocument();
    expect(screen.getByText("dataset_sha256")).toBeInTheDocument();

    // 6. Navigate to AI Agent, plan & run autonomous workflow
    fireEvent.click(screen.getByRole("button", { name: /^AI Agent$/i }));
    const planButtons = await screen.findAllByRole("button", { name: /Generate Execution Plan/i });
    fireEvent.click(planButtons[0]);
    await waitFor(() => {
      expect(apiClient.planAgentWorkflow).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText(/#1 step_1/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Start Autonomous Workflow/i }));
    await waitFor(() => {
      expect(apiClient.runAgentWorkflow).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText("Aggregated Workflow Results")).toBeInTheDocument();

    // 7. Navigate to Reports & verify all 7 report cards are Ready
    fireEvent.click(screen.getByRole("button", { name: /^Reports$/i }));
    expect(await screen.findByText("7 / 7 Reports Ready")).toBeInTheDocument();
  }, 15000);
});
