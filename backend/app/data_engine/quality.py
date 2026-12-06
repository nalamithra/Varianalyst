"""Data-quality analysis engine separating verified issues from recommendations."""

from __future__ import annotations

import re
from typing import Any

import pandas as pd

ID_COLUMN_NAME_PATTERN = re.compile(r"(^|_)(id|uuid|guid|key|code|index)$", re.IGNORECASE)
DATE_HINT_PATTERN = re.compile(
    r"[-/:]|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec",
    re.IGNORECASE,
)
NUMERIC_FORMAT_CHARS_PATTERN = re.compile(r"[,$€£%\s]")
BOOLEAN_TOKENS = {"true", "false", "yes", "no", "y", "n", "t", "f"}


def analyze_data_quality(
    df: pd.DataFrame,
    profile: dict[str, Any],
    *,
    high_missing_threshold_pct: float = 20.0,
    critical_missing_threshold_pct: float = 50.0,
) -> dict[str, Any]:
    """Identify verified data-quality issues and separate advisory recommendations."""
    detected_issues: list[dict[str, Any]] = []
    recommendations: list[dict[str, Any]] = []
    missing_columns: list[dict[str, Any]] = []
    constant_columns: list[dict[str, Any]] = []

    row_count = int(profile["row_count"])
    duplicate_row_count = int(profile["duplicate_row_count"])
    duplicate_row_percentage = float(profile["duplicate_row_percentage"])

    # 1. Verified issue: Missing values & high-missingness columns
    for col in profile["columns"]:
        col_name = col["name"]
        missing_count = int(col["missing_count"])
        missing_pct = float(col["missing_percentage"])
        unique_count = int(col["unique_count"])
        non_null_count = int(col["non_null_count"])

        if missing_count > 0:
            if missing_pct >= critical_missing_threshold_pct:
                severity = "high"
                title = f"Severe missing values in '{col_name}'"
                desc = (
                    f"Column '{col_name}' is missing {missing_count} of {row_count} values "
                    f"({missing_pct}%), exceeding the {critical_missing_threshold_pct:.0f}% critical threshold."
                )
            elif missing_pct >= high_missing_threshold_pct:
                severity = "medium"
                title = f"High missing values in '{col_name}'"
                desc = (
                    f"Column '{col_name}' has {missing_count} missing values ({missing_pct}%), "
                    f"exceeding the {high_missing_threshold_pct:.0f}% high-missingness threshold."
                )
            else:
                severity = "low"
                title = f"Missing values in '{col_name}'"
                desc = f"Column '{col_name}' contains {missing_count} missing values ({missing_pct}%)."

            missing_columns.append(
                {
                    "column": col_name,
                    "missing_count": missing_count,
                    "missing_percentage": missing_pct,
                    "severity": severity,
                }
            )
            detected_issues.append(
                {
                    "id": f"missing_{len(detected_issues) + 1}",
                    "category": "missing_values",
                    "severity": severity,
                    "title": title,
                    "description": desc,
                    "column": col_name,
                    "affected_count": missing_count,
                    "affected_percentage": missing_pct,
                    "evidence": (
                        f"{missing_count} null/NaN cells out of {row_count} rows ({missing_pct}%)"
                    ),
                }
            )

            if missing_pct >= critical_missing_threshold_pct:
                recommendations.append(
                    {
                        "id": f"rec_{len(recommendations) + 1}",
                        "category": "missing_value_remediation",
                        "priority": "advisory",
                        "title": f"Evaluate dropping or reconstructing '{col_name}'",
                        "description": (
                            f"Because {missing_pct}% of '{col_name}' is missing, standard mean/mode "
                            "imputation may introduce distortion unless missingness is structurally meaningful."
                        ),
                        "column": col_name,
                        "evidence": f"{missing_count}/{row_count} missing ({missing_pct}%)",
                    }
                )

        # 2. Verified issue: Constant columns (zero variance / single unique or all null)
        if unique_count <= 1:
            is_all_null = non_null_count == 0
            severity = "high" if is_all_null else "medium"
            reason = (
                "contains only missing values"
                if is_all_null
                else f"has only 1 distinct non-null value across {non_null_count} non-null rows"
            )
            constant_columns.append(
                {
                    "column": col_name,
                    "unique_count": unique_count,
                    "all_null": is_all_null,
                }
            )
            detected_issues.append(
                {
                    "id": f"constant_{len(detected_issues) + 1}",
                    "category": "constant_column",
                    "severity": severity,
                    "title": f"Constant column '{col_name}'",
                    "description": f"Column '{col_name}' {reason} and carries zero variance.",
                    "column": col_name,
                    "affected_count": row_count,
                    "affected_percentage": 100.0,
                    "evidence": f"unique_count={unique_count}, non_null_count={non_null_count}",
                }
            )
            recommendations.append(
                {
                    "id": f"rec_{len(recommendations) + 1}",
                    "category": "feature_hygiene",
                    "priority": "advisory",
                    "title": f"Consider excluding constant column '{col_name}' from downstream modeling",
                    "description": (
                        f"Constant features provide no discriminatory signal for statistical tests or "
                        "machine learning models unless used solely as metadata."
                    ),
                    "column": col_name,
                    "evidence": f"distinct non-null values = {unique_count}",
                }
            )

    # 3. Verified issue: Duplicate records
    if duplicate_row_count > 0:
        if duplicate_row_percentage >= 10.0:
            dup_severity = "high"
        elif duplicate_row_percentage >= 1.0:
            dup_severity = "medium"
        else:
            dup_severity = "low"

        detected_issues.append(
            {
                "id": f"duplicates_{len(detected_issues) + 1}",
                "category": "duplicate_records",
                "severity": dup_severity,
                "title": "Exact duplicate rows detected",
                "description": (
                    f"{duplicate_row_count} exact duplicate row(s) ({duplicate_row_percentage}% of rows) "
                    "were detected across all columns."
                ),
                "column": None,
                "affected_count": duplicate_row_count,
                "affected_percentage": duplicate_row_percentage,
                "evidence": f"{duplicate_row_count} duplicate rows out of {row_count} total rows",
            }
        )
        recommendations.append(
            {
                "id": f"rec_{len(recommendations) + 1}",
                "category": "deduplication",
                "priority": "advisory",
                "title": "Verify whether duplicate records should be deduplicated",
                "description": (
                    "Exact duplicates can inflate summary counts and bias model training if they "
                    "represent repeated ingestion rather than valid repeated observations."
                ),
                "column": None,
                "evidence": f"{duplicate_row_count} duplicate rows ({duplicate_row_percentage}%)",
            }
        )

    # 4. Advisory / Potential Issues: Suspicious data types & identifier hints
    for col in profile["columns"]:
        col_name = col["name"]
        series = df[col_name]
        suspicious_recs = _inspect_suspicious_column_types(series, col, row_count)
        recommendations.extend(
            {
                "id": f"rec_{len(recommendations) + idx + 1}",
                **rec,
            }
            for idx, rec in enumerate(suspicious_recs)
        )

    missing_columns.sort(key=lambda item: item["missing_percentage"], reverse=True)

    high_count = sum(1 for item in detected_issues if item["severity"] == "high")
    medium_count = sum(1 for item in detected_issues if item["severity"] == "medium")
    low_count = sum(1 for item in detected_issues if item["severity"] == "low")

    # Deterministic, transparent quality score (starts at 100, deducts bounded penalties)
    missing_penalty = min(45.0, float(profile["total_missing_percentage"]) * 0.9)
    duplicate_penalty = min(25.0, duplicate_row_percentage * 0.8)
    constant_penalty = min(20.0, len(constant_columns) * 7.0)
    quality_score = max(0, round(100.0 - missing_penalty - duplicate_penalty - constant_penalty))

    if quality_score >= 90 and high_count == 0:
        status_label = "Healthy"
    elif quality_score >= 70 and high_count == 0:
        status_label = "Minor Issues"
    elif quality_score >= 45:
        status_label = "Needs Attention"
    else:
        status_label = "Critical Issues"

    return {
        "dataset_id": profile["dataset_id"],
        "dataset_name": profile["dataset_name"],
        "summary": {
            "quality_score": quality_score,
            "status_label": status_label,
            "total_detected_issues": len(detected_issues),
            "high_severity_count": high_count,
            "medium_severity_count": medium_count,
            "low_severity_count": low_count,
            "total_recommendations": len(recommendations),
        },
        "missing_summary": {
            "total_missing_values": int(profile["total_missing_values"]),
            "total_missing_percentage": float(profile["total_missing_percentage"]),
            "columns_with_missing": len(missing_columns),
            "high_missing_columns_count": sum(
                1 for item in missing_columns if item["missing_percentage"] >= high_missing_threshold_pct
            ),
            "columns": missing_columns,
        },
        "duplicate_summary": {
            "duplicate_row_count": duplicate_row_count,
            "duplicate_row_percentage": duplicate_row_percentage,
            "total_rows": row_count,
            "unique_rows": max(0, row_count - duplicate_row_count),
        },
        "constant_columns": constant_columns,
        "detected_issues": detected_issues,
        "recommendations": recommendations,
    }


def _inspect_suspicious_column_types(
    series: pd.Series,
    col_profile: dict[str, Any],
    row_count: int,
) -> list[dict[str, Any]]:
    recs: list[dict[str, Any]] = []
    col_name = col_profile["name"]
    inferred_kind = col_profile["inferred_kind"]
    unique_count = int(col_profile["unique_count"])
    non_null_count = int(col_profile["non_null_count"])

    if non_null_count == 0:
        return recs

    if inferred_kind in {"categorical", "text"} and (
        pd.api.types.is_string_dtype(series.dtype) or pd.api.types.is_object_dtype(series.dtype)
    ):
        raw_strings = series.dropna().astype(str).str.strip()
        non_empty = raw_strings[raw_strings != ""]
        if non_empty.empty:
            return recs

        lower_unique = set(non_empty.str.lower().unique())
        if len(lower_unique) >= 2 and lower_unique.issubset(BOOLEAN_TOKENS):
            recs.append(
                {
                    "category": "suspicious_data_type",
                    "priority": "advisory",
                    "title": f"Boolean-like values stored as text in '{col_name}'",
                    "description": (
                        f"Column '{col_name}' uses dtype '{col_profile['dtype']}' but contains only "
                        "boolean-like tokens. Standardizing to true boolean values can simplify filtering."
                    ),
                    "column": col_name,
                    "evidence": f"Observed tokens: {sorted(lower_unique)[:6]}",
                }
            )
            return recs

        cleaned_numeric = non_empty.str.replace(NUMERIC_FORMAT_CHARS_PATTERN, "", regex=True)
        parsed_numeric = pd.to_numeric(cleaned_numeric, errors="coerce")
        numeric_ratio = float(parsed_numeric.notna().mean())
        if numeric_ratio >= 0.8 and int(parsed_numeric.notna().sum()) >= 2:
            unparseable_count = int(parsed_numeric.isna().sum())
            detail = (
                f" ({unparseable_count} non-numeric entries prevent automatic numeric typing)"
                if unparseable_count > 0
                else " (likely due to currency symbols, commas, or mixed formatting)"
            )
            recs.append(
                {
                    "category": "suspicious_data_type",
                    "priority": "advisory",
                    "title": f"Numeric-like values stored as text in '{col_name}'",
                    "description": (
                        f"{round(numeric_ratio * 100, 1)}% of non-empty values in '{col_name}' parse as "
                        f"numbers{detail}."
                    ),
                    "column": col_name,
                    "evidence": f"dtype='{col_profile['dtype']}', numeric_parse_rate={round(numeric_ratio * 100, 1)}%",
                }
            )
            return recs

        date_hint_ratio = float(non_empty.str.contains(DATE_HINT_PATTERN, regex=True).mean())
        if date_hint_ratio >= 0.8:
            parsed_dates = pd.to_datetime(non_empty, errors="coerce", format="mixed")
            date_ratio = float(parsed_dates.notna().mean())
            if date_ratio >= 0.8 and int(parsed_dates.notna().sum()) >= 2:
                recs.append(
                    {
                        "category": "suspicious_data_type",
                        "priority": "advisory",
                        "title": f"Date/time strings stored as text in '{col_name}'",
                        "description": (
                            f"{round(date_ratio * 100, 1)}% of non-empty values in '{col_name}' appear to be "
                            "timestamps or dates stored as plain text."
                        ),
                        "column": col_name,
                        "evidence": f"dtype='{col_profile['dtype']}', datetime_parse_rate={round(date_ratio * 100, 1)}%",
                    }
                )

    if (
        inferred_kind == "numeric"
        and row_count >= 5
        and unique_count == non_null_count
        and ID_COLUMN_NAME_PATTERN.search(col_name)
    ):
        recs.append(
            {
                "category": "suspicious_data_type",
                "priority": "info",
                "title": f"Numeric column '{col_name}' resembles an identifier",
                "description": (
                    f"Column '{col_name}' has 100% unique values ({unique_count}/{non_null_count}) and an "
                    "identifier-style name; avoid treating it as a continuous quantitative metric."
                ),
                "column": col_name,
                "evidence": f"unique_count={unique_count}, non_null_count={non_null_count}",
            }
        )

    return recs
