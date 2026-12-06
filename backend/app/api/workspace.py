"""Read-only workspace summary endpoint aggregating real backend state."""

from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends

from app.config import Settings, get_settings
from app.data_engine.storage import list_dataset_summaries

router = APIRouter(prefix="/api/workspace", tags=["workspace"])


@router.get("/summary")
def get_workspace_summary(settings: Settings = Depends(get_settings)) -> dict[str, Any]:
    """Return actual counts and recent activity across datasets, analyses, and cleaning runs."""
    datasets = list_dataset_summaries(settings)

    # Count actual datasets on disk (in case total exceeds recent_datasets_limit)
    total_datasets = (
        sum(1 for _ in settings.metadata_dir.glob("*.json"))
        if settings.metadata_dir.exists()
        else 0
    )

    recent_analyses: list[dict[str, Any]] = []
    completed_analyses_count = 0
    if settings.analysis_dir.exists():
        for analysis_file in settings.analysis_dir.glob("*.json"):
            try:
                report = json.loads(analysis_file.read_text(encoding="utf-8"))
                completed_analyses_count += 1
                overview = report.get("dataset_overview", {})
                outliers = report.get("outlier_analysis", {})
                recent_analyses.append(
                    {
                        "dataset_id": report["dataset_id"],
                        "dataset_name": overview.get("dataset_name", "Unknown"),
                        "generated_at": report.get("generated_at", ""),
                        "row_count": overview.get("row_count", 0),
                        "column_count": overview.get("column_count", 0),
                        "insights_count": len(report.get("automated_insights", [])),
                        "total_outliers_detected": outliers.get("total_outliers_detected", 0),
                    }
                )
            except (OSError, json.JSONDecodeError, KeyError, TypeError):
                continue

    recent_analyses.sort(key=lambda item: item.get("generated_at", ""), reverse=True)

    recent_preparations: list[dict[str, Any]] = []
    prepared_datasets_count = 0
    if settings.cleaning_dir.exists():
        for cleaning_file in settings.cleaning_dir.glob("*.json"):
            if cleaning_file.name.startswith("latest_"):
                continue
            try:
                report = json.loads(cleaning_file.read_text(encoding="utf-8"))
                prepared_datasets_count += 1
                recent_preparations.append(
                    {
                        "original_dataset_id": report["original_dataset_id"],
                        "prepared_dataset_id": report["prepared_dataset_id"],
                        "original_dataset_name": report.get("original_dataset_name", ""),
                        "prepared_dataset_name": report.get("prepared_dataset_name", ""),
                        "output_format": report.get("output_format", "csv"),
                        "generated_at": report.get("generated_at", ""),
                        "operations_performed": report.get("operations_performed", []),
                        "rows_before": report.get("rows_before", 0),
                        "rows_after": report.get("rows_after", 0),
                        "missing_values_before": report.get("missing_values_before", 0),
                        "missing_values_after": report.get("missing_values_after", 0),
                    }
                )
            except (OSError, json.JSONDecodeError, KeyError, TypeError):
                continue

    recent_preparations.sort(key=lambda item: item.get("generated_at", ""), reverse=True)

    ml_models_dir = settings.ml_dir / "models"
    available_ml_models = (
        sum(1 for _ in ml_models_dir.glob("*.joblib"))
        if ml_models_dir.exists()
        else 0
    )

    verification_reports_count = 0
    recent_verifications: list[dict[str, Any]] = []
    if settings.verification_dir.exists():
        for ver_file in settings.verification_dir.glob("*.json"):
            if ver_file.name.startswith("latest_"):
                continue
            try:
                v_rep = json.loads(ver_file.read_text(encoding="utf-8"))
                verification_reports_count += 1
                recent_verifications.append(
                    {
                        "verification_id": v_rep["verification_id"],
                        "dataset_id": v_rep["dataset_id"],
                        "dataset_name": v_rep.get("dataset_name", ""),
                        "verification_timestamp": v_rep.get("verification_timestamp", ""),
                        "overall_status": v_rep.get("overall_status", "WARNING"),
                        "total_checks": v_rep.get("total_checks", 0),
                        "passed_checks": v_rep.get("passed_checks", 0),
                        "failed_checks": v_rep.get("failed_checks", 0),
                    }
                )
            except (OSError, json.JSONDecodeError, KeyError, TypeError):
                continue
    recent_verifications.sort(key=lambda item: item.get("verification_timestamp", ""), reverse=True)

    recent_workflows: list[dict[str, Any]] = []
    workflows_count = 0
    if settings.agent_dir.exists():
        for wf_file in settings.agent_dir.glob("*.json"):
            try:
                wf = json.loads(wf_file.read_text(encoding="utf-8"))
                workflows_count += 1
                recent_workflows.append(
                    {
                        "workflow_id": wf["workflow_id"],
                        "dataset_id": wf["dataset_id"],
                        "user_instruction": wf.get("user_instruction", ""),
                        "status": wf.get("status", "planned"),
                        "progress_percentage": wf.get("progress_percentage", 0),
                        "created_at": wf.get("created_at", ""),
                        "completed_at": wf.get("completed_at"),
                        "steps_count": len(wf.get("steps", [])),
                    }
                )
            except (OSError, json.JSONDecodeError, KeyError, TypeError):
                continue
    recent_workflows.sort(key=lambda item: item.get("created_at", ""), reverse=True)

    return {
        "application": settings.app_name,
        "version": settings.app_version,
        "status": "healthy",
        "counts": {
            "total_datasets": total_datasets,
            "completed_analyses": completed_analyses_count,
            "prepared_datasets": prepared_datasets_count,
            "available_ml_models": available_ml_models,
            "verification_reports": verification_reports_count,
            "agent_workflows": workflows_count,
        },
        "recent_datasets": datasets[:10],
        "recent_analyses": recent_analyses[:10],
        "recent_preparations": recent_preparations[:10],
        "recent_verifications": recent_verifications[:10],
        "recent_workflows": recent_workflows[:10],
        "system_info": {
            "supported_formats": [".csv", ".xlsx"],
            "max_upload_mb": settings.max_upload_mb,
            "high_missing_threshold_pct": settings.high_missing_threshold_pct,
            "critical_missing_threshold_pct": settings.critical_missing_threshold_pct,
            "ml_status": "Phase 5 Machine Learning Engine active",
            "active_phases": [
                "Phase 1: Core FastAPI Service",
                "Phase 2: Dataset Ingestion & Quality Engine",
                "Phase 3: Autonomous Statistical Analysis",
                "Phase 4: Data Cleaning & Preparation",
                "Phase 5: Machine Learning Engine",
                "Phase 6: Evidence Verification Engine",
                "Phase 7: Autonomous AI Agent Orchestration",
            ],
        },
    }
