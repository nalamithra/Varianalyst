"""Autonomous date and temporal range analysis."""

from __future__ import annotations

import re
from typing import Any

import pandas as pd

DATE_HINT_PATTERN = re.compile(
    r"[-/:]|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec",
    re.IGNORECASE,
)


def analyze_date_columns(df: pd.DataFrame) -> dict[str, Any]:
    """Detect native or string-encoded date columns and summarize temporal spans safely."""
    date_columns: list[dict[str, Any]] = []
    detected_names: list[str] = []
    warnings: list[str] = []

    for col in df.columns:
        col_name = str(col)
        series = df[col]
        total_rows = int(len(series))

        if pd.api.types.is_datetime64_any_dtype(series.dtype):
            parsed = pd.to_datetime(series, errors="coerce")
            detection_method = "native_datetime_dtype"
            raw_non_null_count = int(series.notna().sum())
        elif pd.api.types.is_string_dtype(series.dtype) or pd.api.types.is_object_dtype(
            series.dtype
        ):
            non_null_raw = series.dropna()
            if non_null_raw.empty:
                continue

            as_str = non_null_raw.astype(str).str.strip()
            non_empty = as_str[as_str != ""]
            if non_empty.empty:
                continue

            # Require date-like formatting hints to avoid coercing arbitrary strings/numbers
            hint_rate = float(non_empty.str.contains(DATE_HINT_PATTERN, regex=True).mean())
            if hint_rate < 0.75:
                continue

            parsed_subset = pd.to_datetime(non_empty, errors="coerce", format="mixed")
            valid_rate = float(parsed_subset.notna().mean())
            min_valid_needed = 1 if len(non_empty) == 1 else 2
            if valid_rate < 0.75 or int(parsed_subset.notna().sum()) < min_valid_needed:
                continue

            parsed = pd.to_datetime(series, errors="coerce", format="mixed")
            detection_method = "parsed_datetime_strings"
            raw_non_null_count = int(non_empty.shape[0])
        else:
            continue

        valid_dates = parsed.dropna()
        valid_count = int(len(valid_dates))
        missing_count = int(series.isna().sum())
        invalid_date_count = max(0, raw_non_null_count - valid_count)

        if valid_count == 0:
            warnings.append(
                f"Date column '{col_name}' contains no valid parseable dates."
            )
            continue

        if invalid_date_count > 0:
            warnings.append(
                f"Date column '{col_name}' had {invalid_date_count} invalid non-null date "
                "value(s) safely coerced to NaT."
            )

        min_dt = valid_dates.min()
        max_dt = valid_dates.max()
        range_days = round((max_dt - min_dt).total_seconds() / 86400.0, 2)

        min_iso = min_dt.isoformat()
        max_iso = max_dt.isoformat()
        if range_days == 0:
            range_summary = f"Single timestamp / zero-day span ({min_iso})"
        else:
            range_summary = f"{range_days} days ({min_iso} to {max_iso})"

        if valid_count < 2:
            monotonic_order = "single_observation"
        elif valid_dates.is_monotonic_increasing:
            monotonic_order = "ascending"
        elif valid_dates.is_monotonic_decreasing:
            monotonic_order = "descending"
        else:
            monotonic_order = "unordered"

        detected_names.append(col_name)
        date_columns.append(
            {
                "column": col_name,
                "source_dtype": str(series.dtype),
                "detection_method": detection_method,
                "total_rows": total_rows,
                "valid_date_count": valid_count,
                "missing_count": missing_count,
                "invalid_date_count": invalid_date_count,
                "min_date": min_iso,
                "max_date": max_iso,
                "range_days": range_days,
                "range_summary": range_summary,
                "monotonic_order": monotonic_order,
                "method": "pandas_datetime_range",
            }
        )

    return {
        "date_columns_count": len(date_columns),
        "detected_columns": detected_names,
        "columns": date_columns,
        "warnings": warnings,
        "method": "pandas_datetime_range",
    }
