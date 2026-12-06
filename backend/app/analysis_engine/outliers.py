"""Autonomous outlier detection using the Tukey IQR method."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from app.data_engine.serialization import round_or_none

IQR_MULTIPLIER = 1.5
MAX_SAMPLE_OUTLIERS = 10


def analyze_outliers(df: pd.DataFrame) -> dict[str, Any]:
    """Identify potential statistical outliers in numerical columns without modifying data."""
    columns_report: list[dict[str, Any]] = []
    warnings: list[str] = []
    columns_with_outliers = 0
    total_outliers_detected = 0

    for col in df.columns:
        col_name = str(col)
        series = df[col]
        if not pd.api.types.is_numeric_dtype(series.dtype) or pd.api.types.is_bool_dtype(
            series.dtype
        ):
            continue

        numeric = pd.to_numeric(series, errors="coerce")
        finite_mask = np.isfinite(numeric.to_numpy(dtype="float64", na_value=np.nan))
        clean = numeric[finite_mask]
        non_null_count = int(len(clean))

        if non_null_count < 4:
            warnings.append(
                f"Column '{col_name}' has only {non_null_count} valid values; "
                "at least 4 values are required for reliable IQR outlier detection."
            )
            columns_report.append(
                {
                    "column": col_name,
                    "status": "skipped_insufficient_data",
                    "non_null_count": non_null_count,
                    "q1": None,
                    "q3": None,
                    "iqr": None,
                    "lower_fence": None,
                    "upper_fence": None,
                    "outlier_count": 0,
                    "outlier_percentage": 0.0,
                    "below_lower_count": 0,
                    "above_upper_count": 0,
                    "sample_outliers": [],
                    "method": "tukey_iqr_1.5",
                }
            )
            continue

        q1 = float(clean.quantile(0.25))
        q3 = float(clean.quantile(0.75))
        iqr = q3 - q1

        if iqr == 0.0:
            columns_report.append(
                {
                    "column": col_name,
                    "status": "zero_iqr",
                    "non_null_count": non_null_count,
                    "q1": round_or_none(q1),
                    "q3": round_or_none(q3),
                    "iqr": 0.0,
                    "lower_fence": round_or_none(q1),
                    "upper_fence": round_or_none(q3),
                    "outlier_count": 0,
                    "outlier_percentage": 0.0,
                    "below_lower_count": 0,
                    "above_upper_count": 0,
                    "sample_outliers": [],
                    "method": "tukey_iqr_1.5",
                }
            )
            continue

        lower_fence = q1 - IQR_MULTIPLIER * iqr
        upper_fence = q3 + IQR_MULTIPLIER * iqr

        below_mask = clean < lower_fence
        above_mask = clean > upper_fence
        outlier_mask = below_mask | above_mask

        outlier_values = clean[outlier_mask]
        outlier_count = int(len(outlier_values))
        outlier_pct = round((outlier_count / non_null_count) * 100, 2)

        if outlier_count > 0:
            columns_with_outliers += 1
            total_outliers_detected += outlier_count

        # Order sample outliers by distance from nearest fence
        distances = outlier_values.apply(
            lambda v: abs(float(v) - upper_fence) if float(v) > upper_fence else abs(lower_fence - float(v))
        )
        ordered_outliers = [
            round_or_none(val)
            for val in outlier_values.loc[distances.sort_values(ascending=False).index]
            .head(MAX_SAMPLE_OUTLIERS)
            .tolist()
        ]

        columns_report.append(
            {
                "column": col_name,
                "status": "completed",
                "non_null_count": non_null_count,
                "q1": round_or_none(q1),
                "q3": round_or_none(q3),
                "iqr": round_or_none(iqr),
                "lower_fence": round_or_none(lower_fence),
                "upper_fence": round_or_none(upper_fence),
                "outlier_count": outlier_count,
                "outlier_percentage": outlier_pct,
                "below_lower_count": int(below_mask.sum()),
                "above_upper_count": int(above_mask.sum()),
                "sample_outliers": ordered_outliers,
                "method": "tukey_iqr_1.5",
            }
        )

    return {
        "method": "tukey_iqr_1.5",
        "iqr_multiplier": IQR_MULTIPLIER,
        "columns_analyzed": len(columns_report),
        "columns_with_outliers": columns_with_outliers,
        "total_outliers_detected": total_outliers_detected,
        "columns": columns_report,
        "warnings": warnings,
    }
