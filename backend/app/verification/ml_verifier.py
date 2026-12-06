"""Independent verification for Phase 5 ML artifacts, split consistency, and holdout metrics."""

from __future__ import annotations

import math
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import (
    accuracy_score,
    f1_score,
    mean_absolute_error,
    mean_squared_error,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
)
from sklearn.pipeline import Pipeline

from app.config import Settings
from app.data_engine.validation import DatasetValidationError
from app.ml_engine.preprocessing import prepare_feature_matrix_and_schema
from app.ml_engine.storage import (
    get_saved_model_artifact_path,
    list_ml_experiments_for_dataset,
    load_ml_experiment,
    resolve_ml_source_dataframe,
)
from app.verification.hashing import compute_file_sha256
from app.verification.statistical_verifier import compare_numeric_with_tolerance


def verify_ml_experiments(
    settings: Settings,
    *,
    dataset_id: str,
    prepared_dataset_id: str | None = None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Independently verify saved Phase 5 ML models and recompute metrics on the held-out test split.

    Never trains a new model and never uses training rows as holdout evidence.
    """
    checks: list[dict[str, Any]] = []
    experiments: list[dict[str, Any]] = []

    candidate_ids = [dataset_id]
    if prepared_dataset_id and prepared_dataset_id != dataset_id:
        candidate_ids.append(prepared_dataset_id)

    for src_id in candidate_ids:
        try:
            summaries = list_ml_experiments_for_dataset(settings, src_id)
            for item in summaries:
                experiments.append(
                    load_ml_experiment(settings, src_id, experiment_id=item["experiment_id"])
                )
        except DatasetValidationError:
            continue

    if not experiments:
        checks.append(
            {
                "check_id": "p5_ml_presence",
                "phase": "phase_5_ml",
                "category": "ml_presence",
                "target": dataset_id,
                "metric": "experiment_exists",
                "expected_value": True,
                "recomputed_value": False,
                "difference": None,
                "tolerance": None,
                "status": "WARNING",
                "details": "No Phase 5 ML experiments found for this dataset; ML verification skipped.",
            }
        )
        return checks, []

    # Verify the latest experiment (or all collected experiments)
    for exp in experiments:
        exp_id = exp["experiment_id"]
        exp_source_id = exp["dataset_id"]
        task_type = exp["task_type"]
        target_col = exp["target_column"]
        feature_cols = exp["feature_columns"]
        split_config = exp.get("split_config", {})
        test_indices = split_config.get("test_row_indices")

        try:
            source_df, _, _ = resolve_ml_source_dataframe(settings, exp_source_id)
        except DatasetValidationError as exc:
            checks.append(
                {
                    "check_id": f"p5_source_{exp_id}",
                    "phase": "phase_5_ml",
                    "category": "ml_source",
                    "target": exp_id,
                    "metric": "source_dataset_readable",
                    "expected_value": True,
                    "recomputed_value": False,
                    "difference": None,
                    "tolerance": None,
                    "status": "FAIL",
                    "details": exc.message,
                }
            )
            continue

        # Reconstruct exact held-out test rows without fitting anything
        if not isinstance(test_indices, list) or len(test_indices) == 0:
            checks.append(
                {
                    "check_id": f"p5_holdout_{exp_id}",
                    "phase": "phase_5_ml",
                    "category": "ml_split_consistency",
                    "target": exp_id,
                    "metric": "test_row_indices_present",
                    "expected_value": True,
                    "recomputed_value": False,
                    "difference": None,
                    "tolerance": None,
                    "status": "WARNING",
                    "details": "Experiment metadata lacks persisted held-out test_row_indices; cannot verify metrics independently.",
                }
            )
            continue

        try:
            X_all, y_all, _, num_feats, cat_feats, _ = prepare_feature_matrix_and_schema(
                source_df,
                target_column=target_col,
                requested_features=feature_cols,
            )
            X_test = X_all.loc[test_indices]
            y_test_raw = y_all.loc[test_indices]
        except Exception as exc:
            checks.append(
                {
                    "check_id": f"p5_holdout_{exp_id}",
                    "phase": "phase_5_ml",
                    "category": "ml_split_consistency",
                    "target": exp_id,
                    "metric": "holdout_reconstructible",
                    "expected_value": split_config.get("test_rows"),
                    "recomputed_value": None,
                    "difference": None,
                    "tolerance": 0.0,
                    "status": "FAIL",
                    "details": f"Failed to reconstruct held-out test split: {exc}",
                }
            )
            continue

        split_count_status, diff, tol = compare_numeric_with_tolerance(
            split_config.get("test_rows"), int(len(X_test)), abs_tol=0.0, rel_tol=0.0
        )
        checks.append(
            {
                "check_id": f"p5_split_count_{exp_id}",
                "phase": "phase_5_ml",
                "category": "ml_split_consistency",
                "target": exp_id,
                "metric": "test_rows",
                "expected_value": split_config.get("test_rows"),
                "recomputed_value": int(len(X_test)),
                "difference": diff,
                "tolerance": tol,
                "status": split_count_status,
                "details": "Verified held-out test split row count matches experiment metadata.",
            }
        )

        # Prepare y_test matching Phase 5 encoding
        class_labels = exp.get("class_labels") or []
        if task_type == "classification":
            label_to_idx = {str(lbl): idx for idx, lbl in enumerate(class_labels)}
            try:
                y_test = np.array([label_to_idx[str(v)] for v in y_test_raw.tolist()], dtype="int64")
            except KeyError as exc:
                checks.append(
                    {
                        "check_id": f"p5_labels_{exp_id}",
                        "phase": "phase_5_ml",
                        "category": "ml_split_consistency",
                        "target": exp_id,
                        "metric": "class_labels_consistent",
                        "expected_value": class_labels,
                        "recomputed_value": None,
                        "difference": None,
                        "tolerance": None,
                        "status": "FAIL",
                        "details": f"Held-out label {exc} not present in recorded class_labels.",
                    }
                )
                continue
        else:
            y_test = pd.to_numeric(y_test_raw, errors="coerce").to_numpy(dtype="float64")

        artifact_hashes = exp.get("integrity", {}).get("artifact_hashes", {})

        for model_entry in exp.get("models", []):
            model_name = model_entry["model_name"]
            try:
                artifact_path = get_saved_model_artifact_path(
                    settings,
                    experiment_id=exp_id,
                    model_name=model_name,
                )
            except DatasetValidationError as exc:
                checks.append(
                    {
                        "check_id": f"p5_artifact_{exp_id}_{model_name}",
                        "phase": "phase_5_ml",
                        "category": "ml_artifact_integrity",
                        "target": f"{exp_id}:{model_name}",
                        "metric": "artifact_exists",
                        "expected_value": True,
                        "recomputed_value": False,
                        "difference": None,
                        "tolerance": None,
                        "status": "FAIL",
                        "details": exc.message,
                    }
                )
                continue

            # Artifact hash check
            actual_hash = compute_file_sha256(artifact_path)
            recorded_hash = artifact_hashes.get(model_name)
            if recorded_hash:
                hash_ok = actual_hash == recorded_hash
                checks.append(
                    {
                        "check_id": f"p5_hash_{exp_id}_{model_name}",
                        "phase": "phase_5_ml",
                        "category": "ml_artifact_integrity",
                        "target": f"{exp_id}:{model_name}",
                        "metric": "artifact_sha256",
                        "expected_value": recorded_hash,
                        "recomputed_value": actual_hash,
                        "difference": None,
                        "tolerance": None,
                        "status": "PASS" if hash_ok else "FAIL",
                        "details": (
                            f"Saved joblib artifact hash verified for '{model_name}'."
                            if hash_ok
                            else f"Saved joblib artifact hash mismatch for '{model_name}'."
                        ),
                    }
                )
            else:
                checks.append(
                    {
                        "check_id": f"p5_hash_{exp_id}_{model_name}",
                        "phase": "phase_5_ml",
                        "category": "ml_artifact_integrity",
                        "target": f"{exp_id}:{model_name}",
                        "metric": "artifact_sha256",
                        "expected_value": None,
                        "recomputed_value": actual_hash,
                        "difference": None,
                        "tolerance": None,
                        "status": "WARNING",
                        "details": f"No baseline SHA-256 recorded for '{model_name}'.",
                    }
                )

            # Safely load internal saved Pipeline (never arbitrary user files)
            try:
                loaded_pipeline = joblib.load(artifact_path)
                if not isinstance(loaded_pipeline, Pipeline) or "preprocessor" not in loaded_pipeline.named_steps:
                    raise ValueError("Loaded artifact is not a valid scikit-learn Pipeline.")
            except Exception as exc:
                checks.append(
                    {
                        "check_id": f"p5_load_{exp_id}_{model_name}",
                        "phase": "phase_5_ml",
                        "category": "ml_artifact_integrity",
                        "target": f"{exp_id}:{model_name}",
                        "metric": "pipeline_loadable",
                        "expected_value": True,
                        "recomputed_value": False,
                        "difference": None,
                        "tolerance": None,
                        "status": "FAIL",
                        "details": f"Failed to load saved model pipeline: {exc}",
                    }
                )
                continue

            # Verify preprocessing schema consistency
            preprocessor = loaded_pipeline.named_steps["preprocessor"]
            fitted_cols = list(getattr(preprocessor, "feature_names_in_", []))
            prep_match = fitted_cols == feature_cols and set(num_feats + cat_feats) == set(feature_cols)
            checks.append(
                {
                    "check_id": f"p5_prep_{exp_id}_{model_name}",
                    "phase": "phase_5_ml",
                    "category": "ml_preprocessing_consistency",
                    "target": f"{exp_id}:{model_name}",
                    "metric": "preprocessing_features_match",
                    "expected_value": feature_cols,
                    "recomputed_value": fitted_cols,
                    "difference": None,
                    "tolerance": None,
                    "status": "PASS" if prep_match else "FAIL",
                    "details": "Verified saved ColumnTransformer feature schema matches experiment metadata.",
                }
            )

            # Independently recompute evaluation metrics on held-out X_test ONLY
            y_pred = loaded_pipeline.predict(X_test)
            stored_metrics = model_entry.get("metrics", {})

            if task_type == "classification":
                rec_metrics: dict[str, float | None] = {
                    "accuracy": float(accuracy_score(y_test, y_pred)),
                    "precision_weighted": float(
                        precision_score(y_test, y_pred, average="weighted", zero_division=0)
                    ),
                    "recall_weighted": float(
                        recall_score(y_test, y_pred, average="weighted", zero_division=0)
                    ),
                    "f1_weighted": float(
                        f1_score(y_test, y_pred, average="weighted", zero_division=0)
                    ),
                }
                if len(class_labels) == 2 and len(np.unique(y_test)) == 2 and hasattr(loaded_pipeline, "predict_proba"):
                    probs = loaded_pipeline.predict_proba(X_test)
                    rec_metrics["roc_auc"] = float(roc_auc_score(y_test, probs[:, 1]))
            else:
                mse = float(mean_squared_error(y_test, y_pred))
                rec_metrics = {
                    "r2": float(r2_score(y_test, y_pred)) if len(y_test) >= 2 and np.unique(y_test).size > 1 else None,
                    "rmse": math.sqrt(mse),
                    "mae": float(mean_absolute_error(y_test, y_pred)),
                    "mse": mse,
                }

            for metric_name, rec_val in rec_metrics.items():
                expected_val = stored_metrics.get(metric_name)
                status, diff, tol = compare_numeric_with_tolerance(expected_val, rec_val)
                checks.append(
                    {
                        "check_id": f"p5_metric_{exp_id}_{model_name}_{metric_name}",
                        "phase": "phase_5_ml",
                        "category": "ml_metric_verification",
                        "target": f"{model_name}",
                        "metric": metric_name,
                        "expected_value": expected_val,
                        "recomputed_value": round(rec_val, 4) if rec_val is not None else None,
                        "difference": diff,
                        "tolerance": tol,
                        "status": status,
                        "details": f"Independent holdout test evaluation of '{metric_name}' using saved '{model_name}' pipeline.",
                    }
                )

            # Structural check on feature importance
            fi = model_entry.get("feature_importance", {})
            if fi.get("supported"):
                orig_items = fi.get("by_original_feature", [])
                fi_valid = (
                    len(orig_items) == len(feature_cols)
                    and all(
                        isinstance(item.get("importance"), (int, float))
                        and math.isfinite(float(item["importance"]))
                        and float(item["importance"]) >= 0.0
                        for item in orig_items
                    )
                )
                checks.append(
                    {
                        "check_id": f"p5_fi_{exp_id}_{model_name}",
                        "phase": "phase_5_ml",
                        "category": "ml_feature_importance",
                        "target": model_name,
                        "metric": "feature_importance_valid",
                        "expected_value": len(feature_cols),
                        "recomputed_value": len(orig_items),
                        "difference": None,
                        "tolerance": None,
                        "status": "PASS" if fi_valid else "FAIL",
                        "details": f"Verified feature importance structure for '{model_name}'.",
                    }
                )

    return checks, experiments
