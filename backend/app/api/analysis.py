"""API routes for autonomous dataset analysis, correlations, outliers, and insights."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query

from app.analysis_engine.storage import execute_and_store_analysis
from app.config import Settings, get_settings

router = APIRouter(prefix="/api/datasets", tags=["analysis"])


@router.post("/{dataset_id}/analysis/run")
def run_dataset_analysis_endpoint(
    dataset_id: str,
    force: bool = Query(default=True, description="Recompute analysis even if cached."),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Run autonomous statistical analysis on an uploaded dataset and store the report."""
    return execute_and_store_analysis(settings, dataset_id, force_recompute=force)


@router.get("/{dataset_id}/analysis")
def get_complete_analysis_report(
    dataset_id: str,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Retrieve the complete Phase 3 analysis report for a dataset."""
    return execute_and_store_analysis(settings, dataset_id, force_recompute=False)


@router.get("/{dataset_id}/analysis/summaries")
def get_numerical_and_categorical_summaries(
    dataset_id: str,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Retrieve numerical, categorical, and date distribution summaries."""
    report = execute_and_store_analysis(settings, dataset_id, force_recompute=False)
    return {
        "dataset_id": report["dataset_id"],
        "generated_at": report["generated_at"],
        "dataset_overview": report["dataset_overview"],
        "numerical_analysis": report["numerical_analysis"],
        "categorical_analysis": report["categorical_analysis"],
        "date_analysis": report["date_analysis"],
        "warnings_and_limitations": report["warnings_and_limitations"],
    }


@router.get("/{dataset_id}/analysis/correlations")
def get_correlation_results(
    dataset_id: str,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Retrieve Pearson and Spearman correlation matrices and pair relationships."""
    report = execute_and_store_analysis(settings, dataset_id, force_recompute=False)
    return {
        "dataset_id": report["dataset_id"],
        "generated_at": report["generated_at"],
        "correlation_analysis": report["correlation_analysis"],
    }


@router.get("/{dataset_id}/analysis/outliers")
def get_outlier_results(
    dataset_id: str,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Retrieve IQR outlier detection findings per numerical column."""
    report = execute_and_store_analysis(settings, dataset_id, force_recompute=False)
    return {
        "dataset_id": report["dataset_id"],
        "generated_at": report["generated_at"],
        "outlier_analysis": report["outlier_analysis"],
    }


@router.get("/{dataset_id}/analysis/insights")
def get_automated_insights(
    dataset_id: str,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Retrieve evidence-verified automated insights and analytical limitations."""
    report = execute_and_store_analysis(settings, dataset_id, force_recompute=False)
    return {
        "dataset_id": report["dataset_id"],
        "generated_at": report["generated_at"],
        "insights_count": len(report["automated_insights"]),
        "automated_insights": report["automated_insights"],
        "warnings_and_limitations": report["warnings_and_limitations"],
    }
