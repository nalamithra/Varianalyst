"""Independent numerical and statistical verification for Phase 2 and Phase 3 outputs."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
from scipy import stats


def compare_numeric_with_tolerance(
    expected: float | int | None,
    recomputed: float | int | None,
    *,
    abs_tol: float = 1e-3,
    rel_tol: float = 1e-3,
) -> tuple[str, float | None, float]:
    """Compare an expected stored value against an independently recomputed value."""
    if expected is None and recomputed is None:
        return "PASS", 0.0, abs_tol
    if expected is None or recomputed is None:
        return "FAIL", None, abs_tol

    exp_f = float(expected)
    rec_f = float(recomputed)
    diff = abs(exp_f - rec_f)
    tol = max(abs_tol, rel_tol * max(abs(exp_f), abs(rec_f)))
    status = "PASS" if diff <= tol else "FAIL"
    return status, round(diff, 6), round(tol, 6)


def verify_dataset_and_analysis_statistics(
    raw_df: pd.DataFrame,
    *,
    profile: dict[str, Any],
    analysis_report: dict[str, Any] | None,
) -> list[dict[str, Any]]:
    """Independently recompute Phase 2 profile and Phase 3 statistical calculations."""
    checks: list[dict[str, Any]] = []

    # 1. Phase 2 Structural & Quality checks
    actual_rows = int(raw_df.shape[0])
    actual_cols = int(raw_df.shape[1])
    actual_missing = int(raw_df.isna().sum().sum())
    actual_duplicates = int(raw_df.duplicated().sum())

    structural_pairs = [
        ("row_count", profile.get("row_count"), actual_rows),
        ("column_count", profile.get("column_count"), actual_cols),
        ("total_missing_values", profile.get("total_missing_values"), actual_missing),
        ("duplicate_row_count", profile.get("duplicate_row_count"), actual_duplicates),
    ]
    for metric_name, expected_val, recomputed_val in structural_pairs:
        status, diff, tol = compare_numeric_with_tolerance(
            expected_val, recomputed_val, abs_tol=0.0, rel_tol=0.0
        )
        checks.append(
            {
                "check_id": f"p2_{metric_name}",
                "phase": "phase_2_profile",
                "category": "structural_counts",
                "target": "dataset",
                "metric": metric_name,
                "expected_value": expected_val,
                "recomputed_value": recomputed_val,
                "difference": diff,
                "tolerance": tol,
                "status": status,
                "details": f"Independently counted {metric_name} directly from stored raw dataset.",
            }
        )

    # Per-column missing counts
    for col_info in profile.get("columns", []):
        col_name = col_info.get("name")
        if col_name not in raw_df.columns:
            checks.append(
                {
                    "check_id": f"p2_missing_{col_name}",
                    "phase": "phase_2_profile",
                    "category": "missing_values",
                    "target": str(col_name),
                    "metric": "missing_count",
                    "expected_value": col_info.get("missing_count"),
                    "recomputed_value": None,
                    "difference": None,
                    "tolerance": 0.0,
                    "status": "FAIL",
                    "details": f"Profiled column '{col_name}' does not exist in raw dataset.",
                }
            )
            continue
        actual_col_missing = int(raw_df[col_name].isna().sum())
        status, diff, tol = compare_numeric_with_tolerance(
            col_info.get("missing_count"), actual_col_missing, abs_tol=0.0, rel_tol=0.0
        )
        checks.append(
            {
                "check_id": f"p2_missing_{col_name}",
                "phase": "phase_2_profile",
                "category": "missing_values",
                "target": str(col_name),
                "metric": "missing_count",
                "expected_value": col_info.get("missing_count"),
                "recomputed_value": actual_col_missing,
                "difference": diff,
                "tolerance": tol,
                "status": status,
                "details": f"Independent null count verification for column '{col_name}'.",
            }
        )

    # 2. Phase 3 Independent Numerical & Correlation Verification
    if analysis_report is None:
        checks.append(
            {
                "check_id": "p3_analysis_presence",
                "phase": "phase_3_analysis",
                "category": "statistical_presence",
                "target": "analysis_report",
                "metric": "report_exists",
                "expected_value": True,
                "recomputed_value": False,
                "difference": None,
                "tolerance": None,
                "status": "WARNING",
                "details": "Phase 3 analysis report has not been generated yet; statistical verification incomplete.",
            }
        )
        return checks

    num_section = analysis_report.get("numerical_analysis", {})
    for col_stats in num_section.get("columns", []):
        col_name = col_stats.get("column")
        if col_name not in raw_df.columns:
            checks.append(
                {
                    "check_id": f"p3_num_missing_col_{col_name}",
                    "phase": "phase_3_analysis",
                    "category": "numerical_statistics",
                    "target": str(col_name),
                    "metric": "column_exists",
                    "expected_value": True,
                    "recomputed_value": False,
                    "difference": None,
                    "tolerance": None,
                    "status": "FAIL",
                    "details": f"Analyzed numerical column '{col_name}' is missing from raw dataset.",
                }
            )
            continue

        arr_raw = pd.to_numeric(raw_df[col_name], errors="coerce").to_numpy(dtype="float64")
        arr = arr_raw[np.isfinite(arr_raw)]

        if len(arr) == 0:
            continue

        recomputed_mean = float(np.mean(arr))
        recomputed_median = float(np.median(arr))
        recomputed_min = float(np.min(arr))
        recomputed_max = float(np.max(arr))
        recomputed_q25 = float(np.quantile(arr, 0.25))
        recomputed_q75 = float(np.quantile(arr, 0.75))
        recomputed_iqr = recomputed_q75 - recomputed_q25
        recomputed_std = float(np.std(arr, ddof=1)) if len(arr) >= 2 else None
        recomputed_var = float(np.var(arr, ddof=1)) if len(arr) >= 2 else None

        stored_quartiles = col_stats.get("quartiles", {})
        stat_comparisons = [
            ("mean", col_stats.get("mean"), recomputed_mean),
            ("median", col_stats.get("median"), recomputed_median),
            ("min", col_stats.get("min"), recomputed_min),
            ("max", col_stats.get("max"), recomputed_max),
            ("q25", stored_quartiles.get("q25"), recomputed_q25),
            ("q75", stored_quartiles.get("q75"), recomputed_q75),
            ("iqr", col_stats.get("iqr"), recomputed_iqr),
            ("std", col_stats.get("std"), recomputed_std),
            ("variance", col_stats.get("variance"), recomputed_var),
        ]

        for stat_name, expected_val, rec_val in stat_comparisons:
            status, diff, tol = compare_numeric_with_tolerance(expected_val, rec_val)
            checks.append(
                {
                    "check_id": f"p3_num_{col_name}_{stat_name}",
                    "phase": "phase_3_analysis",
                    "category": "numerical_statistics",
                    "target": str(col_name),
                    "metric": stat_name,
                    "expected_value": expected_val,
                    "recomputed_value": round(rec_val, 4) if rec_val is not None else None,
                    "difference": diff,
                    "tolerance": tol,
                    "status": status,
                    "details": f"Independent NumPy recomputation of '{stat_name}' for '{col_name}'.",
                }
            )

    # Verify correlation pairs independently
    corr_section = analysis_report.get("correlation_analysis", {})
    for pair in corr_section.get("pairs", []):
        col_a = pair.get("column_a")
        col_b = pair.get("column_b")
        if col_a not in raw_df.columns or col_b not in raw_df.columns:
            checks.append(
                {
                    "check_id": f"p3_corr_{col_a}_{col_b}",
                    "phase": "phase_3_analysis",
                    "category": "correlation",
                    "target": f"{col_a} x {col_b}",
                    "metric": "columns_exist",
                    "expected_value": True,
                    "recomputed_value": False,
                    "difference": None,
                    "tolerance": None,
                    "status": "FAIL",
                    "details": f"Correlated columns ({col_a}, {col_b}) not found in raw dataset.",
                }
            )
            continue

        s_a = pd.to_numeric(raw_df[col_a], errors="coerce").to_numpy(dtype="float64")
        s_b = pd.to_numeric(raw_df[col_b], errors="coerce").to_numpy(dtype="float64")
        valid_mask = np.isfinite(s_a) & np.isfinite(s_b)
        a_clean = s_a[valid_mask]
        b_clean = s_b[valid_mask]

        if len(a_clean) < 3 or np.unique(a_clean).size <= 1 or np.unique(b_clean).size <= 1:
            checks.append(
                {
                    "check_id": f"p3_corr_{col_a}_{col_b}",
                    "phase": "phase_3_analysis",
                    "category": "correlation",
                    "target": f"{col_a} x {col_b}",
                    "metric": "pearson_r",
                    "expected_value": pair.get("pearson_r"),
                    "recomputed_value": None,
                    "difference": None,
                    "tolerance": 1e-3,
                    "status": "WARNING",
                    "details": f"Insufficient variance or overlap to independently verify ({col_a}, {col_b}).",
                }
            )
            continue

        rec_pearson = float(stats.pearsonr(a_clean, b_clean).statistic)
        rec_spearman = float(stats.spearmanr(a_clean, b_clean).statistic)

        for metric_name, stored_val, rec_val in [
            ("pearson_r", pair.get("pearson_r"), rec_pearson),
            ("spearman_rho", pair.get("spearman_rho"), rec_spearman),
        ]:
            status, diff, tol = compare_numeric_with_tolerance(stored_val, rec_val)
            checks.append(
                {
                    "check_id": f"p3_corr_{col_a}_{col_b}_{metric_name}",
                    "phase": "phase_3_analysis",
                    "category": "correlation",
                    "target": f"{col_a} x {col_b}",
                    "metric": metric_name,
                    "expected_value": stored_val,
                    "recomputed_value": round(rec_val, 4),
                    "difference": diff,
                    "tolerance": tol,
                    "status": status,
                    "details": f"Independent SciPy {metric_name} verification on n={len(a_clean)} valid pairs.",
                }
            )

    return checks
