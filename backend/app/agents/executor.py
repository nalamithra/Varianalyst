"""Dependency-aware sequential workflow executor with retries, logging, and error isolation."""

from __future__ import annotations

import datetime as dt
import time
from typing import Any

from app.agents.aggregator import aggregate_workflow_results
from app.agents.schemas import WorkflowPlan
from app.agents.storage import is_cancellation_requested, save_workflow_record
from app.agents.tools import TOOL_REGISTRY
from app.config import Settings
from app.data_engine.validation import DatasetValidationError


def _now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat()


def initialize_workflow_record(plan: WorkflowPlan, *, max_retries: int = 1) -> dict[str, Any]:
    """Create initial persisted workflow state record from a validated plan."""
    step_states = [
        {
            "step_id": step.step_id,
            "tool_name": step.tool_name,
            "description": step.description,
            "depends_on": step.depends_on,
            "status": "pending",
            "attempts": 0,
            "started_at": None,
            "completed_at": None,
            "duration_ms": None,
            "error": None,
            "error_code": None,
            "output_summary": None,
        }
        for step in plan.steps
    ]
    return {
        "workflow_id": plan.workflow_id,
        "dataset_id": plan.dataset_id,
        "user_instruction": plan.user_instruction,
        "status": "planned",
        "cancel_requested": False,
        "max_retries": max_retries,
        "progress_percentage": 0,
        "created_at": plan.created_at,
        "started_at": None,
        "completed_at": None,
        "plan": plan.model_dump(),
        "steps": step_states,
        "logs": [
            {
                "timestamp": plan.created_at,
                "level": "INFO",
                "step_id": None,
                "message": f"Workflow planned with {len(plan.steps)} step(s).",
            }
        ],
        "results": None,
    }


def execute_workflow(
    settings: Settings,
    *,
    plan: WorkflowPlan,
    max_retries: int = 1,
    existing_record: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Execute a validated workflow plan sequentially with error isolation and state persistence."""
    workflow_state = existing_record or initialize_workflow_record(plan, max_retries=max_retries)
    workflow_state["status"] = "running"
    workflow_state["started_at"] = _now_iso()
    save_workflow_record(settings, workflow_state)

    context: dict[str, Any] = {}
    step_map = {s["step_id"]: s for s in workflow_state["steps"]}
    total_steps = len(workflow_state["steps"])

    for idx, planned_step in enumerate(plan.steps):
        step_state = step_map[planned_step.step_id]

        # Check persisted cancellation flag before starting each step
        if is_cancellation_requested(settings, plan.workflow_id):
            workflow_state["cancel_requested"] = True
            step_state["status"] = "cancelled"
            step_state["error"] = "Cancelled by user request."
            workflow_state["logs"].append(
                {
                    "timestamp": _now_iso(),
                    "level": "WARNING",
                    "step_id": planned_step.step_id,
                    "message": "Step cancelled prior to execution.",
                }
            )
            continue

        # Verify all upstream dependencies completed
        failed_or_skipped_deps = [
            dep
            for dep in planned_step.depends_on
            if step_map[dep]["status"] != "completed"
        ]
        # Note: evidence_verification is allowed to run even if an optional upstream step (like ml_training) failed,
        # so it can audit whatever phases succeeded!
        if failed_or_skipped_deps and planned_step.tool_name != "evidence_verification":
            step_state["status"] = "skipped"
            step_state["error"] = (
                f"Skipped because dependency {failed_or_skipped_deps} did not complete."
            )
            workflow_state["logs"].append(
                {
                    "timestamp": _now_iso(),
                    "level": "WARNING",
                    "step_id": planned_step.step_id,
                    "message": step_state["error"],
                }
            )
            workflow_state["progress_percentage"] = round(((idx + 1) / total_steps) * 100)
            save_workflow_record(settings, workflow_state)
            continue

        tool = TOOL_REGISTRY.get_tool(planned_step.tool_name)
        allowed_attempts = 1 + (max_retries if (tool.retryable and planned_step.retryable) else 0)

        step_state["status"] = "running"
        step_state["started_at"] = _now_iso()
        start_mono = time.perf_counter()
        workflow_state["logs"].append(
            {
                "timestamp": step_state["started_at"],
                "level": "INFO",
                "step_id": planned_step.step_id,
                "message": f"Executing tool '{planned_step.tool_name}'.",
            }
        )

        succeeded = False
        last_error_msg: str | None = None
        last_error_code: str | None = None

        for attempt in range(1, allowed_attempts + 1):
            step_state["attempts"] = attempt
            try:
                output = TOOL_REGISTRY.validate_and_execute(
                    planned_step.tool_name,
                    settings=settings,
                    dataset_id=plan.dataset_id,
                    raw_params=planned_step.parameters,
                    context=context,
                )
                step_state["status"] = "completed"
                step_state["completed_at"] = _now_iso()
                step_state["duration_ms"] = round((time.perf_counter() - start_mono) * 1000, 2)
                step_state["output_summary"] = _summarize_tool_output(planned_step.tool_name, output)
                workflow_state["logs"].append(
                    {
                        "timestamp": step_state["completed_at"],
                        "level": "INFO",
                        "step_id": planned_step.step_id,
                        "message": f"Completed '{planned_step.tool_name}' on attempt {attempt}.",
                    }
                )
                succeeded = True
                break
            except DatasetValidationError as exc:
                # Deterministic domain/validation errors are not retried
                last_error_msg = exc.message
                last_error_code = exc.error_code
                break
            except Exception as exc:
                last_error_msg = str(exc)
                last_error_code = "TOOL_EXECUTION_ERROR"
                workflow_state["logs"].append(
                    {
                        "timestamp": _now_iso(),
                        "level": "WARNING",
                        "step_id": planned_step.step_id,
                        "message": f"Attempt {attempt} failed for '{planned_step.tool_name}': {last_error_msg}",
                    }
                )

        if not succeeded:
            step_state["status"] = "failed"
            step_state["completed_at"] = _now_iso()
            step_state["duration_ms"] = round((time.perf_counter() - start_mono) * 1000, 2)
            step_state["error"] = last_error_msg
            step_state["error_code"] = last_error_code
            workflow_state["logs"].append(
                {
                    "timestamp": step_state["completed_at"],
                    "level": "ERROR",
                    "step_id": planned_step.step_id,
                    "message": f"Step '{planned_step.step_id}' failed: {last_error_msg}",
                }
            )

        workflow_state["progress_percentage"] = round(((idx + 1) / total_steps) * 100)
        save_workflow_record(settings, workflow_state)

    statuses = {s["status"] for s in workflow_state["steps"]}
    if workflow_state["cancel_requested"] or "cancelled" in statuses:
        workflow_state["status"] = "cancelled"
    elif "failed" in statuses and "completed" in statuses:
        workflow_state["status"] = "completed_with_errors"
    elif "failed" in statuses:
        workflow_state["status"] = "failed"
    else:
        workflow_state["status"] = "completed"

    workflow_state["completed_at"] = _now_iso()
    workflow_state["results"] = aggregate_workflow_results(
        workflow_state=workflow_state,
        context=context,
    )
    save_workflow_record(settings, workflow_state)
    return workflow_state


def _summarize_tool_output(tool_name: str, output: dict[str, Any]) -> dict[str, Any]:
    if tool_name == "dataset_profiling":
        return {
            "row_count": output.get("row_count"),
            "column_count": output.get("column_count"),
            "quality_score": output.get("quality_score"),
        }
    if tool_name == "cleaning_recommendations":
        return {
            "recommended_operations_count": len(output.get("recommended_operations", [])),
            "duplicate_row_count": output.get("duplicate_summary", {}).get("duplicate_row_count"),
        }
    if tool_name == "data_cleaning":
        return {
            "prepared_dataset_id": output.get("prepared_dataset_id"),
            "rows_before": output.get("rows_before"),
            "rows_after": output.get("rows_after"),
            "missing_values_after": output.get("missing_values_after"),
        }
    if tool_name == "statistical_analysis":
        return {
            "numerical_columns_count": output.get("numerical_analysis", {}).get("numerical_columns_count"),
            "insights_count": len(output.get("automated_insights", [])),
        }
    if tool_name == "correlation_analysis":
        return {
            "pairs_count": len(output.get("correlation_analysis", {}).get("pairs", [])),
        }
    if tool_name == "outlier_detection":
        return {
            "total_outliers_detected": output.get("outlier_analysis", {}).get("total_outliers_detected"),
        }
    if tool_name == "ml_recommendations":
        return {
            "ml_ready": output.get("ml_ready"),
            "candidate_targets_count": len(output.get("candidate_targets", [])),
        }
    if tool_name == "ml_training":
        return {
            "experiment_id": output.get("experiment_id"),
            "task_type": output.get("task_type"),
            "best_model_name": output.get("comparison", {}).get("best_model_name"),
            "best_model_score": output.get("comparison", {}).get("best_model_score"),
        }
    if tool_name == "ml_evaluation":
        return {
            "experiment_id": output.get("experiment_id"),
            "best_model_name": output.get("comparison", {}).get("best_model_name"),
        }
    if tool_name == "evidence_verification":
        return {
            "verification_id": output.get("verification_id"),
            "overall_status": output.get("overall_status"),
            "passed_checks": output.get("passed_checks"),
            "failed_checks": output.get("failed_checks"),
        }
    return {}
