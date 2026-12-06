"""Autonomous numerical column statistical analysis."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
from scipy import stats

from app.data_engine.serialization import round_or_none, to_json_scalar


def analyze_numerical_columns(df: pd.DataFrame) -> dict[str, Any]:
    """Compute descriptive statistics and distribution summaries for numerical columns."""
    numeric_columns: list[dict[str, Any]] = []
    warnings: list[str] = []

    for col in df.columns:
        col_name = str(col)
        series = df[col]
        if not pd.api.types.is_numeric_dtype(series.dtype) or pd.api.types.is_bool_dtype(
            series.dtype
        ):
            continue

        total_rows = int(len(series))
        numeric_series = pd.to_numeric(series, errors="coerce")
        # Treat +/-inf as missing for statistical calculations
        finite_mask = np.isfinite(numeric_series.to_numpy(dtype="float64", na_value=np.nan))
        clean = numeric_series[finite_mask]

        non_null_count = int(len(clean))
        missing_count = int(total_rows - non_null_count)
        missing_pct = round((missing_count / total_rows) * 100, 2) if total_rows > 0 else 0.0
        unique_count = int(clean.nunique())
        is_constant = unique_count <= 1

        if non_null_count == 0:
            warnings.append(
                f"Numerical column '{col_name}' has no valid non-null finite values."
            )
            numeric_columns.append(
                {
                    "column": col_name,
                    "dtype": str(series.dtype),
                    "count": 0,
                    "missing_count": missing_count,
                    "missing_percentage": missing_pct,
                    "unique_count": 0,
                    "is_constant": True,
                    "mean": None,
                    "median": None,
                    "mode": None,
                    "modes": [],
                    "mode_frequency": 0,
                    "std": None,
                    "variance": None,
                    "min": None,
                    "max": None,
                    "range": None,
                    "quartiles": {"q25": None, "q50": None, "q75": None},
                    "iqr": None,
                    "skewness": None,
                    "distribution_summary": {
                        "shape": "no_data",
                        "zeros_count": 0,
                        "negative_count": 0,
                        "positive_count": 0,
                        "histogram": [],
                    },
                    "method": "pandas_numpy_scipy_descriptive_stats",
                }
            )
            continue

        mean_val = round_or_none(clean.mean())
        median_val = round_or_none(clean.median())
        min_val = round_or_none(clean.min())
        max_val = round_or_none(clean.max())
        range_val = (
            round_or_none(float(clean.max()) - float(clean.min()))
            if min_val is not None and max_val is not None
            else None
        )

        q25_raw = float(clean.quantile(0.25))
        q50_raw = float(clean.quantile(0.50))
        q75_raw = float(clean.quantile(0.75))
        iqr_val = round_or_none(q75_raw - q25_raw)

        # Mode calculation
        value_counts = clean.value_counts()
        max_freq = int(value_counts.iloc[0]) if not value_counts.empty else 0
        top_modes = [
            to_json_scalar(val) for val, cnt in value_counts.items() if int(cnt) == max_freq
        ][:5]
        primary_mode = top_modes[0] if top_modes else None

        # Standard deviation and variance (sample ddof=1 requires n >= 2)
        if non_null_count >= 2:
            std_val = round_or_none(clean.std(ddof=1))
            var_val = round_or_none(clean.var(ddof=1))
        else:
            std_val = None
            var_val = None
            warnings.append(
                f"Numerical column '{col_name}' has only {non_null_count} valid value; "
                "sample standard deviation and variance are undefined."
            )

        # Skewness requires n >= 3 and non-zero spread
        skew_val: float | None = None
        if non_null_count >= 3 and not is_constant and (std_val is not None and std_val > 0):
            raw_skew = float(stats.skew(clean.to_numpy(dtype="float64"), bias=False))
            skew_val = round_or_none(raw_skew)

        shape = _classify_distribution_shape(
            non_null_count=non_null_count,
            is_constant=is_constant,
            skewness=skew_val,
        )

        histogram = _build_histogram(clean, unique_count=unique_count)

        numeric_columns.append(
            {
                "column": col_name,
                "dtype": str(series.dtype),
                "count": non_null_count,
                "missing_count": missing_count,
                "missing_percentage": missing_pct,
                "unique_count": unique_count,
                "is_constant": is_constant,
                "mean": mean_val,
                "median": median_val,
                "mode": primary_mode,
                "modes": top_modes,
                "mode_frequency": max_freq,
                "std": std_val,
                "variance": var_val,
                "min": min_val,
                "max": max_val,
                "range": range_val,
                "quartiles": {
                    "q25": round_or_none(q25_raw),
                    "q50": round_or_none(q50_raw),
                    "q75": round_or_none(q75_raw),
                },
                "iqr": iqr_val,
                "skewness": skew_val,
                "distribution_summary": {
                    "shape": shape,
                    "zeros_count": int((clean == 0).sum()),
                    "negative_count": int((clean < 0).sum()),
                    "positive_count": int((clean > 0).sum()),
                    "histogram": histogram,
                },
                "method": "pandas_numpy_scipy_descriptive_stats",
            }
        )

    return {
        "numerical_columns_count": len(numeric_columns),
        "columns": numeric_columns,
        "warnings": warnings,
        "method": "pandas_numpy_scipy_descriptive_stats",
    }


def _classify_distribution_shape(
    *,
    non_null_count: int,
    is_constant: bool,
    skewness: float | None,
) -> str:
    if is_constant:
        return "constant"
    if non_null_count < 3 or skewness is None:
        return "insufficient_data_for_skewness"
    abs_skew = abs(skewness)
    if abs_skew < 0.5:
        return "approximately_symmetric"
    if abs_skew < 1.0:
        return "moderately_right_skewed" if skewness > 0 else "moderately_left_skewed"
    return "highly_right_skewed" if skewness > 0 else "highly_left_skewed"


def _build_histogram(clean: pd.Series, *, unique_count: int) -> list[dict[str, Any]]:
    if len(clean) < 2 or unique_count <= 1:
        return []
    arr = clean.to_numpy(dtype="float64")
    if float(arr.max()) == float(arr.min()):
        return []

    bin_count = min(10, max(2, min(unique_count, len(clean))))
    counts, edges = np.histogram(arr, bins=bin_count)
    bins: list[dict[str, Any]] = []
    for idx, cnt in enumerate(counts):
        bins.append(
            {
                "bin_start": round_or_none(edges[idx]),
                "bin_end": round_or_none(edges[idx + 1]),
                "count": int(cnt),
            }
        )
    return bins
