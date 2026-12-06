"""Safe persistence for autonomous agent plans, workflow state, and execution history."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from app.config import Settings
from app.data_engine.validation import DatasetValidationError, validate_dataset_id


def _ensure_agent_dir(settings: Settings) -> Path:
    agent_dir = settings.agent_dir.resolve()
    agent_dir.mkdir(parents=True, exist_ok=True)
    return agent_dir


def _safe_child_path(base_dir: Path, filename: str) -> Path:
    resolved_base = base_dir.resolve()
    candidate = (resolved_base / filename).resolve()
    if candidate.parent != resolved_base:
        raise DatasetValidationError(
            status_code=400,
            message="Invalid agent storage path resolution.",
            error_code="INVALID_STORAGE_PATH",
        )
    return candidate


def save_workflow_record(settings: Settings, workflow_state: dict[str, Any]) -> None:
    """Persist workflow plan, status, logs, and aggregated results."""
    agent_dir = _ensure_agent_dir(settings)
    workflow_id = validate_dataset_id(workflow_state["workflow_id"])
    validate_dataset_id(workflow_state["dataset_id"])

    path = _safe_child_path(agent_dir, f"{workflow_id}.json")
    path.write_text(json.dumps(workflow_state, ensure_ascii=False, indent=2), encoding="utf-8")


def load_workflow_record(
    settings: Settings,
    dataset_id: str,
    workflow_id: str,
) -> dict[str, Any]:
    """Load a workflow state record ensuring it belongs to dataset_id."""
    agent_dir = _ensure_agent_dir(settings)
    validated_dataset_id = validate_dataset_id(dataset_id)
    validated_wf_id = validate_dataset_id(workflow_id)

    path = _safe_child_path(agent_dir, f"{validated_wf_id}.json")
    if not path.exists():
        raise DatasetValidationError(
            status_code=404,
            message=f"Workflow '{validated_wf_id}' was not found.",
            error_code="WORKFLOW_NOT_FOUND",
        )

    data = json.loads(path.read_text(encoding="utf-8"))
    if data.get("dataset_id") != validated_dataset_id:
        raise DatasetValidationError(
            status_code=404,
            message=f"Workflow '{validated_wf_id}' does not belong to dataset '{validated_dataset_id}'.",
            error_code="WORKFLOW_NOT_FOUND",
        )
    return data


def list_workflows_for_dataset(settings: Settings, dataset_id: str) -> list[dict[str, Any]]:
    """List workflow execution history for a dataset sorted newest first."""
    agent_dir = _ensure_agent_dir(settings)
    validated_dataset_id = validate_dataset_id(dataset_id)
    items: list[dict[str, Any]] = []

    for wf_file in agent_dir.glob("*.json"):
        try:
            data = json.loads(wf_file.read_text(encoding="utf-8"))
            if data.get("dataset_id") != validated_dataset_id:
                continue
            items.append(
                {
                    "workflow_id": data["workflow_id"],
                    "dataset_id": data["dataset_id"],
                    "user_instruction": data.get("user_instruction", ""),
                    "status": data.get("status"),
                    "progress_percentage": data.get("progress_percentage", 0),
                    "created_at": data.get("created_at"),
                    "completed_at": data.get("completed_at"),
                    "steps_count": len(data.get("steps", [])),
                }
            )
        except (OSError, json.JSONDecodeError, KeyError, TypeError):
            continue

    items.sort(key=lambda item: item.get("created_at", ""), reverse=True)
    return items


def is_cancellation_requested(settings: Settings, workflow_id: str) -> bool:
    """Check whether cancellation has been requested for an in-progress workflow."""
    agent_dir = _ensure_agent_dir(settings)
    validated_wf_id = validate_dataset_id(workflow_id)
    path = _safe_child_path(agent_dir, f"{validated_wf_id}.json")
    if not path.exists():
        return False
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return bool(data.get("cancel_requested", False))
    except (OSError, json.JSONDecodeError):
        return False


def request_workflow_cancellation(
    settings: Settings,
    dataset_id: str,
    workflow_id: str,
) -> dict[str, Any]:
    """Flag a workflow for cancellation and update pending steps if not yet finished."""
    record = load_workflow_record(settings, dataset_id, workflow_id)
    if record["status"] in {"completed", "failed", "completed_with_errors", "cancelled"}:
        return record

    record["cancel_requested"] = True
    for step in record.get("steps", []):
        if step["status"] == "pending":
            step["status"] = "cancelled"
            step["error"] = "Cancelled by user request."
    record["status"] = "cancelled"
    save_workflow_record(settings, record)
    return record
