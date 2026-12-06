"""Inspection-driven cleaning recommendations without mutating data."""

from __future__ import annotations

import re
from typing import Any

import numpy as np
import pandas as pd
from scipy import stats

DATE_HINT_PATTERN = re.compile(
    r"[-/:]|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec",
    re.IGNORECASE,
)
NUMERIC_FORMAT_PATTERN = re.compile(r"[,$€£%\s]")


def generate_cleaning_recommendations(
    df: pd.DataFrame,
    *,
    dataset_id: str,
    profile: dict[str, Any],
) -> dict[str, Any]:
    """Inspect a dataset and produce concrete, reproducible cleaning recommendations."""
    row_count = int(df.shape[0])
    column_count = int(df.shape[1])

    missing_summary: list[dict[str, Any]] = []
    type_conversion_candidates: list[dict[str, Any]] = []
    categorical_standardisation_candidates: list[dict[str, Any]] = []
    outlier_treatment_candidates: list[dict[str, Any]] = []
    scaling_candidates: list[dict[str, Any]] = []
    recommended_operations: list[dict[str, Any]] = []

    duplicate_count = int(df.duplicated().sum())
    duplicate_pct = round((duplicate_count / row_count) * 100, 2) if row_count > 0 else 0.0
    if duplicate_count > 0:
        recommended_operations.append(
            {
                "operation": "remove_duplicates",
                "target": None,
                "reason": (
                    f"{duplicate_count} exact duplicate row(s) ({duplicate_pct}%) detected."
                ),
                "suggested_config": {"remove_duplicates": True, "keep": "first"},
            }
        )

    for col in df.columns:
        col_name = str(col)
        series = df[col]
        missing_count = int(series.isna().sum())
        non_null_count = int(row_count - missing_count)
        missing_pct = round((missing_count / row_count) * 100, 2) if row_count > 0 else 0.0
        all_null = non_null_count == 0

        is_bool = pd.api.types.is_bool_dtype(series.dtype)
        is_numeric = pd.api.types.is_numeric_dtype(series.dtype) and not is_bool
        is_datetime = pd.api.types.is_datetime64_any_dtype(series.dtype)

        if missing_count > 0:
            if all_null:
                suggested_strategy = "drop_column"
                reason = f"Column '{col_name}' is 100% missing ({missing_count}/{row_count} rows)."
            elif is_numeric:
                clean_num = pd.to_numeric(series, errors="coerce").dropna()
                skew = (
                    float(stats.skew(clean_num.to_numpy(dtype="float64"), bias=False))
                    if len(clean_num) >= 3 and clean_num.nunique() > 1
                    else 0.0
                )
                suggested_strategy = "median" if abs(skew) >= 1.0 else "mean"
                reason = (
                    f"Numerical column '{col_name}' has {missing_count} missing value(s) "
                    f"({missing_pct}%); {suggested_strategy} imputation is suggested."
                )
            else:
                suggested_strategy = "mode"
                reason = (
                    f"Column '{col_name}' has {missing_count} missing value(s) "
                    f"({missing_pct}%); mode imputation is suggested."
                )

            missing_summary.append(
                {
                    "column": col_name,
                    "dtype": str(series.dtype),
                    "missing_count": missing_count,
                    "missing_percentage": missing_pct,
                    "all_null": all_null,
                    "suggested_action": suggested_strategy,
                }
            )
            recommended_operations.append(
                {
                    "operation": "drop_column" if all_null else "impute_missing",
                    "target": col_name,
                    "reason": reason,
                    "suggested_config": (
                        {"drop_columns": [col_name]}
                        if all_null
                        else {"column": col_name, "strategy": suggested_strategy}
                    ),
                }
            )

        # Numeric checks: outlier capping & scaling candidates
        if is_numeric and non_null_count > 0:
            clean_num = pd.to_numeric(series, errors="coerce")
            clean_num = clean_num[np.isfinite(clean_num.to_numpy(dtype="float64", na_value=np.nan))]
            if len(clean_num) >= 2 and clean_num.nunique() > 1:
                scaling_candidates.append(
                    {
                        "column": col_name,
                        "dtype": str(series.dtype),
                        "available_methods": ["minmax", "standard", "robust"],
                    }
                )
            if len(clean_num) >= 4:
                q1 = float(clean_num.quantile(0.25))
                q3 = float(clean_num.quantile(0.75))
                iqr = q3 - q1
                if iqr > 0:
                    lower = q1 - 1.5 * iqr
                    upper = q3 + 1.5 * iqr
                    outlier_count = int(((clean_num < lower) | (clean_num > upper)).sum())
                    if outlier_count > 0:
                        outlier_pct = round((outlier_count / len(clean_num)) * 100, 2)
                        outlier_treatment_candidates.append(
                            {
                                "column": col_name,
                                "outlier_count": outlier_count,
                                "outlier_percentage": outlier_pct,
                                "lower_fence": round(lower, 4),
                                "upper_fence": round(upper, 4),
                            }
                        )
                        recommended_operations.append(
                            {
                                "operation": "outlier_iqr_cap",
                                "target": col_name,
                                "reason": (
                                    f"Detected {outlier_count} potential IQR outlier(s) "
                                    f"({outlier_pct}%) in '{col_name}'."
                                ),
                                "suggested_config": {
                                    "column": col_name,
                                    "method": "iqr_cap",
                                    "iqr_multiplier": 1.5,
                                },
                            }
                        )

        # Text / categorical checks: numeric-in-text, dates-in-text, whitespace/casing issues
        if (
            not is_numeric
            and not is_bool
            and not is_datetime
            and non_null_count > 0
            and (pd.api.types.is_string_dtype(series.dtype) or pd.api.types.is_object_dtype(series.dtype))
        ):
            raw_str = series.dropna().astype(str)
            trimmed = raw_str.str.strip()
            non_empty = trimmed[trimmed != ""]

            # Whitespace / case inconsistency detection
            has_extra_ws = bool((raw_str != trimmed).any() or raw_str.str.contains(r"\s{2,}", regex=True).any())
            distinct_raw = int(trimmed.nunique())
            distinct_lower = int(trimmed.str.lower().nunique())
            has_case_variants = distinct_lower < distinct_raw

            if has_extra_ws or has_case_variants:
                categorical_standardisation_candidates.append(
                    {
                        "column": col_name,
                        "has_leading_trailing_or_multi_whitespace": has_extra_ws,
                        "has_case_inconsistency": has_case_variants,
                        "distinct_raw": distinct_raw,
                        "distinct_lowercased": distinct_lower,
                    }
                )
                recommended_operations.append(
                    {
                        "operation": "categorical_standardisation",
                        "target": col_name,
                        "reason": (
                            f"Column '{col_name}' has "
                            + (
                                "whitespace formatting irregularities"
                                if has_extra_ws
                                else "inconsistent text casing"
                            )
                            + "."
                        ),
                        "suggested_config": {
                            "column": col_name,
                            "strip_whitespace": True,
                            "normalize_whitespace": True,
                            "case": "lower" if has_case_variants else "none",
                        },
                    }
                )

            # Numeric stored as text
            if not non_empty.empty:
                cleaned_num = non_empty.str.replace(NUMERIC_FORMAT_PATTERN, "", regex=True)
                parsed_num = pd.to_numeric(cleaned_num, errors="coerce")
                num_rate = float(parsed_num.notna().mean())
                if num_rate >= 0.75 and int(parsed_num.notna().sum()) >= 2:
                    invalid_cnt = int(parsed_num.isna().sum())
                    type_conversion_candidates.append(
                        {
                            "column": col_name,
                            "current_dtype": str(series.dtype),
                            "suggested_target_type": "float",
                            "parseable_rate": round(num_rate * 100, 2),
                            "invalid_value_count": invalid_cnt,
                        }
                    )
                    recommended_operations.append(
                        {
                            "operation": "type_conversion",
                            "target": col_name,
                            "reason": (
                                f"{round(num_rate * 100, 1)}% of values in '{col_name}' parse as numbers "
                                f"({invalid_cnt} non-numeric entries would require handling)."
                            ),
                            "suggested_config": {"column": col_name, "target_type": "float"},
                        }
                    )
                else:
                    date_hint_rate = float(non_empty.str.contains(DATE_HINT_PATTERN, regex=True).mean())
                    if date_hint_rate >= 0.75:
                        parsed_dt = pd.to_datetime(non_empty, errors="coerce", format="mixed")
                        dt_rate = float(parsed_dt.notna().mean())
                        if dt_rate >= 0.75 and int(parsed_dt.notna().sum()) >= 2:
                            invalid_cnt = int(parsed_dt.isna().sum())
                            type_conversion_candidates.append(
                                {
                                    "column": col_name,
                                    "current_dtype": str(series.dtype),
                                    "suggested_target_type": "datetime",
                                    "parseable_rate": round(dt_rate * 100, 2),
                                    "invalid_value_count": invalid_cnt,
                                }
                            )
                            recommended_operations.append(
                                {
                                    "operation": "type_conversion",
                                    "target": col_name,
                                    "reason": (
                                        f"{round(dt_rate * 100, 1)}% of values in '{col_name}' parse as dates."
                                    ),
                                    "suggested_config": {
                                        "column": col_name,
                                        "target_type": "datetime",
                                    },
                                }
                            )

    return {
        "dataset_id": dataset_id,
        "dataset_name": profile["dataset_name"],
        "row_count": row_count,
        "column_count": column_count,
        "missing_values": missing_summary,
        "duplicate_summary": {
            "duplicate_row_count": duplicate_count,
            "duplicate_row_percentage": duplicate_pct,
        },
        "type_conversion_candidates": type_conversion_candidates,
        "categorical_standardisation_candidates": categorical_standardisation_candidates,
        "outlier_treatment_candidates": outlier_treatment_candidates,
        "scaling_candidates": scaling_candidates,
        "recommended_operations": recommended_operations,
    }
