"""Structured tool registry wrapping existing Phase 2-6 capabilities."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable, Literal

from pydantic import BaseModel, Field

from app.analysis_engine.storage import execute_and_store_analysis
from app.cleaning_engine.pipeline import execute_cleaning_pipeline
from app.cleaning_engine.recommendations import generate_cleaning_recommendations
from app.cleaning_engine.schemas import CleaningPipelineRequest
from app.cleaning_engine.storage import save_prepared_dataset_and_report
from app.config import Settings
from app.data_engine.loader import load_dataframe_from_path
from app.data_engine.storage import get_dataset_file_path, load_dataset_record
from app.ml_engine.problem_detector import generate_ml_recommendations
from app.ml_engine.schemas import MLTrainRequest
from app.ml_engine.storage import (
    load_ml_experiment,
    resolve_ml_source_dataframe,
    save_ml_experiment,
)
from app.ml_engine.trainer import train_and_evaluate_experiment
from app.verification.storage import save_verification_report
from app.verification.verifier import run_dataset_verification


class EmptyToolInput(BaseModel):
    """Input schema for tools requiring only the dataset ID."""


class StatisticalAnalysisInput(BaseModel):
    force_recompute: bool = True


class CleaningToolInput(BaseModel):
    operations: CleaningPipelineRequest = Field(default_factory=CleaningPipelineRequest)
    use_recommended_safe_defaults: bool = False


class MLTrainToolInput(BaseModel):
    target_column: str = Field(..., min_length=1)
    feature_columns: list[str] | None = None
    task_type: Literal["auto", "classification", "regression"] = "auto"
    models: list[str] | None = None


class MLEvalToolInput(BaseModel):
    experiment_id: str | None = None


@dataclass(frozen=True)
class ToolDefinition:
    """Registered analytical tool metadata and execution handler."""

    name: str
    description: str
    phase: str
    input_schema: type[BaseModel]
    output_summary_schema: dict[str, str]
    retryable: bool
    handler: Callable[[Settings, str, BaseModel, dict[str, Any]], dict[str, Any]]


def _run_dataset_profiling(
    settings: Settings,
    dataset_id: str,
    _params: BaseModel,
    context: dict[str, Any],
) -> dict[str, Any]:
    record = load_dataset_record(settings, dataset_id)
    profile = record["profile"]
    quality = record["quality"]
    context["profile"] = profile
    context["quality"] = quality
    return {
        "dataset_id": profile["dataset_id"],
        "dataset_name": profile["dataset_name"],
        "row_count": profile["row_count"],
        "column_count": profile["column_count"],
        "total_missing_values": profile["total_missing_values"],
        "total_missing_percentage": profile["total_missing_percentage"],
        "duplicate_row_count": profile["duplicate_row_count"],
        "quality_score": quality["summary"]["quality_score"],
        "detected_issues_count": quality["summary"]["total_detected_issues"],
    }


def _run_cleaning_recommendations(
    settings: Settings,
    dataset_id: str,
    _params: BaseModel,
    context: dict[str, Any],
) -> dict[str, Any]:
    record = load_dataset_record(settings, dataset_id)
    profile = record["profile"]
    file_path = get_dataset_file_path(settings, dataset_id, profile["file_type"])
    df = load_dataframe_from_path(file_path, f".{profile['file_type']}")
    recs = generate_cleaning_recommendations(df, dataset_id=dataset_id, profile=profile)
    context["cleaning_recommendations"] = recs
    return recs


def _run_data_cleaning(
    settings: Settings,
    dataset_id: str,
    params: BaseModel,
    context: dict[str, Any],
) -> dict[str, Any]:
    import uuid

    assert isinstance(params, CleaningToolInput)
    record = load_dataset_record(settings, dataset_id)
    profile = record["profile"]
    file_path = get_dataset_file_path(settings, dataset_id, profile["file_type"])
    source_df = load_dataframe_from_path(file_path, f".{profile['file_type']}")

    cleaning_req = params.operations
    if params.use_recommended_safe_defaults:
        recs = context.get("cleaning_recommendations") or generate_cleaning_recommendations(
            source_df, dataset_id=dataset_id, profile=profile
        )
        # Apply only non-destructive safe defaults (deduplication + median/mode imputation, never auto-dropping rows/cols)
        has_dups = recs["duplicate_summary"]["duplicate_row_count"] > 0
        imputations = []
        for item in recs.get("missing_values", []):
            if not item["all_null"] and item["suggested_action"] in {"mean", "median", "mode"}:
                imputations.append({"column": item["column"], "strategy": item["suggested_action"]})
        cleaning_req = CleaningPipelineRequest(
            duplicates={"remove_duplicates": has_dups, "keep": "first"},
            imputations=imputations,
        )

    prepared_id = uuid.uuid4().hex
    prepared_df, report = execute_cleaning_pipeline(
        source_df,
        cleaning_req,
        original_dataset_id=dataset_id,
        prepared_dataset_id=prepared_id,
        original_dataset_name=profile["dataset_name"],
        output_format=cleaning_req.output_format or profile["file_type"],
    )
    save_prepared_dataset_and_report(settings, prepared_df=prepared_df, report=report)
    context["cleaning_report"] = report
    context["prepared_dataset_id"] = prepared_id
    return report


def _run_statistical_analysis(
    settings: Settings,
    dataset_id: str,
    params: BaseModel,
    context: dict[str, Any],
) -> dict[str, Any]:
    assert isinstance(params, StatisticalAnalysisInput)
    report = execute_and_store_analysis(
        settings,
        dataset_id,
        force_recompute=params.force_recompute,
    )
    context["analysis_report"] = report
    return report


def _run_correlation_analysis(
    settings: Settings,
    dataset_id: str,
    _params: BaseModel,
    context: dict[str, Any],
) -> dict[str, Any]:
    report = context.get("analysis_report") or execute_and_store_analysis(
        settings, dataset_id, force_recompute=False
    )
    context["analysis_report"] = report
    return {
        "dataset_id": dataset_id,
        "correlation_analysis": report["correlation_analysis"],
    }


def _run_outlier_detection(
    settings: Settings,
    dataset_id: str,
    _params: BaseModel,
    context: dict[str, Any],
) -> dict[str, Any]:
    report = context.get("analysis_report") or execute_and_store_analysis(
        settings, dataset_id, force_recompute=False
    )
    context["analysis_report"] = report
    return {
        "dataset_id": dataset_id,
        "outlier_analysis": report["outlier_analysis"],
    }


def _run_ml_recommendations(
    settings: Settings,
    dataset_id: str,
    _params: BaseModel,
    context: dict[str, Any],
) -> dict[str, Any]:
    target_id = context.get("prepared_dataset_id") or dataset_id
    df, ds_name, source_kind = resolve_ml_source_dataframe(settings, target_id)
    recs = generate_ml_recommendations(df, dataset_id=target_id, dataset_name=ds_name)
    recs["source_kind"] = source_kind
    context["ml_recommendations"] = recs
    return recs


def _run_ml_training(
    settings: Settings,
    dataset_id: str,
    params: BaseModel,
    context: dict[str, Any],
) -> dict[str, Any]:
    import uuid

    assert isinstance(params, MLTrainToolInput)
    target_id = context.get("prepared_dataset_id") or dataset_id
    source_df, ds_name, source_kind = resolve_ml_source_dataframe(settings, target_id)
    experiment_id = uuid.uuid4().hex

    train_req = MLTrainRequest(
        target_column=params.target_column,
        feature_columns=params.feature_columns,
        task_type=params.task_type,
        models=params.models,
    )
    report, pipelines = train_and_evaluate_experiment(
        source_df,
        train_req,
        dataset_id=target_id,
        dataset_name=ds_name,
        experiment_id=experiment_id,
        source_kind=source_kind,
    )
    save_ml_experiment(settings, report=report, pipelines=pipelines)
    context["ml_experiment_id"] = experiment_id
    context["ml_source_dataset_id"] = target_id
    context["ml_report"] = report
    return report


def _run_ml_evaluation(
    settings: Settings,
    dataset_id: str,
    params: BaseModel,
    context: dict[str, Any],
) -> dict[str, Any]:
    assert isinstance(params, MLEvalToolInput)
    target_id = context.get("ml_source_dataset_id") or context.get("prepared_dataset_id") or dataset_id
    exp_id = params.experiment_id or context.get("ml_experiment_id")
    report = load_ml_experiment(settings, target_id, experiment_id=exp_id)
    context["ml_report"] = report
    return {
        "experiment_id": report["experiment_id"],
        "dataset_id": report["dataset_id"],
        "task_type": report["task_type"],
        "target_column": report["target_column"],
        "comparison": report["comparison"],
        "models": report["models"],
    }


def _run_evidence_verification(
    settings: Settings,
    dataset_id: str,
    _params: BaseModel,
    context: dict[str, Any],
) -> dict[str, Any]:
    report = run_dataset_verification(settings, dataset_id)
    save_verification_report(settings, report)
    context["verification_report"] = report
    return report


class ToolRegistry:
    """Registry of validated Phase 2-6 analytical tools."""

    def __init__(self) -> None:
        self._tools: dict[str, ToolDefinition] = {}
        self._register_defaults()

    def _register_defaults(self) -> None:
        tools = [
            ToolDefinition(
                name="dataset_profiling",
                description="Inspect stored dataset dimensions, missing values, duplicates, and quality score.",
                phase="Phase 2",
                input_schema=EmptyToolInput,
                output_summary_schema={"row_count": "int", "column_count": "int", "quality_score": "int"},
                retryable=True,
                handler=_run_dataset_profiling,
            ),
            ToolDefinition(
                name="cleaning_recommendations",
                description="Detect missing values, duplicates, formatting issues, and recommend preparation actions.",
                phase="Phase 4",
                input_schema=EmptyToolInput,
                output_summary_schema={"missing_values": "list", "recommended_operations": "list"},
                retryable=True,
                handler=_run_cleaning_recommendations,
            ),
            ToolDefinition(
                name="data_cleaning",
                description="Execute explicit data cleaning operations on a separate copy without modifying originals.",
                phase="Phase 4",
                input_schema=CleaningToolInput,
                output_summary_schema={"prepared_dataset_id": "str", "rows_after": "int"},
                retryable=False,
                handler=_run_data_cleaning,
            ),
            ToolDefinition(
                name="statistical_analysis",
                description="Compute numerical, categorical, date, correlation, outlier, and automated insights.",
                phase="Phase 3",
                input_schema=StatisticalAnalysisInput,
                output_summary_schema={"numerical_analysis": "dict", "automated_insights": "list"},
                retryable=True,
                handler=_run_statistical_analysis,
            ),
            ToolDefinition(
                name="correlation_analysis",
                description="Compute pairwise Pearson and Spearman correlation matrices and strong relationships.",
                phase="Phase 3",
                input_schema=EmptyToolInput,
                output_summary_schema={"correlation_analysis": "dict"},
                retryable=True,
                handler=_run_correlation_analysis,
            ),
            ToolDefinition(
                name="outlier_detection",
                description="Detect potential numerical outliers using the non-destructive Tukey IQR fence method.",
                phase="Phase 3",
                input_schema=EmptyToolInput,
                output_summary_schema={"outlier_analysis": "dict"},
                retryable=True,
                handler=_run_outlier_detection,
            ),
            ToolDefinition(
                name="ml_recommendations",
                description="Detect classification/regression problems, candidate targets, and usable ML features.",
                phase="Phase 5",
                input_schema=EmptyToolInput,
                output_summary_schema={"candidate_targets": "list", "ml_ready": "bool"},
                retryable=True,
                handler=_run_ml_recommendations,
            ),
            ToolDefinition(
                name="ml_training",
                description="Train leakage-safe baseline classification or regression models using explicit target.",
                phase="Phase 5",
                input_schema=MLTrainToolInput,
                output_summary_schema={"experiment_id": "str", "comparison": "dict"},
                retryable=False,
                handler=_run_ml_training,
            ),
            ToolDefinition(
                name="ml_evaluation",
                description="Retrieve and compare evaluation metrics for a trained ML experiment.",
                phase="Phase 5",
                input_schema=MLEvalToolInput,
                output_summary_schema={"comparison": "dict", "models": "list"},
                retryable=True,
                handler=_run_ml_evaluation,
            ),
            ToolDefinition(
                name="evidence_verification",
                description="Independently recompute and verify Phase 2-5 outputs, hashes, and provenance.",
                phase="Phase 6",
                input_schema=EmptyToolInput,
                output_summary_schema={"overall_status": "str", "total_checks": "int"},
                retryable=True,
                handler=_run_evidence_verification,
            ),
        ]
        for tool in tools:
            self._tools[tool.name] = tool

    def list_tools(self) -> list[dict[str, Any]]:
        return [
            {
                "name": t.name,
                "description": t.description,
                "phase": t.phase,
                "retryable": t.retryable,
                "input_schema": t.input_schema.model_json_schema(),
                "output_summary_schema": t.output_summary_schema,
            }
            for t in self._tools.values()
        ]

    def get_tool(self, name: str) -> ToolDefinition:
        if name not in self._tools:
            raise KeyError(f"Unregistered tool '{name}'.")
        return self._tools[name]

    def validate_and_execute(
        self,
        name: str,
        *,
        settings: Settings,
        dataset_id: str,
        raw_params: dict[str, Any],
        context: dict[str, Any],
    ) -> dict[str, Any]:
        tool = self.get_tool(name)
        validated_input = tool.input_schema.model_validate(raw_params)
        return tool.handler(settings, dataset_id, validated_input, context)


TOOL_REGISTRY = ToolRegistry()
