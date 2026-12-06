"""FastAPI routes for Phase 7 Autonomous AI Agent Orchestration."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends

from app.agents.executor import execute_workflow, initialize_workflow_record
from app.agents.planner import create_workflow_plan
from app.agents.schemas import AgentPlanRequest, AgentRunRequest, WorkflowPlan
from app.agents.storage import (
    list_workflows_for_dataset,
    load_workflow_record,
    request_workflow_cancellation,
    save_workflow_record,
)
from app.agents.tools import TOOL_REGISTRY
from app.config import Settings, get_settings
from app.data_engine.storage import load_dataset_record
from app.data_engine.validation import DatasetValidationError

router = APIRouter(tags=["agent-orchestration"])


@router.get("/api/agent/tools")
def list_registered_agent_tools() -> dict[str, Any]:
    """Return all registered analytical tools and their validated input/output schemas."""
    tools = TOOL_REGISTRY.list_tools()
    return {
        "tools_count": len(tools),
        "tools": tools,
    }


@router.post("/api/datasets/{dataset_id}/agent/plan")
def plan_agent_workflow(
    dataset_id: str,
    payload: AgentPlanRequest,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Interpret natural-language instruction and return a validated dependency-ordered plan."""
    plan = create_workflow_plan(settings, dataset_id=dataset_id, request=payload)
    record = initialize_workflow_record(plan, max_retries=payload.max_retries)
    save_workflow_record(settings, record)
    return plan.model_dump()


@router.post("/api/datasets/{dataset_id}/agent/run")
def run_agent_workflow(
    dataset_id: str,
    payload: AgentRunRequest,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Plan (or resume a saved plan) and execute an autonomous analytics workflow."""
    existing_record: dict[str, Any] | None = None
    if payload.workflow_id:
        existing_record = load_workflow_record(settings, dataset_id, payload.workflow_id)
        plan = WorkflowPlan.model_validate(existing_record["plan"])
    else:
        plan = create_workflow_plan(settings, dataset_id=dataset_id, request=payload)

    workflow_state = execute_workflow(
        settings,
        plan=plan,
        max_retries=payload.max_retries,
        existing_record=existing_record,
    )
    return {
        "workflow_id": workflow_state["workflow_id"],
        "dataset_id": workflow_state["dataset_id"],
        "status": workflow_state["status"],
        "progress_percentage": workflow_state["progress_percentage"],
        "created_at": workflow_state["created_at"],
        "completed_at": workflow_state["completed_at"],
        "results": workflow_state["results"],
    }


@router.get("/api/datasets/{dataset_id}/agent/workflows")
def list_dataset_workflows(
    dataset_id: str,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """List agent workflow execution history for a dataset."""
    load_dataset_record(settings, dataset_id)
    workflows = list_workflows_for_dataset(settings, dataset_id)
    return {
        "dataset_id": dataset_id,
        "count": len(workflows),
        "workflows": workflows,
    }


@router.get("/api/datasets/{dataset_id}/agent/workflows/{workflow_id}")
def get_workflow_state(
    dataset_id: str,
    workflow_id: str,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Retrieve workflow plan, step-by-step statuses, progress, and execution logs."""
    load_dataset_record(settings, dataset_id)
    return load_workflow_record(settings, dataset_id, workflow_id)


@router.get("/api/datasets/{dataset_id}/agent/workflows/{workflow_id}/results")
def get_workflow_results(
    dataset_id: str,
    workflow_id: str,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Retrieve the unified aggregated results report for a workflow."""
    load_dataset_record(settings, dataset_id)
    record = load_workflow_record(settings, dataset_id, workflow_id)
    if record.get("results") is None:
        raise DatasetValidationError(
            status_code=404,
            message=f"Workflow '{workflow_id}' has not completed execution yet (status='{record['status']}').",
            error_code="WORKFLOW_RESULTS_NOT_READY",
        )
    return record["results"]


@router.post("/api/datasets/{dataset_id}/agent/workflows/{workflow_id}/cancel")
def cancel_workflow(
    dataset_id: str,
    workflow_id: str,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Request cancellation for a planned or running workflow."""
    load_dataset_record(settings, dataset_id)
    return request_workflow_cancellation(settings, dataset_id, workflow_id)
