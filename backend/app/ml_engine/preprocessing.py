"""Leakage-safe preprocessing pipeline builder using scikit-learn ColumnTransformer."""

from __future__ import annotations

from typing import Any

import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import MinMaxScaler, OneHotEncoder, RobustScaler, StandardScaler

from app.data_engine.validation import DatasetValidationError


def prepare_feature_matrix_and_schema(
    df: pd.DataFrame,
    *,
    target_column: str,
    requested_features: list[str] | None,
) -> tuple[pd.DataFrame, pd.Series, list[str], list[str], list[str], list[str]]:
    """Validate and separate features (X) and target (y) without fitting any transformers.

    Returns:
        (X, y, selected_features, numeric_features, categorical_features, warnings)
    """
    if target_column not in df.columns:
        raise DatasetValidationError(
            status_code=400,
            message=f"Target column '{target_column}' does not exist in dataset.",
            error_code="UNKNOWN_COLUMN",
        )

    warnings: list[str] = []

    # Drop rows with missing target (never impute target)
    target_missing = int(df[target_column].isna().sum())
    if target_missing > 0:
        warnings.append(
            f"Excluded {target_missing} row(s) with missing target values in '{target_column}'."
        )
    df_valid = df.loc[df[target_column].notna()].copy()

    if requested_features is not None:
        missing_cols = [c for c in requested_features if c not in df_valid.columns]
        if missing_cols:
            raise DatasetValidationError(
                status_code=400,
                message=f"Unknown feature column(s): {missing_cols}.",
                error_code="UNKNOWN_COLUMN",
            )
        selected_features = list(requested_features)
    else:
        selected_features = []
        for col in df_valid.columns:
            col_name = str(col)
            if col_name == target_column:
                continue
            if df_valid[col_name].dropna().empty:
                warnings.append(
                    f"Auto-excluded all-null feature column '{col_name}'."
                )
                continue
            if pd.api.types.is_datetime64_any_dtype(df_valid[col_name].dtype):
                warnings.append(
                    f"Auto-excluded native datetime feature column '{col_name}'."
                )
                continue
            selected_features.append(col_name)

    if not selected_features:
        raise DatasetValidationError(
            status_code=400,
            message="No usable feature columns remain for training.",
            error_code="NO_USABLE_FEATURES",
        )

    numeric_features: list[str] = []
    categorical_features: list[str] = []

    for col_name in selected_features:
        series = df_valid[col_name]
        if series.dropna().empty:
            raise DatasetValidationError(
                status_code=400,
                message=f"Selected feature column '{col_name}' contains only missing values.",
                error_code="ALL_NULL_FEATURE",
            )
        if pd.api.types.is_datetime64_any_dtype(series.dtype):
            raise DatasetValidationError(
                status_code=400,
                message=(
                    f"Datetime feature column '{col_name}' cannot be passed directly to baseline "
                    "tabular models; extract numeric date components first or deselect it."
                ),
                error_code="UNSUPPORTED_FEATURE_TYPE",
            )

        is_bool = pd.api.types.is_bool_dtype(series.dtype)
        is_num = pd.api.types.is_numeric_dtype(series.dtype) and not is_bool
        if is_num:
            numeric_features.append(col_name)
        else:
            categorical_features.append(col_name)

    X = df_valid[selected_features].copy()
    # Cast categorical/boolean columns to object strings with None for missing so SimpleImputer/OneHotEncoder behave uniformly across Pandas 3 StringDtype/bool
    for col_name in categorical_features:
        X[col_name] = X[col_name].where(X[col_name].notna(), None).map(
            lambda v: None if v is None else str(v)
        )
    for col_name in numeric_features:
        X[col_name] = pd.to_numeric(X[col_name], errors="coerce").astype("float64")

    y = df_valid[target_column].copy()
    return X, y, selected_features, numeric_features, categorical_features, warnings


def build_preprocessor(
    *,
    numeric_features: list[str],
    categorical_features: list[str],
    numeric_imputation: str = "median",
    categorical_imputation: str = "most_frequent",
    scaling_strategy: str = "standard",
) -> ColumnTransformer:
    """Construct an unfitted ColumnTransformer to be fit strictly on training folds."""
    transformers: list[tuple[str, Any, list[str]]] = []

    if numeric_features:
        num_steps: list[tuple[str, Any]] = [
            ("imputer", SimpleImputer(strategy=numeric_imputation)),
        ]
        if scaling_strategy == "standard":
            num_steps.append(("scaler", StandardScaler()))
        elif scaling_strategy == "minmax":
            num_steps.append(("scaler", MinMaxScaler()))
        elif scaling_strategy == "robust":
            num_steps.append(("scaler", RobustScaler()))
        transformers.append(("num", Pipeline(steps=num_steps), numeric_features))

    if categorical_features:
        if categorical_imputation == "constant":
            cat_imputer = SimpleImputer(strategy="constant", fill_value="__missing__")
        else:
            cat_imputer = SimpleImputer(strategy="most_frequent")
        cat_pipe = Pipeline(
            steps=[
                ("imputer", cat_imputer),
                ("encoder", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
            ]
        )
        transformers.append(("cat", cat_pipe, categorical_features))

    return ColumnTransformer(transformers=transformers, remainder="drop")
