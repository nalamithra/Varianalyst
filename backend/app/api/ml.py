"""FastAPI routes for Phase 5 Machine Learning recommendations, training, evaluation, and model retrieval."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends, Query
from fastapi.responses import FileResponse

from app.config import Settings, get_settings
from app.data_engine.validation import DatasetValidationError
from app.ml_engine.problem_detector import generate_ml_recommendations
from app.ml_engine.schemas import MLTrainRequest
from app.ml_engine.storage import (
    get_saved_model_artifact_path,
    list_ml_experiments_for_dataset,
    load_ml_experiment,
    resolve_ml_source_dataframe,
    save_ml_experiment,
)
from app.ml_engine.trainer import train_and_evaluate_experiment

router = APIRouter(prefix="/api/datasets", tags=["machine-learning"])


@router.get("/{dataset_id}/ml/recommendations")
def get_ml_recommendations(
    dataset_id: str,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Detect candidate ML problems (classification/regression), targets, and usable features."""
    df, dataset_name, source_kind = resolve_ml_source_dataframe(settings, dataset_id)
    recs = generate_ml_recommendations(
        df,
        dataset_id=dataset_id,
        dataset_name=dataset_name,
    )
    recs["source_kind"] = source_kind
    return recs


@router.post("/{dataset_id}/ml/train")
def train_ml_models(
    dataset_id: str,
    payload: MLTrainRequest,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Train, cross-validate, evaluate, and compare leakage-safe baseline ML models."""
    source_df, dataset_name, source_kind = resolve_ml_source_dataframe(settings, dataset_id)
    experiment_id = uuid.uuid4().hex

    report, pipelines = train_and_evaluate_experiment(
        source_df,
        payload,
        dataset_id=dataset_id,
        dataset_name=dataset_name,
        experiment_id=experiment_id,
        source_kind=source_kind,
    )

    save_ml_experiment(settings, report=report, pipelines=pipelines)
    return {
        **report,
        "saved_model_artifacts": list(pipelines.keys()),
    }


@router.get("/{dataset_id}/ml/experiments")
def list_ml_experiments(
    dataset_id: str,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """List saved ML experiments for a dataset."""
    # Ensure dataset exists before listing
    resolve_ml_source_dataframe(settings, dataset_id)
    experiments = list_ml_experiments_for_dataset(settings, dataset_id)
    return {
        "dataset_id": dataset_id,
        "experiments_count": len(experiments),
        "experiments": experiments,
    }


@router.get("/{dataset_id}/ml/evaluation")
def get_ml_evaluation(
    dataset_id: str,
    experiment_id: str | None = Query(default=None, description="Specific experiment ID."),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Retrieve complete ML evaluation metrics, split config, and feature importances."""
    return load_ml_experiment(settings, dataset_id, experiment_id=experiment_id)


@router.get("/{dataset_id}/ml/comparison")
def get_ml_comparison(
    dataset_id: str,
    experiment_id: str | None = Query(default=None, description="Specific experiment ID."),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Retrieve ranked model performance comparison and dummy baseline lift."""
    exp = load_ml_experiment(settings, dataset_id, experiment_id=experiment_id)
    return {
        "experiment_id": exp["experiment_id"],
        "dataset_id": exp["dataset_id"],
        "dataset_name": exp["dataset_name"],
        "task_type": exp["task_type"],
        "target_column": exp["target_column"],
        "comparison": exp["comparison"],
        "warnings_and_limitations": exp["warnings_and_limitations"],
    }


@router.get("/{dataset_id}/ml/models/{model_name}")
def get_saved_ml_model(
    dataset_id: str,
    model_name: str,
    experiment_id: str | None = Query(default=None, description="Specific experiment ID."),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Retrieve metadata, evaluation metrics, and artifact availability for a trained model."""
    exp = load_ml_experiment(settings, dataset_id, experiment_id=experiment_id)
    model_entry = next(
        (m for m in exp.get("models", []) if m["model_name"] == model_name),
        None,
    )
    if model_entry is None:
        raise DatasetValidationError(
            status_code=404,
            message=f"Model '{model_name}' was not found in experiment '{exp['experiment_id']}'.",
            error_code="MODEL_NOT_FOUND",
        )

    # Verify serialized artifact exists without exposing server filesystem path
    get_saved_model_artifact_path(
        settings,
        experiment_id=exp["experiment_id"],
        model_name=model_name,
    )

    return {
        "experiment_id": exp["experiment_id"],
        "dataset_id": exp["dataset_id"],
        "dataset_name": exp["dataset_name"],
        "created_at": exp["created_at"],
        "target_column": exp["target_column"],
        "feature_columns": exp["feature_columns"],
        "split_config": exp["split_config"],
        "preprocessing_config": exp["preprocessing_config"],
        "artifact_saved": True,
        "artifact_format": "joblib_sklearn_pipeline",
        **model_entry,
    }


@router.get("/{dataset_id}/ml/models/{model_name}/download")
def download_saved_ml_model(
    dataset_id: str,
    model_name: str,
    experiment_id: str | None = Query(default=None, description="Specific experiment ID."),
    settings: Settings = Depends(get_settings),
) -> FileResponse:
    """Download the serialized scikit-learn Pipeline (.joblib) for a trained model."""
    exp = load_ml_experiment(settings, dataset_id, experiment_id=experiment_id)
    artifact_path = get_saved_model_artifact_path(
        settings,
        experiment_id=exp["experiment_id"],
        model_name=model_name,
    )
    return FileResponse(
        path=artifact_path,
        media_type="application/octet-stream",
        filename=f"{exp['experiment_id']}_{model_name}.joblib",
    )
