"""Safe persistence for ML experiments, fitted preprocessing pipelines, and models."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import joblib
import pandas as pd
from sklearn.pipeline import Pipeline

from app.cleaning_engine.storage import (
    get_prepared_dataset_path,
    load_prepared_dataframe,
    resolve_cleaning_report,
)
from app.config import Settings
from app.data_engine.loader import load_dataframe_from_path
from app.data_engine.storage import get_dataset_file_path, load_dataset_record
from app.data_engine.validation import DatasetValidationError, validate_dataset_id
from app.verification.hashing import compute_file_sha256


def _ensure_ml_dirs(settings: Settings) -> tuple[Path, Path]:
    exp_dir = (settings.ml_dir / "experiments").resolve()
    models_dir = (settings.ml_dir / "models").resolve()
    exp_dir.mkdir(parents=True, exist_ok=True)
    models_dir.mkdir(parents=True, exist_ok=True)
    return exp_dir, models_dir


def _safe_child_path(base_dir: Path, filename: str) -> Path:
    resolved_base = base_dir.resolve()
    candidate = (resolved_base / filename).resolve()
    if candidate.parent != resolved_base:
        raise DatasetValidationError(
            status_code=400,
            message="Invalid ML storage path resolution.",
            error_code="INVALID_STORAGE_PATH",
        )
    return candidate


def resolve_ml_source_dataframe(
    settings: Settings,
    dataset_id: str,
) -> tuple[pd.DataFrame, str, str]:
    """Load an uploaded or prepared dataset safely by ID without modifying originals.

    Returns:
        (dataframe, dataset_name, source_kind)
    """
    validate_dataset_id(dataset_id)

    # First check original uploaded datasets
    try:
        record = load_dataset_record(settings, dataset_id)
        profile = record["profile"]
        file_path = get_dataset_file_path(settings, dataset_id, profile["file_type"])
        df = load_dataframe_from_path(file_path, f".{profile['file_type']}")
        return df, profile["dataset_name"], "uploaded_dataset"
    except DatasetValidationError as exc:
        if exc.status_code != 404:
            raise

    # Fall back to prepared datasets from Phase 4
    try:
        cleaning_report = resolve_cleaning_report(settings, dataset_id, prepared_id=dataset_id)
        df = load_prepared_dataframe(settings, cleaning_report)
        return df, cleaning_report["prepared_dataset_name"], "prepared_dataset"
    except DatasetValidationError as exc:
        if exc.status_code != 404:
            raise

    raise DatasetValidationError(
        status_code=404,
        message=f"Dataset '{dataset_id}' was not found in uploaded or prepared storage.",
        error_code="DATASET_NOT_FOUND",
    )


def save_ml_experiment(
    settings: Settings,
    *,
    report: dict[str, Any],
    pipelines: dict[str, Pipeline],
) -> None:
    """Persist fitted scikit-learn pipelines (via joblib) and experiment JSON metadata."""
    exp_dir, models_dir = _ensure_ml_dirs(settings)
    experiment_id = validate_dataset_id(report["experiment_id"])
    dataset_id = validate_dataset_id(report["dataset_id"])

    saved_artifacts: list[str] = []
    artifact_hashes: dict[str, str] = {}
    for model_name, pipeline in pipelines.items():
        safe_model = "".join(ch for ch in model_name if ch.isalnum() or ch == "_")
        artifact_path = _safe_child_path(models_dir, f"{experiment_id}_{safe_model}.joblib")
        joblib.dump(pipeline, artifact_path)
        saved_artifacts.append(model_name)
        artifact_hashes[model_name] = compute_file_sha256(artifact_path)

    source_sha256: str | None = None
    try:
        if report.get("source_kind") == "prepared_dataset":
            prep_rep = resolve_cleaning_report(settings, dataset_id, prepared_id=dataset_id)
            prep_path = get_prepared_dataset_path(settings, prep_rep)
            source_sha256 = compute_file_sha256(prep_path)
        else:
            rec = load_dataset_record(settings, dataset_id)
            raw_path = get_dataset_file_path(settings, dataset_id, rec["profile"]["file_type"])
            source_sha256 = compute_file_sha256(raw_path)
    except Exception:
        source_sha256 = None

    report_with_artifacts = {
        **report,
        "saved_model_artifacts": saved_artifacts,
        "integrity": {
            "source_dataset_sha256": source_sha256,
            "artifact_hashes": artifact_hashes,
        },
    }

    exp_path = _safe_child_path(exp_dir, f"{experiment_id}.json")
    exp_path.write_text(
        json.dumps(report_with_artifacts, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    latest_path = _safe_child_path(exp_dir, f"latest_{dataset_id}.json")
    latest_path.write_text(
        json.dumps({"latest_experiment_id": experiment_id}, indent=2),
        encoding="utf-8",
    )


def load_ml_experiment(
    settings: Settings,
    dataset_id: str,
    *,
    experiment_id: str | None = None,
) -> dict[str, Any]:
    """Load a specific or latest ML experiment report for a dataset."""
    exp_dir, _ = _ensure_ml_dirs(settings)
    validated_dataset_id = validate_dataset_id(dataset_id)

    if experiment_id:
        target_exp_id = validate_dataset_id(experiment_id)
    else:
        latest_path = _safe_child_path(exp_dir, f"latest_{validated_dataset_id}.json")
        if not latest_path.exists():
            raise DatasetValidationError(
                status_code=404,
                message=f"No ML experiments found for dataset '{validated_dataset_id}'.",
                error_code="EXPERIMENT_NOT_FOUND",
            )
        pointer = json.loads(latest_path.read_text(encoding="utf-8"))
        target_exp_id = validate_dataset_id(pointer["latest_experiment_id"])

    exp_path = _safe_child_path(exp_dir, f"{target_exp_id}.json")
    if not exp_path.exists():
        raise DatasetValidationError(
            status_code=404,
            message=f"ML experiment '{target_exp_id}' was not found.",
            error_code="EXPERIMENT_NOT_FOUND",
        )

    data = json.loads(exp_path.read_text(encoding="utf-8"))
    if data.get("dataset_id") != validated_dataset_id:
        raise DatasetValidationError(
            status_code=404,
            message=f"ML experiment '{target_exp_id}' does not belong to dataset '{validated_dataset_id}'.",
            error_code="EXPERIMENT_NOT_FOUND",
        )
    return data


def list_ml_experiments_for_dataset(settings: Settings, dataset_id: str) -> list[dict[str, Any]]:
    """List saved ML experiments for a given dataset sorted newest first."""
    exp_dir, _ = _ensure_ml_dirs(settings)
    validated_dataset_id = validate_dataset_id(dataset_id)
    items: list[dict[str, Any]] = []

    for exp_file in exp_dir.glob("*.json"):
        if exp_file.name.startswith("latest_"):
            continue
        try:
            data = json.loads(exp_file.read_text(encoding="utf-8"))
            if data.get("dataset_id") != validated_dataset_id:
                continue
            items.append(
                {
                    "experiment_id": data["experiment_id"],
                    "dataset_id": data["dataset_id"],
                    "created_at": data["created_at"],
                    "task_type": data["task_type"],
                    "target_column": data["target_column"],
                    "best_model_name": data["comparison"].get("best_model_name"),
                    "best_model_score": data["comparison"].get("best_model_score"),
                    "primary_metric": data["comparison"].get("primary_metric"),
                    "models_count": len(data.get("models", [])),
                }
            )
        except (OSError, json.JSONDecodeError, KeyError, TypeError):
            continue

    items.sort(key=lambda item: item.get("created_at", ""), reverse=True)
    return items


def get_saved_model_artifact_path(
    settings: Settings,
    *,
    experiment_id: str,
    model_name: str,
) -> Path:
    """Resolve the saved joblib model bundle path safely."""
    _, models_dir = _ensure_ml_dirs(settings)
    validated_exp = validate_dataset_id(experiment_id)
    safe_model = "".join(ch for ch in model_name if ch.isalnum() or ch == "_")
    if not safe_model or safe_model != model_name:
        raise DatasetValidationError(
            status_code=400,
            message=f"Invalid model name '{model_name}'.",
            error_code="INVALID_MODEL_NAME",
        )
    artifact_path = _safe_child_path(models_dir, f"{validated_exp}_{safe_model}.joblib")
    if not artifact_path.exists():
        raise DatasetValidationError(
            status_code=404,
            message=f"Saved model artifact '{model_name}' for experiment '{validated_exp}' was not found.",
            error_code="MODEL_NOT_FOUND",
        )
    return artifact_path
