"""Independent verification for Phase 4 data cleaning and dataset provenance."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from app.cleaning_engine.storage import (
    get_prepared_dataset_path,
    load_prepared_dataframe,
    resolve_cleaning_report,
)
from app.config import Settings
from app.data_engine.validation import DatasetValidationError
from app.verification.hashing import compute_file_sha256
from app.verification.statistical_verifier import compare_numeric_with_tolerance


def verify_cleaning_provenance(
    settings: Settings,
    *,
    dataset_id: str,
    raw_df: pd.DataFrame | None,
    current_raw_sha256: str | None,
) -> tuple[list[dict[str, Any]], dict[str, Any] | None]:
    """Verify Phase 4 cleaning provenance, dimensions, types, and scaling consistency."""
    checks: list[dict[str, Any]] = []

    try:
        cleaning_report = resolve_cleaning_report(settings, dataset_id)
    except DatasetValidationError as exc:
        if exc.status_code == 404:
            checks.append(
                {
                    "check_id": "p4_cleaning_presence",
                    "phase": "phase_4_cleaning",
                    "category": "cleaning_presence",
                    "target": dataset_id,
                    "metric": "cleaning_report_exists",
                    "expected_value": True,
                    "recomputed_value": False,
                    "difference": None,
                    "tolerance": None,
                    "status": "WARNING",
                    "details": "No Phase 4 cleaning run found for this dataset; cleaning verification skipped.",
                }
            )
            return checks, None
        checks.append(
            {
                "check_id": "p4_cleaning_read_error",
                "phase": "phase_4_cleaning",
                "category": "cleaning_presence",
                "target": dataset_id,
                "metric": "cleaning_report_readable",
                "expected_value": True,
                "recomputed_value": False,
                "difference": None,
                "tolerance": None,
                "status": "FAIL",
                "details": exc.message,
            }
        )
        return checks, None

    # 1. Verify original dataset remained unchanged relative to cleaning baseline
    integrity = cleaning_report.get("integrity", {})
    recorded_orig_sha = integrity.get("original_dataset_sha256")
    if recorded_orig_sha and current_raw_sha256:
        hash_match = recorded_orig_sha == current_raw_sha256
        checks.append(
            {
                "check_id": "p4_original_unchanged_sha256",
                "phase": "phase_4_cleaning",
                "category": "provenance_integrity",
                "target": dataset_id,
                "metric": "original_dataset_sha256",
                "expected_value": recorded_orig_sha,
                "recomputed_value": current_raw_sha256,
                "difference": None,
                "tolerance": None,
                "status": "PASS" if hash_match else "FAIL",
                "details": (
                    "Original uploaded dataset SHA-256 matches pre-cleaning baseline."
                    if hash_match
                    else "Original dataset hash differs from pre-cleaning baseline."
                ),
            }
        )
    else:
        checks.append(
            {
                "check_id": "p4_original_unchanged_sha256",
                "phase": "phase_4_cleaning",
                "category": "provenance_integrity",
                "target": dataset_id,
                "metric": "original_dataset_sha256",
                "expected_value": recorded_orig_sha,
                "recomputed_value": current_raw_sha256,
                "difference": None,
                "tolerance": None,
                "status": "WARNING",
                "details": "Pre-cleaning original SHA-256 baseline not recorded on this cleaning report.",
            }
        )

    if raw_df is not None:
        for metric_name, val_before, raw_val in [
            ("rows_before", cleaning_report.get("rows_before"), int(raw_df.shape[0])),
            ("columns_before", cleaning_report.get("columns_before"), int(raw_df.shape[1])),
            ("missing_values_before", cleaning_report.get("missing_values_before"), int(raw_df.isna().sum().sum())),
            ("duplicate_count_before", cleaning_report.get("duplicate_count_before"), int(raw_df.duplicated().sum())),
        ]:
            status, diff, tol = compare_numeric_with_tolerance(val_before, raw_val, abs_tol=0.0, rel_tol=0.0)
            checks.append(
                {
                    "check_id": f"p4_before_{metric_name}",
                    "phase": "phase_4_cleaning",
                    "category": "provenance_counts",
                    "target": dataset_id,
                    "metric": metric_name,
                    "expected_value": val_before,
                    "recomputed_value": raw_val,
                    "difference": diff,
                    "tolerance": tol,
                    "status": status,
                    "details": f"Verified cleaning '{metric_name}' matches original dataset.",
                }
            )

    # 2. Verify prepared dataset artifact exists, hash matches, and post-cleaning metrics match
    prepared_id = cleaning_report.get("prepared_dataset_id", "")
    try:
        prepared_path = get_prepared_dataset_path(settings, cleaning_report)
        current_prep_sha = compute_file_sha256(prepared_path)
    except DatasetValidationError as exc:
        checks.append(
            {
                "check_id": "p4_prepared_exists",
                "phase": "phase_4_cleaning",
                "category": "artifact_integrity",
                "target": prepared_id,
                "metric": "prepared_file_exists",
                "expected_value": True,
                "recomputed_value": False,
                "difference": None,
                "tolerance": None,
                "status": "FAIL",
                "details": exc.message,
            }
        )
        return checks, cleaning_report

    recorded_prep_sha = integrity.get("prepared_dataset_sha256")
    if recorded_prep_sha:
        prep_match = recorded_prep_sha == current_prep_sha
        checks.append(
            {
                "check_id": "p4_prepared_sha256",
                "phase": "phase_4_cleaning",
                "category": "artifact_integrity",
                "target": prepared_id,
                "metric": "prepared_dataset_sha256",
                "expected_value": recorded_prep_sha,
                "recomputed_value": current_prep_sha,
                "difference": None,
                "tolerance": None,
                "status": "PASS" if prep_match else "FAIL",
                "details": (
                    "Prepared dataset SHA-256 fingerprint verified."
                    if prep_match
                    else "Prepared dataset file fingerprint mismatch."
                ),
            }
        )
    else:
        checks.append(
            {
                "check_id": "p4_prepared_sha256",
                "phase": "phase_4_cleaning",
                "category": "artifact_integrity",
                "target": prepared_id,
                "metric": "prepared_dataset_sha256",
                "expected_value": None,
                "recomputed_value": current_prep_sha,
                "difference": None,
                "tolerance": None,
                "status": "WARNING",
                "details": "Prepared dataset SHA-256 was not recorded in legacy cleaning report.",
            }
        )

    try:
        prepared_df = load_prepared_dataframe(settings, cleaning_report)
    except DatasetValidationError as exc:
        checks.append(
            {
                "check_id": "p4_prepared_readable",
                "phase": "phase_4_cleaning",
                "category": "artifact_integrity",
                "target": prepared_id,
                "metric": "prepared_dataset_readable",
                "expected_value": True,
                "recomputed_value": False,
                "difference": None,
                "tolerance": None,
                "status": "FAIL",
                "details": f"Prepared dataset is corrupted or unreadable: {exc.message}",
            }
        )
        return checks, cleaning_report

    # Dimensions, missingness, and duplicates after cleaning
    for metric_name, expected_val, rec_val in [
        ("rows_after", cleaning_report.get("rows_after"), int(prepared_df.shape[0])),
        ("columns_after", cleaning_report.get("columns_after"), int(prepared_df.shape[1])),
        ("missing_values_after", cleaning_report.get("missing_values_after"), int(prepared_df.isna().sum().sum())),
        ("duplicate_count_after", cleaning_report.get("duplicate_count_after"), int(prepared_df.duplicated().sum())),
    ]:
        status, diff, tol = compare_numeric_with_tolerance(expected_val, rec_val, abs_tol=0.0, rel_tol=0.0)
        checks.append(
            {
                "check_id": f"p4_after_{metric_name}",
                "phase": "phase_4_cleaning",
                "category": "post_cleaning_counts",
                "target": prepared_id,
                "metric": metric_name,
                "expected_value": expected_val,
                "recomputed_value": rec_val,
                "difference": diff,
                "tolerance": tol,
                "status": status,
                "details": f"Verified prepared dataset '{metric_name}' against cleaning report.",
            }
        )

    # Duplicate removal consistency check
    if "remove_duplicates" in cleaning_report.get("operations_performed", []):
        actual_dups = int(prepared_df.duplicated().sum())
        checks.append(
            {
                "check_id": "p4_duplicates_removed_consistent",
                "phase": "phase_4_cleaning",
                "category": "duplicate_removal",
                "target": prepared_id,
                "metric": "duplicate_count_after_dedup",
                "expected_value": 0,
                "recomputed_value": actual_dups,
                "difference": actual_dups,
                "tolerance": 0.0,
                "status": "PASS" if actual_dups == 0 else "WARNING",
                "details": "Verified prepared dataset has 0 full-row duplicates after deduplication.",
            }
        )

    # Type conversion consistency check
    for conv in cleaning_report.get("data_type_changes", []):
        col = conv.get("column")
        target_type = conv.get("target_type")
        if target_type == "implicit_numeric_promotion" or col not in prepared_df.columns:
            continue
        series = prepared_df[col]
        valid = True
        if target_type in {"float", "numeric", "int"}:
            valid = bool(pd.api.types.is_numeric_dtype(series.dtype))
        elif target_type == "boolean":
            valid = bool(pd.api.types.is_bool_dtype(series.dtype))
        elif target_type == "datetime":
            parsed = pd.to_datetime(series.dropna(), errors="coerce", format="mixed")
            valid = bool(parsed.notna().all())

        checks.append(
            {
                "check_id": f"p4_type_conv_{col}",
                "phase": "phase_4_cleaning",
                "category": "type_conversion",
                "target": str(col),
                "metric": f"converted_to_{target_type}",
                "expected_value": target_type,
                "recomputed_value": str(series.dtype),
                "difference": None,
                "tolerance": None,
                "status": "PASS" if valid else "FAIL",
                "details": f"Verified column '{col}' values/dtype conform to '{target_type}'.",
            }
        )

    # Scaling consistency checks against prepared column values
    for scale_entry in cleaning_report.get("scaling_summary", []):
        col = scale_entry.get("column")
        method = scale_entry.get("method")
        params = scale_entry.get("fitted_parameters", {})
        if col not in prepared_df.columns:
            continue
        vals = pd.to_numeric(prepared_df[col], errors="coerce").dropna().to_numpy(dtype="float64")
        if len(vals) < 2:
            continue

        if method == "minmax":
            f_range = params.get("feature_range", [0.0, 1.0])
            in_range = bool(np.min(vals) >= float(f_range[0]) - 1e-3 and np.max(vals) <= float(f_range[1]) + 1e-3)
            checks.append(
                {
                    "check_id": f"p4_scale_{col}_minmax",
                    "phase": "phase_4_cleaning",
                    "category": "numerical_scaling",
                    "target": str(col),
                    "metric": "minmax_bounds",
                    "expected_value": f_range,
                    "recomputed_value": [round(float(np.min(vals)), 4), round(float(np.max(vals)), 4)],
                    "difference": None,
                    "tolerance": 1e-3,
                    "status": "PASS" if in_range else "FAIL",
                    "details": f"Verified MinMax-scaled '{col}' lies within configured feature_range.",
                }
            )
        elif method == "standard":
            rec_mean = float(np.mean(vals))
            status, diff, tol = compare_numeric_with_tolerance(0.0, rec_mean, abs_tol=1e-2)
            checks.append(
                {
                    "check_id": f"p4_scale_{col}_standard",
                    "phase": "phase_4_cleaning",
                    "category": "numerical_scaling",
                    "target": str(col),
                    "metric": "standardized_mean",
                    "expected_value": 0.0,
                    "recomputed_value": round(rec_mean, 4),
                    "difference": diff,
                    "tolerance": tol,
                    "status": status,
                    "details": f"Verified StandardScaler output mean for '{col}' is centered near 0.0.",
                }
            )
        elif method == "robust":
            rec_median = float(np.median(vals))
            status, diff, tol = compare_numeric_with_tolerance(0.0, rec_median, abs_tol=1e-2)
            checks.append(
                {
                    "check_id": f"p4_scale_{col}_robust",
                    "phase": "phase_4_cleaning",
                    "category": "numerical_scaling",
                    "target": str(col),
                    "metric": "robust_centered_median",
                    "expected_value": 0.0,
                    "recomputed_value": round(rec_median, 4),
                    "difference": diff,
                    "tolerance": tol,
                    "status": status,
                    "details": f"Verified RobustScaler output median for '{col}' is centered near 0.0.",
                }
            )

    return checks, cleaning_report
