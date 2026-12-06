"""Dependency-aware deterministic workflow planner."""

from __future__ import annotations

import datetime as dt
import uuid
from typing import Any

from app.agents.intent import interpret_instruction
from app.agents.schemas import AgentPlanRequest, PlannedStep, WorkflowPlan
from app.config import Settings
from app.data_engine.storage import load_dataset_record
from app.data_engine.validation import DatasetValidationError


def create_workflow_plan(
    settings: Settings,
    *,
    dataset_id: str,
    request: AgentPlanRequest,
    workflow_id: str | None = None,
) -> WorkflowPlan:
    """Interpret user instructions and build a validated dependency-ordered execution plan."""
    dataset_record = load_dataset_record(settings, dataset_id)
    profile = dataset_record["profile"]
    available_columns: list[str] = [str(c) for c in profile.get("column_names", [])]

    if request.target_column and request.target_column not in available_columns:
        raise DatasetValidationError(
            status_code=400,
            message=f"Requested target_column '{request.target_column}' does not exist in dataset.",
            error_code="UNKNOWN_COLUMN",
        )

    if request.feature_columns:
        missing_feats = [c for c in request.feature_columns if c not in available_columns]
        if missing_feats:
            raise DatasetValidationError(
                status_code=400,
                message=f"Requested feature_columns {missing_feats} do not exist in dataset.",
                error_code="UNKNOWN_COLUMN",
            )

    interpreted = interpret_instruction(
        request.instruction,
        available_columns=available_columns,
        explicit_target=request.target_column,
    )
    intents: list[str] = interpreted["intents"]
    resolved_target: str | None = interpreted["inferred_target_column"]
    requested_ml_task: str = (
        request.task_type if request.task_type != "auto" else interpreted["requested_ml_task"]
    )

    steps: list[PlannedStep] = []
    risks_and_limitations: list[str] = [
        "Plan generated using deterministic rule-based intent mapping; analytical outputs depend strictly on Phase 2-6 engines."
    ]

    # Step 1: Always start with dataset profiling
    steps.append(
        PlannedStep(
            step_id="step_profiling",
            tool_name="dataset_profiling",
            description="Inspect stored dataset dimensions, schema, missingness, and quality summary.",
            depends_on=[],
            parameters={},
            expected_output="Dataset profile and Phase 2 quality summary",
            retryable=True,
        )
    )
    last_prep_dep = "step_profiling"

    # Step 2: Cleaning recommendations
    if "cleaning_recommendations" in intents or "cleaning" in intents:
        steps.append(
            PlannedStep(
                step_id="step_cleaning_recommendations",
                tool_name="cleaning_recommendations",
                description="Detect missing values, duplicates, formatting issues, and recommend cleaning operations.",
                depends_on=["step_profiling"],
                parameters={},
                expected_output="Structured Phase 4 cleaning recommendations",
                retryable=True,
            )
        )
        last_prep_dep = "step_cleaning_recommendations"

    # Step 3: Optional non-destructive cleaning (only if explicitly authorized or operations supplied)
    if "cleaning" in intents:
        if request.authorize_cleaning or request.cleaning_operations is not None:
            cleaning_params: dict[str, Any] = (
                {
                    "operations": request.cleaning_operations.model_dump(),
                    "use_recommended_safe_defaults": False,
                }
                if request.cleaning_operations is not None
                else {
                    "operations": {},
                    "use_recommended_safe_defaults": True,
                }
            )
            steps.append(
                PlannedStep(
                    step_id="step_data_cleaning",
                    tool_name="data_cleaning",
                    description="Execute authorized data cleaning operations on a separate copy (preserving original dataset).",
                    depends_on=["step_cleaning_recommendations"],
                    parameters=cleaning_params,
                    expected_output="Prepared dataset ID and before/after cleaning report",
                    retryable=False,
                )
            )
            last_prep_dep = "step_data_cleaning"
        else:
            risks_and_limitations.append(
                "Data cleaning execution was withheld because authorize_cleaning=false and no explicit "
                "cleaning_operations were provided; only non-destructive recommendations were planned."
            )

    # Step 4: Statistical analysis / Correlations / Outliers
    analysis_dep = last_prep_dep
    if "statistical_analysis" in intents:
        steps.append(
            PlannedStep(
                step_id="step_statistical_analysis",
                tool_name="statistical_analysis",
                description="Run Phase 3 numerical, categorical, date, correlation, outlier, and automated insight analysis.",
                depends_on=[last_prep_dep],
                parameters={"force_recompute": True},
                expected_output="Complete Phase 3 statistical analysis report",
                retryable=True,
            )
        )
        analysis_dep = "step_statistical_analysis"

    if "correlations" in intents:
        steps.append(
            PlannedStep(
                step_id="step_correlation_analysis",
                tool_name="correlation_analysis",
                description="Compute pairwise Pearson and Spearman correlation matrices and strong relationships.",
                depends_on=[analysis_dep],
                parameters={},
                expected_output="Correlation matrices and pair relationships",
                retryable=True,
            )
        )

    if "outliers" in intents:
        steps.append(
            PlannedStep(
                step_id="step_outlier_detection",
                tool_name="outlier_detection",
                description="Identify potential statistical outliers using non-destructive Tukey 1.5xIQR fences.",
                depends_on=[analysis_dep],
                parameters={},
                expected_output="Per-column IQR outlier summary",
                retryable=True,
            )
        )

    # Step 5: ML Recommendations & Optional Authorized ML Training
    if "ml_recommendations" in intents or "ml_modeling" in intents:
        ml_dep = steps[-1].step_id
        steps.append(
            PlannedStep(
                step_id="step_ml_recommendations",
                tool_name="ml_recommendations",
                description="Evaluate dataset readiness, candidate ML targets, and eligible baseline models.",
                depends_on=[ml_dep],
                parameters={},
                expected_output="ML problem detection and candidate targets",
                retryable=True,
            )
        )

        if "ml_modeling" in intents:
            if request.authorize_ml and resolved_target:
                steps.append(
                    PlannedStep(
                        step_id="step_ml_training",
                        tool_name="ml_training",
                        description=(
                            f"Train leakage-safe {requested_ml_task} baseline models for target '{resolved_target}'."
                        ),
                        depends_on=["step_ml_recommendations"],
                        parameters={
                            "target_column": resolved_target,
                            "feature_columns": request.feature_columns,
                            "task_type": requested_ml_task,
                            "models": request.ml_models,
                        },
                        expected_output="Trained models, cross-validation scores, and holdout metrics",
                        retryable=False,
                    )
                )
                steps.append(
                    PlannedStep(
                        step_id="step_ml_evaluation",
                        tool_name="ml_evaluation",
                        description="Compare trained baseline models against dummy baseline and extract feature importances.",
                        depends_on=["step_ml_training"],
                        parameters={},
                        expected_output="Ranked model comparison leaderboard",
                        retryable=True,
                    )
                )
            elif not resolved_target:
                risks_and_limitations.append(
                    "ML model training was NOT scheduled because no valid target_column was specified or resolved."
                )
            elif not request.authorize_ml:
                risks_and_limitations.append(
                    f"ML model training for target '{resolved_target}' requires explicit user authorization (authorize_ml=true); "
                    "only ML recommendations were scheduled."
                )

    # Step 6: Evidence Verification
    if "verification" in intents or "statistical_analysis" in intents:
        verify_deps = [s.step_id for s in steps]
        steps.append(
            PlannedStep(
                step_id="step_evidence_verification",
                tool_name="evidence_verification",
                description="Independently verify stored statistics, provenance, ML holdout metrics, and SHA-256 integrity.",
                depends_on=verify_deps,
                parameters={},
                expected_output="Phase 6 verification report and structured evidence registry",
                retryable=True,
            )
        )

    wf_id = workflow_id or uuid.uuid4().hex
    return WorkflowPlan(
        workflow_id=wf_id,
        dataset_id=dataset_id,
        user_instruction=request.instruction,
        planning_mode="deterministic_rule_based",
        detected_intents=intents,
        steps=steps,
        risks_and_limitations=risks_and_limitations,
        created_at=dt.datetime.now(dt.timezone.utc).isoformat(),
    )
