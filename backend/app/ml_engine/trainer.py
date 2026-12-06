"""Leakage-safe baseline ML training, cross-validation, evaluation, and model comparison."""

from __future__ import annotations

import datetime as dt
import math
from typing import Any

import numpy as np
import pandas as pd
from sklearn.dummy import DummyClassifier, DummyRegressor
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.linear_model import LinearRegression, LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    mean_squared_error,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import KFold, StratifiedKFold, cross_val_score, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import LabelEncoder
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor

from app.data_engine.serialization import round_or_none, to_json_scalar
from app.data_engine.validation import DatasetValidationError
from app.ml_engine.preprocessing import build_preprocessor, prepare_feature_matrix_and_schema
from app.ml_engine.problem_detector import detect_target_task
from app.ml_engine.schemas import (
    CLASSIFICATION_MODEL_NAMES,
    REGRESSION_MODEL_NAMES,
    MLTrainRequest,
)


def _create_estimator(model_name: str, random_state: int) -> Any:
    if model_name == "dummy_classifier":
        return DummyClassifier(strategy="most_frequent", random_state=random_state)
    if model_name == "logistic_regression":
        return LogisticRegression(max_iter=1000, random_state=random_state)
    if model_name == "decision_tree_classifier":
        return DecisionTreeClassifier(random_state=random_state)
    if model_name == "random_forest_classifier":
        return RandomForestClassifier(n_estimators=100, random_state=random_state)

    if model_name == "dummy_regressor":
        return DummyRegressor(strategy="mean")
    if model_name == "linear_regression":
        return LinearRegression()
    if model_name == "decision_tree_regressor":
        return DecisionTreeRegressor(random_state=random_state)
    if model_name == "random_forest_regressor":
        return RandomForestRegressor(n_estimators=100, random_state=random_state)

    raise DatasetValidationError(
        status_code=400,
        message=f"Unsupported model name '{model_name}'.",
        error_code="INVALID_MODEL_SELECTION",
    )


def _resolve_model_list(task_type: str, requested_models: list[str] | None) -> list[str]:
    allowed = (
        CLASSIFICATION_MODEL_NAMES if task_type == "classification" else REGRESSION_MODEL_NAMES
    )
    if requested_models is None:
        return list(allowed)

    deduped = list(dict.fromkeys(requested_models))
    if not deduped:
        raise DatasetValidationError(
            status_code=400,
            message="At least one model must be selected when 'models' is provided.",
            error_code="INVALID_MODEL_SELECTION",
        )
    invalid = [m for m in deduped if m not in allowed]
    if invalid:
        raise DatasetValidationError(
            status_code=400,
            message=(
                f"Invalid model(s) {invalid} for task_type='{task_type}'. "
                f"Allowed models: {list(allowed)}."
            ),
            error_code="INVALID_MODEL_SELECTION",
        )
    return deduped


def train_and_evaluate_experiment(
    source_df: pd.DataFrame,
    request: MLTrainRequest,
    *,
    dataset_id: str,
    dataset_name: str,
    experiment_id: str,
    source_kind: str,
) -> tuple[dict[str, Any], dict[str, Pipeline]]:
    """Train, cross-validate, evaluate, and compare baseline ML models without data leakage."""
    df_copy = source_df.copy(deep=True)
    df_copy.columns = [str(c) for c in df_copy.columns]

    X, y_raw, selected_features, numeric_features, categorical_features, prep_warnings = (
        prepare_feature_matrix_and_schema(
            df_copy,
            target_column=request.target_column,
            requested_features=request.feature_columns,
        )
    )

    task_type, task_reason = detect_target_task(
        y_raw,
        request.target_column,
        requested_task=request.task_type,
    )
    model_names = _resolve_model_list(task_type, request.models)

    warnings: list[str] = list(prep_warnings)
    if len(X) < 30:
        warnings.append(
            f"Small usable dataset ({len(X)} rows): evaluation metrics may vary significantly across splits."
        )

    # Split BEFORE any preprocessing fit to prevent data leakage
    label_encoder: LabelEncoder | None = None
    class_labels: list[Any] = []

    if task_type == "classification":
        y_str = y_raw.map(lambda v: str(v))
        class_counts = y_str.value_counts()
        min_class = int(class_counts.min())
        n_classes = int(len(class_counts))

        if min_class < 2:
            rare = [str(k) for k, v in class_counts.items() if int(v) < 2]
            raise DatasetValidationError(
                status_code=400,
                message=(
                    f"Classification target '{request.target_column}' has class(es) {rare} "
                    "with fewer than 2 samples, preventing valid train/test stratification."
                ),
                error_code="INSUFFICIENT_CLASS_SAMPLES",
            )

        test_count = math.ceil(len(X) * request.test_size)
        train_count = len(X) - test_count
        can_stratify = test_count >= n_classes and train_count >= n_classes

        if can_stratify:
            X_train, X_test, y_train_raw, y_test_raw = train_test_split(
                X,
                y_str,
                test_size=request.test_size,
                random_state=request.random_state,
                stratify=y_str,
            )
        else:
            warnings.append(
                f"Test split ({test_count} rows) is smaller than class count ({n_classes}); "
                "used non-stratified split."
            )
            X_train, X_test, y_train_raw, y_test_raw = train_test_split(
                X,
                y_str,
                test_size=request.test_size,
                random_state=request.random_state,
                stratify=None,
            )

        # Fit LabelEncoder strictly on training target labels
        label_encoder = LabelEncoder()
        y_train = label_encoder.fit_transform(y_train_raw)
        unseen_test = set(y_test_raw.unique()) - set(label_encoder.classes_)
        if unseen_test:
            raise DatasetValidationError(
                status_code=400,
                message=(
                    f"Test split encountered unseen target class(es) {sorted(unseen_test)} not present "
                    "in training split. Increase dataset size or adjust test_size."
                ),
                error_code="INSUFFICIENT_CLASS_SAMPLES",
            )
        y_test = label_encoder.transform(y_test_raw)
        class_labels = [to_json_scalar(c) for c in label_encoder.classes_.tolist()]
    else:
        y_num = pd.to_numeric(y_raw, errors="coerce").astype("float64")
        X_train, X_test, y_train_s, y_test_s = train_test_split(
            X,
            y_num,
            test_size=request.test_size,
            random_state=request.random_state,
        )
        y_train = y_train_s.to_numpy(dtype="float64")
        y_test = y_test_s.to_numpy(dtype="float64")

    # Configure CV strictly on training split
    cv_splitter = None
    cv_folds_used: int | None = None
    cv_primary_metric = "f1_weighted" if task_type == "classification" else "r2"

    if request.enable_cv:
        if task_type == "classification":
            _, counts = np.unique(y_train, return_counts=True)
            max_possible_folds = min(int(counts.min()), int(len(X_train)))
            effective_folds = min(request.cv_folds, max_possible_folds)
            if effective_folds >= 2:
                cv_folds_used = effective_folds
                cv_splitter = StratifiedKFold(
                    n_splits=effective_folds,
                    shuffle=True,
                    random_state=request.random_state,
                )
            else:
                warnings.append(
                    "Cross-validation skipped: minimum class count in training split is fewer than 2."
                )
        else:
            # Ensure every regression CV validation fold has >= 2 samples so R^2 is well-defined
            effective_folds = min(request.cv_folds, int(len(X_train)) // 2)
            if effective_folds >= 2:
                cv_folds_used = effective_folds
                cv_splitter = KFold(
                    n_splits=effective_folds,
                    shuffle=True,
                    random_state=request.random_state,
                )
            else:
                warnings.append(
                    "Cross-validation skipped: insufficient training samples."
                )

    trained_pipelines: dict[str, Pipeline] = {}
    model_results: list[dict[str, Any]] = []

    for model_name in model_names:
        # Build fresh unfitted preprocessor & estimator per model so zero state leaks across runs
        preprocessor = build_preprocessor(
            numeric_features=numeric_features,
            categorical_features=categorical_features,
            numeric_imputation=request.numeric_imputation,
            categorical_imputation=request.categorical_imputation,
            scaling_strategy=request.scaling_strategy,
        )
        estimator = _create_estimator(model_name, request.random_state)
        pipeline = Pipeline(
            steps=[
                ("preprocessor", preprocessor),
                ("model", estimator),
            ]
        )

        cv_summary: dict[str, Any] = {
            "enabled": cv_splitter is not None,
            "folds": cv_folds_used,
            "metric": cv_primary_metric,
            "mean": None,
            "std": None,
            "scores": [],
        }

        if cv_splitter is not None:
            cv_scores = cross_val_score(
                pipeline,
                X_train,
                y_train,
                cv=cv_splitter,
                scoring=cv_primary_metric,
            )
            finite_scores = [
                round_or_none(s, 4) for s in cv_scores if np.isfinite(s)
            ]
            if finite_scores:
                cv_summary["scores"] = finite_scores
                cv_summary["mean"] = round_or_none(float(np.mean(finite_scores)), 4)
                cv_summary["std"] = round_or_none(float(np.std(finite_scores)), 4)

        # Fit strictly on X_train, y_train
        pipeline.fit(X_train, y_train)
        trained_pipelines[model_name] = pipeline

        # Evaluate strictly on held-out X_test, y_test
        y_pred = pipeline.predict(X_test)

        if task_type == "classification":
            metrics = _compute_classification_metrics(
                pipeline=pipeline,
                X_test=X_test,
                y_test=y_test,
                y_pred=y_pred,
                class_labels=class_labels,
            )
        else:
            metrics = _compute_regression_metrics(y_test=y_test, y_pred=y_pred)

        feature_importance = _extract_feature_importance(
            pipeline=pipeline,
            original_features=selected_features,
        )

        model_results.append(
            {
                "model_name": model_name,
                "task_type": task_type,
                "is_baseline_dummy": model_name.startswith("dummy_"),
                "metrics": metrics,
                "cross_validation": cv_summary,
                "feature_importance": feature_importance,
                "preprocessing": {
                    "numeric_features": numeric_features,
                    "categorical_features": categorical_features,
                    "numeric_imputation": request.numeric_imputation,
                    "categorical_imputation": request.categorical_imputation,
                    "scaling_strategy": request.scaling_strategy,
                },
            }
        )

    comparison = _compare_models(
        model_results=model_results,
        task_type=task_type,
        warnings=warnings,
    )

    experiment_report: dict[str, Any] = {
        "experiment_id": experiment_id,
        "dataset_id": dataset_id,
        "dataset_name": dataset_name,
        "source_kind": source_kind,
        "created_at": dt.datetime.now(dt.timezone.utc).isoformat(),
        "ml_engine_version": "0.5.0",
        "task_type": task_type,
        "task_detection_reason": task_reason,
        "target_column": request.target_column,
        "class_labels": class_labels if task_type == "classification" else None,
        "feature_columns": selected_features,
        "numeric_features": numeric_features,
        "categorical_features": categorical_features,
        "split_config": {
            "test_size": request.test_size,
            "random_state": request.random_state,
            "stratified": bool(can_stratify) if task_type == "classification" else False,
            "total_usable_rows": int(len(X)),
            "train_rows": int(len(X_train)),
            "test_rows": int(len(X_test)),
            "test_row_indices": [int(idx) for idx in X_test.index.tolist()],
        },
        "preprocessing_config": {
            "leakage_safe_fit_on_train_only": True,
            "numeric_imputation": request.numeric_imputation,
            "categorical_imputation": request.categorical_imputation,
            "scaling_strategy": request.scaling_strategy,
            "categorical_encoding": "OneHotEncoder(handle_unknown='ignore')",
        },
        "models": model_results,
        "comparison": comparison,
        "warnings_and_limitations": warnings,
    }
    return experiment_report, trained_pipelines


def _compute_classification_metrics(
    *,
    pipeline: Pipeline,
    X_test: pd.DataFrame,
    y_test: np.ndarray,
    y_pred: np.ndarray,
    class_labels: list[Any],
) -> dict[str, Any]:
    acc = round_or_none(accuracy_score(y_test, y_pred), 4)
    prec_w = round_or_none(precision_score(y_test, y_pred, average="weighted", zero_division=0), 4)
    rec_w = round_or_none(recall_score(y_test, y_pred, average="weighted", zero_division=0), 4)
    f1_w = round_or_none(f1_score(y_test, y_pred, average="weighted", zero_division=0), 4)
    prec_m = round_or_none(precision_score(y_test, y_pred, average="macro", zero_division=0), 4)
    rec_m = round_or_none(recall_score(y_test, y_pred, average="macro", zero_division=0), 4)
    f1_m = round_or_none(f1_score(y_test, y_pred, average="macro", zero_division=0), 4)

    roc_auc: float | None = None
    if len(class_labels) == 2 and len(np.unique(y_test)) == 2 and hasattr(pipeline, "predict_proba"):
        try:
            probs = pipeline.predict_proba(X_test)
            roc_auc = round_or_none(roc_auc_score(y_test, probs[:, 1]), 4)
        except Exception:
            roc_auc = None

    cm = confusion_matrix(y_test, y_pred, labels=list(range(len(class_labels))))
    return {
        "accuracy": acc,
        "precision_weighted": prec_w,
        "recall_weighted": rec_w,
        "f1_weighted": f1_w,
        "precision_macro": prec_m,
        "recall_macro": rec_m,
        "f1_macro": f1_m,
        "roc_auc": roc_auc,
        "confusion_matrix": {
            "labels": class_labels,
            "matrix": cm.tolist(),
        },
    }


def _compute_regression_metrics(*, y_test: np.ndarray, y_pred: np.ndarray) -> dict[str, Any]:
    mse = float(mean_squared_error(y_test, y_pred))
    rmse = math.sqrt(mse)
    mae = float(mean_absolute_error(y_test, y_pred))
    r2 = float(r2_score(y_test, y_pred)) if len(y_test) >= 2 and np.unique(y_test).size > 1 else None
    return {
        "r2": round_or_none(r2, 4),
        "rmse": round_or_none(rmse, 4),
        "mae": round_or_none(mae, 4),
        "mse": round_or_none(mse, 4),
    }


def _extract_feature_importance(
    *,
    pipeline: Pipeline,
    original_features: list[str],
) -> dict[str, Any]:
    preprocessor: ColumnTransformer = pipeline.named_steps["preprocessor"]
    estimator = pipeline.named_steps["model"]

    try:
        raw_names = [str(n) for n in preprocessor.get_feature_names_out()]
    except Exception:
        return {"supported": False, "method": None, "features": [], "by_original_feature": []}

    scores: np.ndarray | None = None
    method: str | None = None

    if hasattr(estimator, "feature_importances_"):
        scores = np.asarray(estimator.feature_importances_, dtype="float64")
        method = "tree_gini_or_variance_importance"
    elif hasattr(estimator, "coef_"):
        coef = np.asarray(estimator.coef_, dtype="float64")
        if coef.ndim == 2:
            raw_abs = np.mean(np.abs(coef), axis=0)
        else:
            raw_abs = np.abs(coef)
        total = float(np.sum(raw_abs))
        scores = raw_abs / total if total > 0 else np.zeros_like(raw_abs)
        method = "normalized_absolute_coefficients"

    if scores is None or len(scores) != len(raw_names):
        return {"supported": False, "method": None, "features": [], "by_original_feature": []}

    sorted_orig = sorted(original_features, key=len, reverse=True)
    transformed_items: list[dict[str, Any]] = []
    agg_map: dict[str, float] = {col: 0.0 for col in original_features}

    for raw_name, imp in zip(raw_names, scores.tolist()):
        clean_name = raw_name.removeprefix("num__").removeprefix("cat__")
        parent = next((col for col in sorted_orig if clean_name == col or clean_name.startswith(f"{col}_")), clean_name)
        imp_val = round_or_none(imp, 6) or 0.0
        transformed_items.append(
            {
                "transformed_feature": clean_name,
                "original_feature": parent,
                "importance": imp_val,
            }
        )
        if parent in agg_map:
            agg_map[parent] += imp_val

    transformed_items.sort(key=lambda item: item["importance"], reverse=True)
    aggregated = sorted(
        [
            {"feature": col, "importance": round_or_none(val, 6) or 0.0}
            for col, val in agg_map.items()
        ],
        key=lambda item: item["importance"],
        reverse=True,
    )

    return {
        "supported": True,
        "method": method,
        "features": transformed_items[:25],
        "by_original_feature": aggregated,
    }


def _compare_models(
    *,
    model_results: list[dict[str, Any]],
    task_type: str,
    warnings: list[str],
) -> dict[str, Any]:
    primary_metric = "f1_weighted" if task_type == "classification" else "r2"

    def sort_key(item: dict[str, Any]) -> tuple[float, float]:
        metrics = item["metrics"]
        if task_type == "classification":
            return (
                float(metrics.get("f1_weighted") or -1.0),
                float(metrics.get("accuracy") or -1.0),
            )
        r2_val = metrics.get("r2")
        rmse_val = metrics.get("rmse")
        return (
            float(r2_val if r2_val is not None else -1e9),
            -float(rmse_val if rmse_val is not None else 1e9),
        )

    ranked = sorted(model_results, key=sort_key, reverse=True)

    dummy_item = next((m for m in model_results if m["is_baseline_dummy"]), None)
    dummy_score = (
        dummy_item["metrics"].get(primary_metric)
        if dummy_item is not None
        else None
    )

    leaderboard: list[dict[str, Any]] = []
    for idx, item in enumerate(ranked, start=1):
        score = item["metrics"].get(primary_metric)
        beats_dummy: bool | None = None
        lift: float | None = None
        if not item["is_baseline_dummy"] and dummy_score is not None and score is not None:
            beats_dummy = bool(score > dummy_score)
            lift = round_or_none(float(score) - float(dummy_score), 4)

        leaderboard.append(
            {
                "rank": idx,
                "model_name": item["model_name"],
                "is_baseline_dummy": item["is_baseline_dummy"],
                "primary_metric": primary_metric,
                "primary_score": score,
                "cv_mean": item["cross_validation"].get("mean"),
                "cv_std": item["cross_validation"].get("std"),
                "beats_dummy_baseline": beats_dummy,
                "improvement_over_dummy": lift,
                "metrics": item["metrics"],
            }
        )

    best_entry = leaderboard[0] if leaderboard else None
    best_non_dummy = next((entry for entry in leaderboard if not entry["is_baseline_dummy"]), None)

    if best_non_dummy and best_non_dummy["beats_dummy_baseline"] is False:
        warnings.append(
            f"Best trained model '{best_non_dummy['model_name']}' ({primary_metric}="
            f"{best_non_dummy['primary_score']}) did not outperform the dummy baseline "
            f"({dummy_score}); features may lack predictive signal for '{primary_metric}'."
        )

    return {
        "primary_metric": primary_metric,
        "dummy_baseline_model": dummy_item["model_name"] if dummy_item else None,
        "dummy_baseline_score": dummy_score,
        "best_model_name": best_entry["model_name"] if best_entry else None,
        "best_model_score": best_entry["primary_score"] if best_entry else None,
        "best_non_dummy_model": best_non_dummy["model_name"] if best_non_dummy else None,
        "leaderboard": leaderboard,
    }
