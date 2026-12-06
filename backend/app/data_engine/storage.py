"""Safe file and metadata storage for uploaded datasets."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from app.config import Settings
from app.data_engine.validation import DatasetValidationError, validate_dataset_id


def ensure_storage_dirs(settings: Settings) -> None:
    """Create dataset and metadata storage directories if they do not exist."""
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    settings.metadata_dir.mkdir(parents=True, exist_ok=True)


def _safe_child_path(base_dir: Path, filename: str) -> Path:
    resolved_base = base_dir.resolve()
    candidate = (resolved_base / filename).resolve()
    if candidate.parent != resolved_base:
        raise DatasetValidationError(
            status_code=400,
            message="Invalid storage path resolution.",
            error_code="INVALID_STORAGE_PATH",
        )
    return candidate


def save_dataset_artifacts(
    settings: Settings,
    *,
    dataset_id: str,
    extension: str,
    raw_bytes: bytes,
    metadata_record: dict[str, Any],
) -> None:
    """Persist raw dataset bytes and precomputed profile/quality metadata safely."""
    validate_dataset_id(dataset_id)
    ensure_storage_dirs(settings)

    data_path = _safe_child_path(settings.upload_dir, f"{dataset_id}{extension}")
    meta_path = _safe_child_path(settings.metadata_dir, f"{dataset_id}.json")

    data_path.write_bytes(raw_bytes)
    meta_path.write_text(json.dumps(metadata_record, ensure_ascii=False, indent=2), encoding="utf-8")


def load_dataset_record(settings: Settings, dataset_id: str) -> dict[str, Any]:
    """Load persisted metadata record for a dataset ID."""
    validate_dataset_id(dataset_id)
    ensure_storage_dirs(settings)

    meta_path = _safe_child_path(settings.metadata_dir, f"{dataset_id}.json")
    if not meta_path.exists():
        raise DatasetValidationError(
            status_code=404,
            message=f"Dataset '{dataset_id}' was not found.",
            error_code="DATASET_NOT_FOUND",
        )

    try:
        return json.loads(meta_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise DatasetValidationError(
            status_code=500,
            message="Stored dataset metadata could not be read.",
            error_code="METADATA_READ_ERROR",
        ) from exc


def get_dataset_file_path(settings: Settings, dataset_id: str, file_type: str) -> Path:
    """Resolve the stored raw dataset file path without exposing it to clients."""
    validate_dataset_id(dataset_id)
    ext = f".{file_type.lstrip('.').lower()}"
    data_path = _safe_child_path(settings.upload_dir, f"{dataset_id}{ext}")
    if not data_path.exists():
        raise DatasetValidationError(
            status_code=404,
            message=f"Dataset file for '{dataset_id}' was not found.",
            error_code="DATASET_NOT_FOUND",
        )
    return data_path


def list_dataset_summaries(settings: Settings) -> list[dict[str, Any]]:
    """List recently uploaded dataset summaries sorted newest first."""
    ensure_storage_dirs(settings)
    summaries: list[dict[str, Any]] = []

    for meta_file in settings.metadata_dir.glob("*.json"):
        try:
            record = json.loads(meta_file.read_text(encoding="utf-8"))
            profile = record["profile"]
            quality = record["quality"]
            summaries.append(
                {
                    "dataset_id": profile["dataset_id"],
                    "dataset_name": profile["dataset_name"],
                    "file_type": profile["file_type"],
                    "file_size_bytes": profile["file_size_bytes"],
                    "uploaded_at": profile["uploaded_at"],
                    "row_count": profile["row_count"],
                    "column_count": profile["column_count"],
                    "total_missing_values": profile["total_missing_values"],
                    "total_missing_percentage": profile["total_missing_percentage"],
                    "duplicate_row_count": profile["duplicate_row_count"],
                    "quality_score": quality["summary"]["quality_score"],
                    "quality_status": quality["summary"]["status_label"],
                    "detected_issues_count": quality["summary"]["total_detected_issues"],
                }
            )
        except (OSError, json.JSONDecodeError, KeyError, TypeError):
            continue

    summaries.sort(key=lambda item: item.get("uploaded_at", ""), reverse=True)
    return summaries[: settings.recent_datasets_limit]
