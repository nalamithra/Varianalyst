"""Unified workflow result aggregator compiling strictly observed step outputs."""

from __future__ import annotations

from typing import Any


def aggregate_workflow_results(
    *,
    workflow_state: dict[str, Any],
    context: dict[str, Any],
) -> dict[str, Any]:
    """Build a unified, non-fabricated report from actual completed workflow steps."""
    plan = workflow_state["plan"]
    step_states = workflow_state["steps"]

    completed_steps = [s["step_id"] for s in step_states if s["status"] == "completed"]
    failed_steps = [s for s in step_states if s["status"] == "failed"]
    skipped_steps = [s for s in step_states if s["status"] == "skipped"]

    profile = context.get("profile")
    analysis_report = context.get("analysis_report")
    cleaning_report = context.get("cleaning_report")
    cleaning_recs = context.get("cleaning_recommendations")
    ml_report = context.get("ml_report")
    ml_recs = context.get("ml_recommendations")
    verification_report = context.get("verification_report")

    dataset_info = (
        {
            "dataset_id": profile["dataset_id"],
            "dataset_name": profile["dataset_name"],
            "file_type": profile["file_type"],
            "row_count": profile["row_count"],
            "column_count": profile["column_count"],
            "total_missing_values": profile["total_missing_values"],
            "duplicate_row_count": profile["duplicate_row_count"],
        }
        if profile
        else {"dataset_id": plan["dataset_id"]}
    )

    analysis_summaries = None
    if analysis_report is not None:
        analysis_summaries = {
            "generated_at": analysis_report.get("generated_at"),
            "numerical_columns_count": analysis_report.get("numerical_analysis", {}).get(
                "numerical_columns_count", 0
            ),
            "categorical_columns_count": analysis_report.get("categorical_analysis", {}).get(
                "categorical_columns_count", 0
            ),
            "date_columns_count": analysis_report.get("date_analysis", {}).get(
                "date_columns_count", 0
            ),
            "total_outliers_detected": analysis_report.get("outlier_analysis", {}).get(
                "total_outliers_detected", 0
            ),
            "correlation_pairs_count": len(
                analysis_report.get("correlation_analysis", {}).get("pairs", [])
            ),
            "automated_insights": analysis_report.get("automated_insights", []),
            "correlation_analysis": analysis_report.get("correlation_analysis"),
            "outlier_analysis": analysis_report.get("outlier_analysis"),
        }

    cleaning_summaries = None
    if cleaning_report is not None or cleaning_recs is not None:
        cleaning_summaries = {
            "recommendations": cleaning_recs,
            "cleaning_report": cleaning_report,
        }

    ml_evaluation_results = None
    if ml_report is not None or ml_recs is not None:
        ml_evaluation_results = {
            "recommendations": ml_recs,
            "experiment_id": ml_report.get("experiment_id") if ml_report else None,
            "task_type": ml_report.get("task_type") if ml_report else None,
            "target_column": ml_report.get("target_column") if ml_report else None,
            "comparison": ml_report.get("comparison") if ml_report else None,
            "models": ml_report.get("models") if ml_report else None,
        }

    verification_results = None
    evidence_references: list[str] = []
    if verification_report is not None:
        verification_results = {
            "verification_id": verification_report["verification_id"],
            "overall_status": verification_report["overall_status"],
            "total_checks": verification_report["total_checks"],
            "passed_checks": verification_report["passed_checks"],
            "warning_checks": verification_report["warning_checks"],
            "failed_checks": verification_report["failed_checks"],
            "lineage": verification_report.get("lineage"),
        }
        evidence_references = list(verification_report.get("evidence_references", []))

    warnings: list[str] = []
    for s in failed_steps:
        warnings.append(
            f"Step '{s['step_id']}' ({s['tool_name']}) failed: {s.get('error', 'Unknown error')}."
        )
    for s in skipped_steps:
        warnings.append(
            f"Step '{s['step_id']}' ({s['tool_name']}) was skipped: {s.get('error', 'Dependency not met')}."
        )

    limitations = list(plan.get("risks_and_limitations", []))
    if verification_report:
        for item in verification_report.get("limitations_and_warnings", []):
            if item not in limitations:
                limitations.append(item)

    return {
        "workflow_id": workflow_state["workflow_id"],
        "dataset_id": workflow_state["dataset_id"],
        "dataset_information": dataset_info,
        "user_instruction": plan["user_instruction"],
        "execution_plan": plan,
        "completed_steps": completed_steps,
        "step_statuses": step_states,
        "analysis_summaries": analysis_summaries,
        "cleaning_summaries": cleaning_summaries,
        "ml_evaluation_results": ml_evaluation_results,
        "verification_results": verification_results,
        "evidence_references": evidence_references,
        "warnings": warnings,
        "limitations": limitations,
        "final_execution_status": workflow_state["status"],
    }
