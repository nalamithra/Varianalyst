"""Modular, reproducible Phase 4 data cleaning and preparation pipeline."""

from __future__ import annotations

import datetime as dt
import re
from typing import Any

import numpy as np
import pandas as pd
from sklearn.preprocessing import MinMaxScaler, RobustScaler, StandardScaler

from app.cleaning_engine.schemas import CleaningPipelineRequest
from app.data_engine.serialization import round_or_none, to_json_scalar
from app.data_engine.validation import DatasetValidationError

NUMERIC_STRIP_PATTERN = re.compile(r"[,$€£\s]")
MISSING_TEXT_TOKENS = {"", "na", "n/a", "null", "none", "nan"}
TRUE_TOKENS = {"true", "t", "yes", "y", "1", "1.0"}
FALSE_TOKENS = {"false", "f", "no", "n", "0", "0.0"}


def execute_cleaning_pipeline(
    source_df: pd.DataFrame,
    request: CleaningPipelineRequest,
    *,
    original_dataset_id: str,
    prepared_dataset_id: str,
    original_dataset_name: str,
    output_format: str,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Run validated cleaning operations in a predictable order on a copy of the DataFrame."""
    df = source_df.copy(deep=True)
    df.columns = [str(c) for c in df.columns]

    rows_before = int(df.shape[0])
    columns_before = int(df.shape[1])
    missing_before = int(df.isna().sum().sum())
    duplicates_before = int(df.duplicated().sum())
    dtypes_before = {str(col): str(df[col].dtype) for col in df.columns}

    operations_performed: list[str] = []
    parameters_used: dict[str, Any] = {}
    data_type_changes: list[dict[str, Any]] = []
    outlier_treatment_summary: list[dict[str, Any]] = []
    scaling_summary: list[dict[str, Any]] = []
    warnings_and_limitations: list[str] = []
    transformation_history: list[dict[str, Any]] = []

    # 1. Explicit Missing Drops (columns first, then rows)
    if request.drop_missing.drop_columns:
        _require_columns(df, request.drop_missing.drop_columns, "drop_columns")
        drop_cols = list(dict.fromkeys(request.drop_missing.drop_columns))
        df = df.drop(columns=drop_cols)
        _ensure_non_empty(df, "dropping requested columns")
        operations_performed.append("drop_missing_columns")
        parameters_used["drop_columns"] = drop_cols
        transformation_history.append(
            {
                "step": len(transformation_history) + 1,
                "operation": "drop_missing_columns",
                "columns": drop_cols,
                "columns_removed": len(drop_cols),
            }
        )

    if request.drop_missing.drop_rows_any_missing or request.drop_missing.drop_rows_subset:
        subset = request.drop_missing.drop_rows_subset or None
        if subset:
            _require_columns(df, subset, "drop_rows_subset")
        before_cnt = int(len(df))
        df = df.dropna(subset=subset).reset_index(drop=True)
        _ensure_non_empty(df, "dropping rows with missing values")
        removed = before_cnt - int(len(df))
        operations_performed.append("drop_missing_rows")
        parameters_used["drop_missing_rows"] = {
            "drop_rows_any_missing": request.drop_missing.drop_rows_any_missing,
            "subset": subset,
        }
        transformation_history.append(
            {
                "step": len(transformation_history) + 1,
                "operation": "drop_missing_rows",
                "subset": subset,
                "rows_removed": removed,
            }
        )

    # 2. Explicit Duplicate Removal
    if request.duplicates.remove_duplicates:
        if request.duplicates.subset:
            _require_columns(df, request.duplicates.subset, "duplicates.subset")
        before_cnt = int(len(df))
        df = df.drop_duplicates(
            subset=request.duplicates.subset,
            keep=request.duplicates.keep,
        ).reset_index(drop=True)
        _ensure_non_empty(df, "removing duplicate rows")
        removed = before_cnt - int(len(df))
        operations_performed.append("remove_duplicates")
        parameters_used["duplicates"] = request.duplicates.model_dump()
        transformation_history.append(
            {
                "step": len(transformation_history) + 1,
                "operation": "remove_duplicates",
                "subset": request.duplicates.subset,
                "keep": request.duplicates.keep,
                "rows_removed": removed,
            }
        )

    # 3. Categorical Standardisation
    if request.categorical_standardisation:
        cat_params: list[dict[str, Any]] = []
        for rule in request.categorical_standardisation:
            _require_columns(df, [rule.column], "categorical_standardisation")
            series = df[rule.column]
            if _is_non_bool_numeric(series) or pd.api.types.is_datetime64_any_dtype(series.dtype):
                raise DatasetValidationError(
                    status_code=400,
                    message=(
                        f"Categorical standardisation requires a text/categorical column; "
                        f"'{rule.column}' has dtype '{series.dtype}'."
                    ),
                    error_code="INVALID_OPERATION_TARGET",
                )

            modified_count, missing_tokens_converted = _apply_categorical_standardisation(df, rule)
            cat_params.append(rule.model_dump())
            transformation_history.append(
                {
                    "step": len(transformation_history) + 1,
                    "operation": "categorical_standardisation",
                    "column": rule.column,
                    "parameters": rule.model_dump(),
                    "values_modified": modified_count,
                    "missing_tokens_normalized": missing_tokens_converted,
                }
            )
        operations_performed.append("categorical_standardisation")
        parameters_used["categorical_standardisation"] = cat_params

    # 4. Safe Data-Type Conversions
    if request.type_conversions:
        conv_params: list[dict[str, Any]] = []
        for rule in request.type_conversions:
            _require_columns(df, [rule.column], "type_conversions")
            prev_dtype = str(df[rule.column].dtype)
            converted_non_null = _apply_safe_type_conversion(df, rule.column, rule.target_type)
            new_dtype = str(df[rule.column].dtype)
            conv_params.append(rule.model_dump())
            change_record = {
                "column": rule.column,
                "previous_dtype": prev_dtype,
                "new_dtype": new_dtype,
                "target_type": rule.target_type,
                "converted_non_null_count": converted_non_null,
            }
            data_type_changes.append(change_record)
            transformation_history.append(
                {
                    "step": len(transformation_history) + 1,
                    "operation": "type_conversion",
                    **change_record,
                }
            )
        operations_performed.append("type_conversion")
        parameters_used["type_conversions"] = conv_params

    # 5. Missing-Value Imputation
    if request.imputations:
        imp_params: list[dict[str, Any]] = []
        for rule in request.imputations:
            _require_columns(df, [rule.column], "imputations")
            filled_count, fitted_value = _apply_imputation(
                df,
                column=rule.column,
                strategy=rule.strategy,
                fill_value=rule.fill_value,
            )
            imp_params.append(
                {
                    "column": rule.column,
                    "strategy": rule.strategy,
                    "fitted_fill_value": to_json_scalar(fitted_value),
                }
            )
            transformation_history.append(
                {
                    "step": len(transformation_history) + 1,
                    "operation": "missing_value_imputation",
                    "column": rule.column,
                    "strategy": rule.strategy,
                    "fitted_fill_value": to_json_scalar(fitted_value),
                    "values_imputed": filled_count,
                }
            )
        operations_performed.append("missing_value_imputation")
        parameters_used["imputations"] = imp_params

    # 6. Optional Outlier Treatment (IQR Capping)
    if request.outlier_treatments:
        out_params: list[dict[str, Any]] = []
        for rule in request.outlier_treatments:
            _require_columns(df, [rule.column], "outlier_treatments")
            out_result = _apply_iqr_capping(
                df,
                column=rule.column,
                iqr_multiplier=rule.iqr_multiplier,
                warnings=warnings_and_limitations,
            )
            out_params.append(rule.model_dump())
            outlier_treatment_summary.append(out_result)
            transformation_history.append(
                {
                    "step": len(transformation_history) + 1,
                    "operation": "outlier_iqr_capping",
                    **out_result,
                }
            )
        operations_performed.append("outlier_iqr_capping")
        parameters_used["outlier_treatments"] = out_params

    # 7. Optional Numerical Scaling (scikit-learn)
    if request.numerical_scaling:
        scale_params: list[dict[str, Any]] = []
        for rule in request.numerical_scaling:
            _require_columns(df, [rule.column], "numerical_scaling")
            scale_result = _apply_sklearn_scaling(
                df,
                column=rule.column,
                method=rule.method,
                feature_range=rule.feature_range,
                warnings=warnings_and_limitations,
            )
            scale_params.append(scale_result)
            scaling_summary.append(scale_result)
            transformation_history.append(
                {
                    "step": len(transformation_history) + 1,
                    "operation": "numerical_scaling",
                    **scale_result,
                }
            )
        operations_performed.append("numerical_scaling")
        parameters_used["numerical_scaling"] = scale_params

    if not operations_performed:
        warnings_and_limitations.append(
            "No cleaning operations were selected; the prepared dataset is an identical copy of the original."
        )

    rows_after = int(df.shape[0])
    columns_after = int(df.shape[1])
    missing_after = int(df.isna().sum().sum())
    duplicates_after = int(df.duplicated().sum())
    dtypes_after = {str(col): str(df[col].dtype) for col in df.columns}

    # Include any implicit dtype transitions (e.g., Int64 -> float64 from mean imputation or scaling)
    recorded_cols = {item["column"] for item in data_type_changes}
    for col, after_dt in dtypes_after.items():
        if col in dtypes_before and dtypes_before[col] != after_dt and col not in recorded_cols:
            data_type_changes.append(
                {
                    "column": col,
                    "previous_dtype": dtypes_before[col],
                    "new_dtype": after_dt,
                    "target_type": "implicit_numeric_promotion",
                    "converted_non_null_count": int(df[col].notna().sum()),
                }
            )

    stem = original_dataset_name.rsplit(".", 1)[0] if "." in original_dataset_name else original_dataset_name
    prepared_dataset_name = f"prepared_{stem}.{output_format}"

    report = {
        "original_dataset_id": original_dataset_id,
        "prepared_dataset_id": prepared_dataset_id,
        "original_dataset_name": original_dataset_name,
        "prepared_dataset_name": prepared_dataset_name,
        "output_format": output_format,
        "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(),
        "operations_performed": operations_performed,
        "parameters_used": parameters_used,
        "rows_before": rows_before,
        "rows_after": rows_after,
        "columns_before": columns_before,
        "columns_after": columns_after,
        "missing_values_before": missing_before,
        "missing_values_after": missing_after,
        "duplicate_count_before": duplicates_before,
        "duplicate_count_after": duplicates_after,
        "data_type_changes": data_type_changes,
        "outlier_treatment_summary": outlier_treatment_summary,
        "scaling_summary": scaling_summary,
        "warnings_and_limitations": warnings_and_limitations,
        "transformation_history": transformation_history,
    }
    return df, report


def _require_columns(df: pd.DataFrame, columns: list[str], context: str) -> None:
    missing = [col for col in columns if col not in df.columns]
    if missing:
        raise DatasetValidationError(
            status_code=400,
            message=f"Unknown column(s) {missing} specified in '{context}'.",
            error_code="UNKNOWN_COLUMN",
        )


def _ensure_non_empty(df: pd.DataFrame, stage: str) -> None:
    if df.shape[0] == 0 or df.shape[1] == 0:
        raise DatasetValidationError(
            status_code=400,
            message=f"Dataset became empty after {stage}; aborting cleaning pipeline.",
            error_code="EMPTY_CLEANED_DATASET",
        )


def _is_non_bool_numeric(series: pd.Series) -> bool:
    return bool(
        pd.api.types.is_numeric_dtype(series.dtype) and not pd.api.types.is_bool_dtype(series.dtype)
    )


def _apply_categorical_standardisation(df: pd.DataFrame, rule: Any) -> tuple[int, int]:
    series = df[rule.column]
    non_null_mask = series.notna()
    if not non_null_mask.any():
        return 0, 0

    original_vals = series[non_null_mask].astype(str)
    updated_vals = original_vals.copy()

    if rule.strip_whitespace:
        updated_vals = updated_vals.str.strip()
    if rule.normalize_whitespace:
        updated_vals = updated_vals.str.replace(r"\s+", " ", regex=True)
    if rule.case == "lower":
        updated_vals = updated_vals.str.lower()
    elif rule.case == "upper":
        updated_vals = updated_vals.str.upper()
    elif rule.case == "title":
        updated_vals = updated_vals.str.title()

    modified_count = int((original_vals != updated_vals).sum())
    missing_tokens_converted = 0

    result_series = series.astype(object)
    result_series.loc[non_null_mask] = updated_vals

    if rule.normalize_missing_tokens:
        lower_mask = result_series.notna() & result_series.astype(str).str.strip().str.lower().isin(
            MISSING_TEXT_TOKENS
        )
        missing_tokens_converted = int(lower_mask.sum())
        result_series.loc[lower_mask] = np.nan

    df[rule.column] = result_series.astype("string")
    return modified_count, missing_tokens_converted


def _apply_safe_type_conversion(df: pd.DataFrame, column: str, target_type: str) -> int:
    series = df[column]
    non_null_mask = series.notna()
    non_null_count = int(non_null_mask.sum())

    if target_type == "string":
        df[column] = series.astype("string")
        return non_null_count

    if target_type in {"int", "float", "numeric"}:
        if pd.api.types.is_bool_dtype(series.dtype):
            numeric_series = series.astype("float64")
        elif _is_non_bool_numeric(series):
            numeric_series = pd.to_numeric(series, errors="coerce")
        else:
            raw_non_null = series[non_null_mask].astype(str).str.strip()
            cleaned = raw_non_null.str.replace(NUMERIC_STRIP_PATTERN, "", regex=True)
            parsed = pd.to_numeric(cleaned, errors="coerce")
            failed_mask = parsed.isna()
            if failed_mask.any():
                samples = [to_json_scalar(v) for v in raw_non_null[failed_mask].head(5).tolist()]
                raise DatasetValidationError(
                    status_code=400,
                    message=(
                        f"Cannot safely convert column '{column}' to '{target_type}': "
                        f"{int(failed_mask.sum())} invalid non-numeric value(s) detected "
                        f"(samples: {samples})."
                    ),
                    error_code="INVALID_TYPE_CONVERSION",
                )
            numeric_series = pd.Series(np.nan, index=series.index, dtype="float64")
            numeric_series.loc[non_null_mask] = parsed.to_numpy(dtype="float64")

        if target_type == "int":
            valid_vals = numeric_series.dropna()
            if not np.isfinite(valid_vals.to_numpy(dtype="float64")).all():
                raise DatasetValidationError(
                    status_code=400,
                    message=f"Column '{column}' contains non-finite values and cannot convert to int.",
                    error_code="INVALID_TYPE_CONVERSION",
                )
            non_integer_mask = (valid_vals % 1) != 0
            if non_integer_mask.any():
                samples = [to_json_scalar(v) for v in valid_vals[non_integer_mask].head(5).tolist()]
                raise DatasetValidationError(
                    status_code=400,
                    message=(
                        f"Cannot convert column '{column}' to 'int': {int(non_integer_mask.sum())} "
                        f"fractional value(s) would be truncated (samples: {samples})."
                    ),
                    error_code="INVALID_TYPE_CONVERSION",
                )
            df[column] = numeric_series.astype("Int64") if series.isna().any() else numeric_series.astype("int64")
        else:
            df[column] = numeric_series.astype("float64")
        return non_null_count

    if target_type == "datetime":
        if pd.api.types.is_datetime64_any_dtype(series.dtype):
            return non_null_count
        if _is_non_bool_numeric(series) or pd.api.types.is_bool_dtype(series.dtype):
            raise DatasetValidationError(
                status_code=400,
                message=(
                    f"Cannot convert column '{column}' with dtype '{series.dtype}' directly to datetime."
                ),
                error_code="INVALID_TYPE_CONVERSION",
            )
        raw_non_null = series[non_null_mask].astype(str).str.strip()
        parsed_dt = pd.to_datetime(raw_non_null, errors="coerce", format="mixed")
        failed_mask = parsed_dt.isna()
        if failed_mask.any():
            samples = [to_json_scalar(v) for v in raw_non_null[failed_mask].head(5).tolist()]
            raise DatasetValidationError(
                status_code=400,
                message=(
                    f"Cannot safely convert column '{column}' to 'datetime': "
                    f"{int(failed_mask.sum())} invalid date value(s) detected (samples: {samples})."
                ),
                error_code="INVALID_TYPE_CONVERSION",
            )
        dt_series = pd.Series(pd.NaT, index=series.index, dtype="datetime64[ns]")
        dt_series.loc[non_null_mask] = parsed_dt
        df[column] = dt_series
        return non_null_count

    if target_type == "boolean":
        mapped: list[Any] = []
        invalid_samples: list[Any] = []
        invalid_count = 0
        for val in series.tolist():
            if pd.isna(val):
                mapped.append(pd.NA)
            elif isinstance(val, (bool, np.bool_)):
                mapped.append(bool(val))
            else:
                token = str(val).strip().lower()
                if token in TRUE_TOKENS:
                    mapped.append(True)
                elif token in FALSE_TOKENS:
                    mapped.append(False)
                else:
                    invalid_count += 1
                    if len(invalid_samples) < 5:
                        invalid_samples.append(to_json_scalar(val))
        if invalid_count > 0:
            raise DatasetValidationError(
                status_code=400,
                message=(
                    f"Cannot safely convert column '{column}' to 'boolean': "
                    f"{invalid_count} unrecognized value(s) detected (samples: {invalid_samples})."
                ),
                error_code="INVALID_TYPE_CONVERSION",
            )
        df[column] = pd.Series(mapped, index=series.index, dtype="boolean" if series.isna().any() else "bool")
        return non_null_count

    raise DatasetValidationError(
        status_code=400,
        message=f"Unsupported target_type '{target_type}'.",
        error_code="INVALID_TYPE_CONVERSION",
    )


def _apply_imputation(
    df: pd.DataFrame,
    *,
    column: str,
    strategy: str,
    fill_value: Any,
) -> tuple[int, Any]:
    series = df[column]
    missing_mask = series.isna()
    missing_count = int(missing_mask.sum())
    non_null = series.dropna()

    if non_null.empty and strategy in {"mean", "median", "mode"}:
        raise DatasetValidationError(
            status_code=400,
            message=(
                f"Cannot impute entirely missing column '{column}' using '{strategy}'. "
                "Use strategy='constant' with an explicit fill_value or drop the column."
            ),
            error_code="ENTIRELY_MISSING_COLUMN",
        )

    if missing_count == 0:
        return 0, None

    if strategy in {"mean", "median"}:
        if not _is_non_bool_numeric(series):
            raise DatasetValidationError(
                status_code=400,
                message=(
                    f"Strategy '{strategy}' requires a numerical column; '{column}' has dtype '{series.dtype}'."
                ),
                error_code="INVALID_IMPUTATION_STRATEGY",
            )
        numeric_clean = pd.to_numeric(non_null, errors="coerce").dropna()
        if numeric_clean.empty:
            raise DatasetValidationError(
                status_code=400,
                message=f"Column '{column}' has no valid numeric values for '{strategy}' imputation.",
                error_code="ENTIRELY_MISSING_COLUMN",
            )
        stat_val = float(numeric_clean.mean()) if strategy == "mean" else float(numeric_clean.median())
        stat_val = round(stat_val, 6)
        # Promote nullable integer to float64 if stat_val has decimals
        if str(series.dtype) == "Int64" and stat_val % 1 != 0:
            df[column] = series.astype("float64").fillna(stat_val)
        elif str(series.dtype) == "Int64":
            df[column] = series.fillna(int(stat_val))
        else:
            df[column] = series.fillna(stat_val)
        return missing_count, stat_val

    if strategy == "mode":
        modes = non_null.mode(dropna=True)
        if modes.empty:
            raise DatasetValidationError(
                status_code=400,
                message=f"Unable to determine mode for column '{column}'.",
                error_code="IMPUTATION_ERROR",
            )
        chosen = modes.iloc[0]
        df[column] = series.fillna(chosen)
        return missing_count, chosen

    if strategy == "constant":
        if non_null.empty:
            if isinstance(fill_value, bool):
                df[column] = pd.Series([fill_value] * len(series), index=series.index, dtype="bool")
            elif isinstance(fill_value, int):
                df[column] = pd.Series([fill_value] * len(series), index=series.index, dtype="int64")
            elif isinstance(fill_value, float):
                df[column] = pd.Series([fill_value] * len(series), index=series.index, dtype="float64")
            else:
                df[column] = pd.Series([str(fill_value)] * len(series), index=series.index, dtype="string")
            return missing_count, fill_value

        if _is_non_bool_numeric(series):
            try:
                numeric_fill = float(fill_value)
            except (TypeError, ValueError) as exc:
                raise DatasetValidationError(
                    status_code=400,
                    message=(
                        f"Constant fill_value '{fill_value}' is incompatible with numerical column '{column}'."
                    ),
                    error_code="INVALID_IMPUTATION_VALUE",
                ) from exc
            if str(series.dtype) == "Int64" and numeric_fill % 1 == 0:
                df[column] = series.fillna(int(numeric_fill))
                return missing_count, int(numeric_fill)
            df[column] = series.astype("float64").fillna(numeric_fill)
            return missing_count, numeric_fill

        if pd.api.types.is_datetime64_any_dtype(series.dtype):
            parsed_fill = pd.to_datetime(fill_value, errors="coerce")
            if pd.isna(parsed_fill):
                raise DatasetValidationError(
                    status_code=400,
                    message=f"Constant fill_value '{fill_value}' is not a valid date for column '{column}'.",
                    error_code="INVALID_IMPUTATION_VALUE",
                )
            df[column] = series.fillna(parsed_fill)
            return missing_count, parsed_fill.isoformat()

        df[column] = series.fillna(fill_value)
        return missing_count, fill_value

    raise DatasetValidationError(
        status_code=400,
        message=f"Unsupported imputation strategy '{strategy}'.",
        error_code="INVALID_IMPUTATION_STRATEGY",
    )


def _apply_iqr_capping(
    df: pd.DataFrame,
    *,
    column: str,
    iqr_multiplier: float,
    warnings: list[str],
) -> dict[str, Any]:
    series = df[column]
    if not _is_non_bool_numeric(series):
        raise DatasetValidationError(
            status_code=400,
            message=f"IQR outlier capping requires a numerical column; '{column}' is '{series.dtype}'.",
            error_code="INVALID_OPERATION_TARGET",
        )

    clean = pd.to_numeric(series, errors="coerce").dropna()
    if len(clean) < 4:
        warnings.append(
            f"Skipped IQR capping for '{column}': fewer than 4 non-null values ({len(clean)})."
        )
        return {
            "column": column,
            "method": "iqr_cap",
            "iqr_multiplier": iqr_multiplier,
            "status": "skipped_insufficient_data",
            "affected_rows_count": 0,
            "capped_low_count": 0,
            "capped_high_count": 0,
            "lower_fence": None,
            "upper_fence": None,
        }

    q1 = float(clean.quantile(0.25))
    q3 = float(clean.quantile(0.75))
    iqr = q3 - q1
    if iqr == 0.0:
        warnings.append(f"Skipped IQR capping for '{column}': IQR is 0.0.")
        return {
            "column": column,
            "method": "iqr_cap",
            "iqr_multiplier": iqr_multiplier,
            "status": "skipped_zero_iqr",
            "affected_rows_count": 0,
            "capped_low_count": 0,
            "capped_high_count": 0,
            "lower_fence": round_or_none(q1),
            "upper_fence": round_or_none(q3),
        }

    lower_fence = q1 - iqr_multiplier * iqr
    upper_fence = q3 + iqr_multiplier * iqr

    numeric_series = pd.to_numeric(series, errors="coerce").astype("float64")
    low_mask = numeric_series < lower_fence
    high_mask = numeric_series > upper_fence
    capped_low = int(low_mask.sum())
    capped_high = int(high_mask.sum())
    affected = capped_low + capped_high

    if affected > 0:
        clipped = numeric_series.clip(lower=lower_fence, upper=upper_fence)
        df[column] = clipped

    return {
        "column": column,
        "method": "iqr_cap",
        "iqr_multiplier": iqr_multiplier,
        "status": "completed",
        "q1": round_or_none(q1),
        "q3": round_or_none(q3),
        "iqr": round_or_none(iqr),
        "lower_fence": round_or_none(lower_fence),
        "upper_fence": round_or_none(upper_fence),
        "affected_rows_count": affected,
        "capped_low_count": capped_low,
        "capped_high_count": capped_high,
    }


def _apply_sklearn_scaling(
    df: pd.DataFrame,
    *,
    column: str,
    method: str,
    feature_range: tuple[float, float],
    warnings: list[str],
) -> dict[str, Any]:
    series = df[column]
    if not _is_non_bool_numeric(series):
        raise DatasetValidationError(
            status_code=400,
            message=f"Numerical scaling requires a numerical column; '{column}' is '{series.dtype}'.",
            error_code="INVALID_OPERATION_TARGET",
        )

    numeric_series = pd.to_numeric(series, errors="coerce").astype("float64")
    valid_mask = numeric_series.notna() & np.isfinite(numeric_series.to_numpy(dtype="float64", na_value=np.nan))
    if not valid_mask.any():
        raise DatasetValidationError(
            status_code=400,
            message=f"Cannot scale column '{column}': no valid finite numerical values.",
            error_code="ENTIRELY_MISSING_COLUMN",
        )

    values_2d = numeric_series[valid_mask].to_numpy(dtype="float64").reshape(-1, 1)
    is_constant = np.unique(values_2d).size <= 1
    if is_constant:
        warnings.append(
            f"Column '{column}' is constant; {method} scaling produces uniform baseline values."
        )

    fitted_params: dict[str, Any]
    if method == "minmax":
        scaler = MinMaxScaler(feature_range=feature_range)
        transformed = scaler.fit_transform(values_2d).ravel()
        fitted_params = {
            "feature_range": [float(feature_range[0]), float(feature_range[1])],
            "data_min": round_or_none(scaler.data_min_[0], 6),
            "data_max": round_or_none(scaler.data_max_[0], 6),
            "data_range": round_or_none(scaler.data_range_[0], 6),
            "scale": round_or_none(scaler.scale_[0], 8),
            "min_offset": round_or_none(scaler.min_[0], 6),
        }
    elif method == "standard":
        scaler = StandardScaler()
        transformed = scaler.fit_transform(values_2d).ravel()
        fitted_params = {
            "mean": round_or_none(scaler.mean_[0], 6),
            "std_scale": round_or_none(scaler.scale_[0], 6),
            "variance": round_or_none(scaler.var_[0], 6),
        }
    elif method == "robust":
        scaler = RobustScaler()
        transformed = scaler.fit_transform(values_2d).ravel()
        fitted_params = {
            "center_median": round_or_none(scaler.center_[0], 6),
            "iqr_scale": round_or_none(scaler.scale_[0], 6),
        }
    else:
        raise DatasetValidationError(
            status_code=400,
            message=f"Unsupported scaling method '{method}'.",
            error_code="INVALID_SCALING_METHOD",
        )

    scaled_series = pd.Series(np.nan, index=series.index, dtype="float64")
    scaled_series.loc[valid_mask] = transformed
    df[column] = scaled_series

    return {
        "column": column,
        "method": method,
        "scaled_non_null_count": int(valid_mask.sum()),
        "fitted_parameters": fitted_params,
    }
