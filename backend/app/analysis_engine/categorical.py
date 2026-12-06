"""Autonomous categorical column frequency and proportion analysis."""

from __future__ import annotations

from typing import Any

import pandas as pd

from app.data_engine.serialization import to_json_scalar

MAX_FREQUENCY_DISTRIBUTION_ITEMS = 25


def analyze_categorical_columns(
    df: pd.DataFrame,
    *,
    detected_date_columns: set[str] | None = None,
) -> dict[str, Any]:
    """Compute category counts, frequency distributions, proportions, and extremes."""
    categorical_columns: list[dict[str, Any]] = []
    warnings: list[str] = []
    date_cols = detected_date_columns or set()

    for col in df.columns:
        col_name = str(col)
        series = df[col]

        # Skip pure numerical columns (non-boolean) and native datetime64 columns
        is_numeric_non_bool = pd.api.types.is_numeric_dtype(
            series.dtype
        ) and not pd.api.types.is_bool_dtype(series.dtype)
        if is_numeric_non_bool or pd.api.types.is_datetime64_any_dtype(series.dtype):
            continue

        # If string column was verified as a date column, keep focus in date_analysis
        if col_name in date_cols:
            continue

        total_rows = int(len(series))
        non_null = series.dropna()
        non_null_count = int(len(non_null))
        missing_count = int(total_rows - non_null_count)
        missing_pct = round((missing_count / total_rows) * 100, 2) if total_rows > 0 else 0.0

        if non_null_count == 0:
            warnings.append(
                f"Categorical column '{col_name}' contains only missing values."
            )
            categorical_columns.append(
                {
                    "column": col_name,
                    "dtype": str(series.dtype),
                    "count": 0,
                    "missing_count": missing_count,
                    "missing_percentage": missing_pct,
                    "unique_count": 0,
                    "is_constant": True,
                    "is_high_cardinality": False,
                    "most_frequent": None,
                    "least_frequent": None,
                    "frequency_distribution": [],
                    "truncated_categories_count": 0,
                    "method": "pandas_value_counts_proportions",
                }
            )
            continue

        value_counts = non_null.value_counts(dropna=True)
        unique_count = int(len(value_counts))
        is_constant = unique_count <= 1
        is_high_cardinality = unique_count > 20 and (unique_count / non_null_count) > 0.5

        distribution_items: list[dict[str, Any]] = []
        for val, cnt in value_counts.head(MAX_FREQUENCY_DISTRIBUTION_ITEMS).items():
            count_int = int(cnt)
            proportion = round(count_int / non_null_count, 6)
            percentage = round((count_int / non_null_count) * 100, 2)
            distribution_items.append(
                {
                    "value": to_json_scalar(val),
                    "count": count_int,
                    "proportion": proportion,
                    "percentage": percentage,
                }
            )

        most_val, most_cnt = value_counts.index[0], int(value_counts.iloc[0])
        least_val, least_cnt = value_counts.index[-1], int(value_counts.iloc[-1])

        most_frequent = {
            "value": to_json_scalar(most_val),
            "count": most_cnt,
            "proportion": round(most_cnt / non_null_count, 6),
            "percentage": round((most_cnt / non_null_count) * 100, 2),
        }
        least_frequent = {
            "value": to_json_scalar(least_val),
            "count": least_cnt,
            "proportion": round(least_cnt / non_null_count, 6),
            "percentage": round((least_cnt / non_null_count) * 100, 2),
        }

        categorical_columns.append(
            {
                "column": col_name,
                "dtype": str(series.dtype),
                "count": non_null_count,
                "missing_count": missing_count,
                "missing_percentage": missing_pct,
                "unique_count": unique_count,
                "is_constant": is_constant,
                "is_high_cardinality": is_high_cardinality,
                "most_frequent": most_frequent,
                "least_frequent": least_frequent,
                "frequency_distribution": distribution_items,
                "truncated_categories_count": max(
                    0, unique_count - MAX_FREQUENCY_DISTRIBUTION_ITEMS
                ),
                "method": "pandas_value_counts_proportions",
            }
        )

    return {
        "categorical_columns_count": len(categorical_columns),
        "columns": categorical_columns,
        "warnings": warnings,
        "method": "pandas_value_counts_proportions",
    }
