"""Dataset inspection and statistical profiling engine."""

from __future__ import annotations

from typing import Any

import pandas as pd

from app.data_engine.serialization import round_or_none, to_json_scalar


def infer_column_kind(series: pd.Series) -> str:
    """Classify a Pandas Series into a semantic column kind."""
    if pd.api.types.is_bool_dtype(series.dtype):
        return "boolean"
    if pd.api.types.is_numeric_dtype(series.dtype):
        return "numeric"
    if pd.api.types.is_datetime64_any_dtype(series.dtype):
        return "datetime"

    non_null = series.dropna()
    if non_null.empty:
        return "categorical"

    if isinstance(series.dtype, pd.CategoricalDtype):
        return "categorical"

    total = len(non_null)
    unique_count = int(non_null.nunique())
    if pd.api.types.is_string_dtype(series.dtype) or pd.api.types.is_object_dtype(series.dtype):
        sample_str = non_null.astype(str)
        avg_len = float(sample_str.str.len().mean()) if total > 0 else 0.0
        # High-cardinality long strings are treated as free text rather than low-cardinality categories.
        if unique_count > 50 and unique_count / max(total, 1) > 0.7 and avg_len > 25:
            return "text"
    return "categorical"


def profile_dataframe(
    df: pd.DataFrame,
    *,
    dataset_id: str,
    dataset_name: str,
    file_type: str,
    file_size_bytes: int,
    uploaded_at: str,
) -> dict[str, Any]:
    """Compute complete dataset-level and column-level inspection statistics."""
    row_count = int(df.shape[0])
    column_count = int(df.shape[1])
    total_cells = row_count * column_count

    duplicate_row_count = int(df.duplicated().sum())
    duplicate_row_percentage = (
        round((duplicate_row_count / row_count) * 100, 2) if row_count > 0 else 0.0
    )

    total_missing_values = int(df.isna().sum().sum())
    total_missing_percentage = (
        round((total_missing_values / total_cells) * 100, 2) if total_cells > 0 else 0.0
    )

    memory_usage_bytes = int(df.memory_usage(deep=True).sum())

    columns: list[dict[str, Any]] = []
    for col_name in df.columns:
        series = df[col_name]
        columns.append(_profile_column(series, str(col_name), row_count))

    return {
        "dataset_id": dataset_id,
        "dataset_name": dataset_name,
        "file_type": file_type,
        "file_size_bytes": int(file_size_bytes),
        "uploaded_at": uploaded_at,
        "row_count": row_count,
        "column_count": column_count,
        "column_names": [str(col) for col in df.columns],
        "total_cells": total_cells,
        "total_missing_values": total_missing_values,
        "total_missing_percentage": total_missing_percentage,
        "duplicate_row_count": duplicate_row_count,
        "duplicate_row_percentage": duplicate_row_percentage,
        "memory_usage_bytes": memory_usage_bytes,
        "columns": columns,
    }


def _profile_column(series: pd.Series, col_name: str, row_count: int) -> dict[str, Any]:
    missing_count = int(series.isna().sum())
    non_null_count = int(row_count - missing_count)
    missing_percentage = round((missing_count / row_count) * 100, 2) if row_count > 0 else 0.0
    unique_count = int(series.nunique(dropna=True))
    col_memory = int(series.memory_usage(deep=True))
    inferred_kind = infer_column_kind(series)

    numeric_stats: dict[str, Any] | None = None
    categorical_stats: dict[str, Any] | None = None
    datetime_stats: dict[str, Any] | None = None

    if inferred_kind == "numeric" and non_null_count > 0:
        numeric_series = pd.to_numeric(series, errors="coerce").dropna()
        if not numeric_series.empty:
            numeric_stats = {
                "min": round_or_none(numeric_series.min()),
                "max": round_or_none(numeric_series.max()),
                "mean": round_or_none(numeric_series.mean()),
                "median": round_or_none(numeric_series.median()),
                "std": round_or_none(numeric_series.std()) if len(numeric_series) > 1 else 0.0,
                "q25": round_or_none(numeric_series.quantile(0.25)),
                "q75": round_or_none(numeric_series.quantile(0.75)),
                "zeros_count": int((numeric_series == 0).sum()),
                "negative_count": int((numeric_series < 0).sum()),
            }
    elif inferred_kind == "datetime" and non_null_count > 0:
        dt_series = series.dropna()
        datetime_stats = {
            "min": to_json_scalar(dt_series.min()),
            "max": to_json_scalar(dt_series.max()),
        }
        categorical_stats = _build_categorical_stats(series, non_null_count)
    else:
        categorical_stats = _build_categorical_stats(series, non_null_count)

    return {
        "name": col_name,
        "dtype": str(series.dtype),
        "inferred_kind": inferred_kind,
        "non_null_count": non_null_count,
        "missing_count": missing_count,
        "missing_percentage": missing_percentage,
        "unique_count": unique_count,
        "memory_usage_bytes": col_memory,
        "numeric_stats": numeric_stats,
        "categorical_stats": categorical_stats,
        "datetime_stats": datetime_stats,
    }


def _build_categorical_stats(series: pd.Series, non_null_count: int) -> dict[str, Any]:
    non_null = series.dropna()
    if non_null.empty:
        return {
            "most_frequent": None,
            "most_frequent_count": 0,
            "avg_length": None,
            "top_values": [],
        }

    value_counts = non_null.value_counts(dropna=True).head(5)
    top_values = [
        {
            "value": to_json_scalar(val),
            "count": int(cnt),
            "percentage": round((int(cnt) / non_null_count) * 100, 2) if non_null_count > 0 else 0.0,
        }
        for val, cnt in value_counts.items()
    ]

    str_lengths = non_null.astype(str).str.len()
    avg_length = round(float(str_lengths.mean()), 2) if not str_lengths.empty else None

    most_frequent = top_values[0]["value"] if top_values else None
    most_frequent_count = top_values[0]["count"] if top_values else 0

    return {
        "most_frequent": most_frequent,
        "most_frequent_count": most_frequent_count,
        "avg_length": avg_length,
        "top_values": top_values,
    }
