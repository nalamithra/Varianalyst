"""Autonomous Pearson and Spearman correlation analysis."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd
from scipy import stats

from app.data_engine.serialization import round_or_none

STRONG_CORRELATION_THRESHOLD = 0.7
MODERATE_CORRELATION_THRESHOLD = 0.4


def analyze_correlations(
    df: pd.DataFrame,
    numerical_analysis: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Calculate pairwise Pearson and Spearman correlations safely across numerical columns."""
    eligible_cols: list[str] = []
    excluded_columns: list[dict[str, str]] = []
    warnings: list[str] = []

    skew_by_col: dict[str, float | None] = {}
    if numerical_analysis:
        for col_info in numerical_analysis.get("columns", []):
            skew_by_col[col_info["column"]] = col_info.get("skewness")

    numeric_series_map: dict[str, pd.Series] = {}

    for col in df.columns:
        col_name = str(col)
        series = df[col]
        if not pd.api.types.is_numeric_dtype(series.dtype) or pd.api.types.is_bool_dtype(
            series.dtype
        ):
            continue

        numeric = pd.to_numeric(series, errors="coerce")
        finite_mask = np.isfinite(numeric.to_numpy(dtype="float64", na_value=np.nan))
        clean = numeric.where(finite_mask)
        non_null = clean.dropna()

        if len(non_null) < 3:
            excluded_columns.append(
                {
                    "column": col_name,
                    "reason": f"Fewer than 3 valid numerical values ({len(non_null)} available).",
                }
            )
            continue

        if non_null.nunique() <= 1:
            excluded_columns.append(
                {
                    "column": col_name,
                    "reason": "Column is constant (zero variance); correlation is undefined.",
                }
            )
            continue

        eligible_cols.append(col_name)
        numeric_series_map[col_name] = clean

    if len(eligible_cols) < 2:
        warnings.append(
            "Fewer than 2 non-constant numerical columns with at least 3 valid rows; "
            "correlation analysis cannot compute pairwise relationships."
        )
        return {
            "status": "insufficient_numerical_columns",
            "eligible_columns": eligible_cols,
            "excluded_columns": excluded_columns,
            "pearson_matrix": {},
            "spearman_matrix": {},
            "pairs": [],
            "strong_positive_relationships": [],
            "strong_negative_relationships": [],
            "warnings": warnings,
            "methods": ["scipy_pearsonr", "scipy_spearmanr"],
        }

    pearson_matrix: dict[str, dict[str, float | None]] = {
        col: {other: (1.0 if col == other else None) for other in eligible_cols}
        for col in eligible_cols
    }
    spearman_matrix: dict[str, dict[str, float | None]] = {
        col: {other: (1.0 if col == other else None) for other in eligible_cols}
        for col in eligible_cols
    }

    pairs: list[dict[str, Any]] = []
    strong_positive: list[dict[str, Any]] = []
    strong_negative: list[dict[str, Any]] = []

    for i in range(len(eligible_cols)):
        for j in range(i + 1, len(eligible_cols)):
            col_a = eligible_cols[i]
            col_b = eligible_cols[j]

            paired = pd.concat([numeric_series_map[col_a], numeric_series_map[col_b]], axis=1).dropna()
            pair_count = int(len(paired))

            if pair_count < 3:
                warnings.append(
                    f"Pair ({col_a}, {col_b}) has only {pair_count} overlapping non-null rows; "
                    "minimum 3 required for correlation."
                )
                continue

            arr_a = paired.iloc[:, 0].to_numpy(dtype="float64")
            arr_b = paired.iloc[:, 1].to_numpy(dtype="float64")

            if np.unique(arr_a).size <= 1 or np.unique(arr_b).size <= 1:
                warnings.append(
                    f"Pair ({col_a}, {col_b}) is constant across overlapping non-null rows; "
                    "correlation is undefined."
                )
                continue

            p_res = stats.pearsonr(arr_a, arr_b)
            s_res = stats.spearmanr(arr_a, arr_b)

            pearson_r = round_or_none(float(p_res.statistic))
            pearson_p = round_or_none(float(p_res.pvalue), decimals=6)
            spearman_rho = round_or_none(float(s_res.statistic))
            spearman_p = round_or_none(float(s_res.pvalue), decimals=6)

            pearson_matrix[col_a][col_b] = pearson_r
            pearson_matrix[col_b][col_a] = pearson_r
            spearman_matrix[col_a][col_b] = spearman_rho
            spearman_matrix[col_b][col_a] = spearman_rho

            skew_a = skew_by_col.get(col_a)
            skew_b = skew_by_col.get(col_b)
            prefer_spearman = any(
                s is not None and abs(s) >= 1.0 for s in (skew_a, skew_b)
            )
            recommended_method = "spearman" if prefer_spearman else "pearson"
            primary_coef = spearman_rho if prefer_spearman else pearson_r

            strength, direction = _classify_correlation(primary_coef)

            pair_record = {
                "column_a": col_a,
                "column_b": col_b,
                "overlapping_rows": pair_count,
                "pearson_r": pearson_r,
                "pearson_p_value": pearson_p,
                "spearman_rho": spearman_rho,
                "spearman_p_value": spearman_p,
                "recommended_method": recommended_method,
                "strength": strength,
                "direction": direction,
            }
            pairs.append(pair_record)

            # Flag strong relationships if either Pearson or Spearman reaches threshold
            max_pos = max(
                val for val in (pearson_r, spearman_rho) if val is not None and not math.isnan(val)
            )
            min_neg = min(
                val for val in (pearson_r, spearman_rho) if val is not None and not math.isnan(val)
            )

            if max_pos >= STRONG_CORRELATION_THRESHOLD:
                strong_positive.append(pair_record)
            elif min_neg <= -STRONG_CORRELATION_THRESHOLD:
                strong_negative.append(pair_record)

    pairs.sort(
        key=lambda item: max(abs(item["pearson_r"] or 0.0), abs(item["spearman_rho"] or 0.0)),
        reverse=True,
    )

    return {
        "status": "completed",
        "eligible_columns": eligible_cols,
        "excluded_columns": excluded_columns,
        "pearson_matrix": pearson_matrix,
        "spearman_matrix": spearman_matrix,
        "pairs": pairs,
        "strong_positive_relationships": strong_positive,
        "strong_negative_relationships": strong_negative,
        "warnings": warnings,
        "methods": ["scipy_pearsonr", "scipy_spearmanr"],
    }


def _classify_correlation(coef: float | None) -> tuple[str, str]:
    if coef is None:
        return "undefined", "none"
    abs_val = abs(coef)
    if abs_val >= STRONG_CORRELATION_THRESHOLD:
        strength = "strong"
    elif abs_val >= MODERATE_CORRELATION_THRESHOLD:
        strength = "moderate"
    else:
        strength = "weak"

    if coef > 0.05:
        direction = "positive"
    elif coef < -0.05:
        direction = "negative"
    else:
        direction = "negligible"

    return strength, direction
