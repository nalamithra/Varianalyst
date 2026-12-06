"""Automatic classification vs regression problem detection and ML readiness analysis."""

from __future__ import annotations

import re
from typing import Any

import numpy as np
import pandas as pd

from app.data_engine.serialization import to_json_scalar
from app.data_engine.validation import DatasetValidationError
from app.ml_engine.schemas import CLASSIFICATION_MODEL_NAMES, REGRESSION_MODEL_NAMES

ID_NAME_PATTERN = re.compile(r"(^|_)(id|uuid|guid|key|index)$", re.IGNORECASE)


def detect_target_task(
    series: pd.Series,
    target_column: str,
    requested_task: str = "auto",
) -> tuple[str, str]:
    """Determine whether a target column represents classification or regression.

    Returns:
        Tuple of (resolved_task_type, detection_reason).
    """
    if pd.api.types.is_datetime64_any_dtype(series.dtype):
        raise DatasetValidationError(
            status_code=400,
            message=(
                f"Target column '{target_column}' has datetime dtype '{series.dtype}', "
                "which is not supported as a supervised ML target."
            ),
            error_code="UNSUPPORTED_TARGET_TYPE",
        )

    non_null = series.dropna()
    if len(non_null) < 6:
        raise DatasetValidationError(
            status_code=400,
            message=(
                f"Target column '{target_column}' has only {len(non_null)} non-null row(s); "
                "at least 6 non-null rows are required for train/test modeling."
            ),
            error_code="INSUFFICIENT_ML_DATA",
        )

    unique_count = int(non_null.nunique())
    if unique_count <= 1:
        raise DatasetValidationError(
            status_code=400,
            message=(
                f"Target column '{target_column}' is constant (only {unique_count} distinct value) "
                "and cannot be modeled."
            ),
            error_code="CONSTANT_TARGET",
        )

    is_bool = pd.api.types.is_bool_dtype(series.dtype)
    is_numeric = pd.api.types.is_numeric_dtype(series.dtype) and not is_bool

    if not is_numeric:
        if requested_task == "regression":
            raise DatasetValidationError(
                status_code=400,
                message=(
                    f"Regression requires a numerical target column; '{target_column}' "
                    f"has non-numeric dtype '{series.dtype}'."
                ),
                error_code="INVALID_TASK_FOR_TARGET",
            )
        reason = (
            f"Target '{target_column}' has non-numeric/boolean dtype '{series.dtype}' "
            f"with {unique_count} distinct class(es)."
        )
        return "classification", reason

    # Numerical target checks
    numeric_vals = pd.to_numeric(non_null, errors="coerce").dropna()
    if not np.isfinite(numeric_vals.to_numpy(dtype="float64")).all():
        raise DatasetValidationError(
            status_code=400,
            message=f"Numerical target column '{target_column}' contains non-finite values.",
            error_code="INVALID_TARGET_VALUES",
        )

    is_integer_valued = bool(((numeric_vals % 1) == 0).all())
    discrete_threshold = min(10, max(2, int(len(numeric_vals) * 0.25)))

    if requested_task == "classification":
        if not is_integer_valued and unique_count > 20:
            raise DatasetValidationError(
                status_code=400,
                message=(
                    f"Target '{target_column}' appears continuous ({unique_count} unique floats); "
                    "classification requires discrete classes."
                ),
                error_code="INVALID_TASK_FOR_TARGET",
            )
        return "classification", f"Explicitly configured as classification ({unique_count} classes)."

    if requested_task == "regression":
        return "regression", f"Explicitly configured as regression on numerical target '{target_column}'."

    # Auto-detection for numeric targets
    if unique_count == 2 or (is_integer_valued and unique_count <= discrete_threshold):
        return (
            "classification",
            f"Auto-detected classification: integer target '{target_column}' has {unique_count} discrete classes.",
        )

    return (
        "regression",
        f"Auto-detected regression: numerical target '{target_column}' has {unique_count} distinct values.",
    )


def generate_ml_recommendations(
    df: pd.DataFrame,
    *,
    dataset_id: str,
    dataset_name: str,
) -> dict[str, Any]:
    """Inspect a dataset and recommend candidate ML targets, features, and baseline models."""
    row_count = int(df.shape[0])
    col_count = int(df.shape[1])
    candidate_targets: list[dict[str, Any]] = []
    excluded_features_default: list[dict[str, str]] = []
    usable_features_default: list[str] = []
    warnings: list[str] = []

    if row_count < 6:
        warnings.append(
            f"Dataset has only {row_count} rows; at least 6 non-null target rows are required for ML training."
        )
    elif row_count < 30:
        warnings.append(
            f"Small dataset ({row_count} rows): holdout metrics and cross-validation scores will exhibit high variance."
        )

    for col in df.columns:
        col_name = str(col)
        series = df[col]
        non_null = series.dropna()
        non_null_count = int(len(non_null))
        missing_count = int(row_count - non_null_count)
        unique_count = int(non_null.nunique())

        if non_null_count == 0:
            excluded_features_default.append(
                {"column": col_name, "reason": "Entirely missing column (0 non-null values)."}
            )
            continue

        if pd.api.types.is_datetime64_any_dtype(series.dtype):
            excluded_features_default.append(
                {"column": col_name, "reason": "Native datetime column excluded from default baseline features."}
            )
            continue

        usable_features_default.append(col_name)

        # Evaluate suitability as a supervised target
        if non_null_count < 6 or unique_count <= 1:
            continue

        is_bool = pd.api.types.is_bool_dtype(series.dtype)
        is_numeric = pd.api.types.is_numeric_dtype(series.dtype) and not is_bool

        # Avoid recommending high-cardinality string IDs as classification targets
        if not is_numeric and not is_bool and unique_count > max(15, int(non_null_count * 0.5)):
            continue

        # Skip obvious ID columns as primary targets unless noted
        if ID_NAME_PATTERN.search(col_name) and unique_count == non_null_count:
            continue

        try:
            task_type, reason = detect_target_task(series, col_name, "auto")
        except DatasetValidationError:
            continue

        # Check class counts if classification
        min_class_count = None
        if task_type == "classification":
            vc = non_null.value_counts()
            min_class_count = int(vc.min()) if not vc.empty else 0
            if min_class_count < 2:
                continue

        candidate_targets.append(
            {
                "column": col_name,
                "dtype": str(series.dtype),
                "recommended_task": task_type,
                "reason": reason,
                "non_null_count": non_null_count,
                "missing_count": missing_count,
                "unique_count": unique_count,
                "min_class_count": min_class_count,
                "recommended_models": (
                    list(CLASSIFICATION_MODEL_NAMES)
                    if task_type == "classification"
                    else list(REGRESSION_MODEL_NAMES)
                ),
                "sample_values": [to_json_scalar(v) for v in non_null.head(3).tolist()],
            }
        )

    if not candidate_targets:
        warnings.append(
            "No automatic target columns met baseline ML criteria (non-constant, non-ID, >=6 rows, >=2 samples per class for classification)."
        )

    return {
        "dataset_id": dataset_id,
        "dataset_name": dataset_name,
        "row_count": row_count,
        "column_count": col_count,
        "ml_ready": len(candidate_targets) > 0 and len(usable_features_default) >= 2,
        "candidate_targets": candidate_targets,
        "default_usable_features": usable_features_default,
        "excluded_features": excluded_features_default,
        "available_classification_models": list(CLASSIFICATION_MODEL_NAMES),
        "available_regression_models": list(REGRESSION_MODEL_NAMES),
        "default_split_config": {
            "test_size": 0.2,
            "random_state": 42,
            "cv_folds": 5,
            "scaling_strategy": "standard",
        },
        "warnings": warnings,
    }
