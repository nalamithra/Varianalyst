"""Orchestrator for the Varianalyst Phase 3 autonomous data analysis engine."""

from __future__ import annotations

import datetime as dt
from typing import Any

import pandas as pd

from app.analysis_engine.categorical import analyze_categorical_columns
from app.analysis_engine.correlation import analyze_correlations
from app.analysis_engine.dates import analyze_date_columns
from app.analysis_engine.insights import generate_automated_insights
from app.analysis_engine.numerical import analyze_numerical_columns
from app.analysis_engine.outliers import analyze_outliers


def run_dataset_analysis(
    df: pd.DataFrame,
    *,
    dataset_id: str,
    profile: dict[str, Any],
    high_missing_threshold_pct: float = 20.0,
) -> dict[str, Any]:
    """Execute full statistical analysis on a dataset without mutating the source DataFrame."""
    df_readonly = df.copy(deep=False)

    dataset_overview = {
        "dataset_id": dataset_id,
        "dataset_name": profile["dataset_name"],
        "file_type": profile["file_type"],
        "row_count": profile["row_count"],
        "column_count": profile["column_count"],
        "total_missing_values": profile["total_missing_values"],
        "total_missing_percentage": profile["total_missing_percentage"],
        "duplicate_row_count": profile["duplicate_row_count"],
        "duplicate_row_percentage": profile["duplicate_row_percentage"],
    }

    date_analysis = analyze_date_columns(df_readonly)
    detected_date_cols = set(date_analysis.get("detected_columns", []))

    numerical_analysis = analyze_numerical_columns(df_readonly)
    categorical_analysis = analyze_categorical_columns(
        df_readonly,
        detected_date_columns=detected_date_cols,
    )
    correlation_analysis = analyze_correlations(
        df_readonly,
        numerical_analysis=numerical_analysis,
    )
    outlier_analysis = analyze_outliers(df_readonly)

    automated_insights, warnings_and_limitations = generate_automated_insights(
        df_readonly,
        dataset_overview=dataset_overview,
        numerical_analysis=numerical_analysis,
        categorical_analysis=categorical_analysis,
        correlation_analysis=correlation_analysis,
        outlier_analysis=outlier_analysis,
        date_analysis=date_analysis,
        high_missing_threshold_pct=high_missing_threshold_pct,
    )

    return {
        "dataset_id": dataset_id,
        "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(),
        "analysis_version": "0.3.0",
        "dataset_overview": dataset_overview,
        "numerical_analysis": numerical_analysis,
        "categorical_analysis": categorical_analysis,
        "correlation_analysis": correlation_analysis,
        "outlier_analysis": outlier_analysis,
        "date_analysis": date_analysis,
        "automated_insights": automated_insights,
        "warnings_and_limitations": warnings_and_limitations,
    }
