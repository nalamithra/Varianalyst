"""Safe persistence for generated Phase 3 analysis reports."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from app.config import Settings
from app.data_engine.loader import load_dataframe_from_path
from app.data_engine.storage import get_dataset_file_path, load_dataset_record
from app.data_engine.validation import DatasetValidationError, validate_dataset_id
from app.analysis_engine.analyzer import run_dataset_analysis


def _safe_analysis_path(settings: Settings, dataset_id: str) -> Path:
    validate_dataset_id(dataset_id)
    settings.analysis_dir.mkdir(parents=True, exist_ok=True)
    resolved_dir = settings.analysis_dir.resolve()
    candidate = (resolved_dir / f"{dataset_id}.json").resolve()
    if candidate.parent != resolved_dir:
        raise DatasetValidationError(
            status_code=400,
            message="Invalid analysis storage path resolution.",
            error_code="INVALID_STORAGE_PATH",
        )
    return candidate


def save_analysis_report(settings: Settings, dataset_id: str, report: dict[str, Any]) -> None:
    """Persist computed analysis report to disk as JSON."""
    path = _safe_analysis_path(settings, dataset_id)
    path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")


def load_analysis_report(settings: Settings, dataset_id: str) -> dict[str, Any] | None:
    """Load an existing analysis report from disk, or return None if not yet generated."""
    path = _safe_analysis_path(settings, dataset_id)
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise DatasetValidationError(
            status_code=500,
            message="Stored analysis report could not be read.",
            error_code="ANALYSIS_READ_ERROR",
        ) from exc


def execute_and_store_analysis(
    settings: Settings,
    dataset_id: str,
    *,
    force_recompute: bool = True,
) -> dict[str, Any]:
    """Run autonomous analysis for an existing dataset (or return cached report)."""
    record = load_dataset_record(settings, dataset_id)
    profile = record["profile"]

    if not force_recompute:
        cached = load_analysis_report(settings, dataset_id)
        if cached is not None:
            return cached

    file_path = get_dataset_file_path(settings, dataset_id, profile["file_type"])
    df = load_dataframe_from_path(file_path, f".{profile['file_type']}")

    report = run_dataset_analysis(
        df,
        dataset_id=dataset_id,
        profile=profile,
        high_missing_threshold_pct=settings.high_missing_threshold_pct,
    )
    save_analysis_report(settings, dataset_id, report)
    return report
