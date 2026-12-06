"""Separate storage for prepared datasets and cleaning reports."""

from __future__ import annotations

import io
import json
from pathlib import Path
from typing import Any

import pandas as pd

from app.config import Settings
from app.data_engine.loader import load_dataframe_from_path
from app.data_engine.storage import get_dataset_file_path, load_dataset_record
from app.data_engine.validation import DatasetValidationError, validate_dataset_id
from app.verification.hashing import compute_file_sha256


def _ensure_cleaning_dirs(settings: Settings) -> None:
    settings.prepared_dir.mkdir(parents=True, exist_ok=True)
    settings.cleaning_dir.mkdir(parents=True, exist_ok=True)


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


def save_prepared_dataset_and_report(
    settings: Settings,
    *,
    prepared_df: pd.DataFrame,
    report: dict[str, Any],
) -> None:
    """Persist prepared dataset file and cleaning report without modifying originals."""
    _ensure_cleaning_dirs(settings)
    original_id = validate_dataset_id(report["original_dataset_id"])
    prepared_id = validate_dataset_id(report["prepared_dataset_id"])
    output_format = report["output_format"]
    ext = f".{output_format}"

    prepared_path = _safe_child_path(settings.prepared_dir, f"{prepared_id}{ext}")
    report_path = _safe_child_path(settings.cleaning_dir, f"{prepared_id}.json")
    latest_link_path = _safe_child_path(settings.cleaning_dir, f"latest_{original_id}.json")

    if output_format == "csv":
        prepared_df.to_csv(prepared_path, index=False, encoding="utf-8")
    elif output_format == "xlsx":
        buf = io.BytesIO()
        with pd.ExcelWriter(buf, engine="openpyxl") as writer:
            prepared_df.to_excel(writer, index=False, sheet_name="PreparedData")
        prepared_path.write_bytes(buf.getvalue())
    else:
        raise DatasetValidationError(
            status_code=400,
            message=f"Unsupported output format '{output_format}'.",
            error_code="UNSUPPORTED_OUTPUT_FORMAT",
        )

    prepared_sha256 = compute_file_sha256(prepared_path)
    original_sha256: str | None = None
    try:
        orig_record = load_dataset_record(settings, original_id)
        orig_path = get_dataset_file_path(settings, original_id, orig_record["profile"]["file_type"])
        original_sha256 = compute_file_sha256(orig_path)
    except Exception:
        original_sha256 = None

    report_with_integrity = {
        **report,
        "integrity": {
            "original_dataset_sha256": original_sha256,
            "prepared_dataset_sha256": prepared_sha256,
        },
    }

    report_json = json.dumps(report_with_integrity, ensure_ascii=False, indent=2)
    report_path.write_text(report_json, encoding="utf-8")
    latest_link_path.write_text(
        json.dumps({"latest_prepared_dataset_id": prepared_id}, indent=2),
        encoding="utf-8",
    )


def resolve_cleaning_report(
    settings: Settings,
    dataset_or_prepared_id: str,
    *,
    prepared_id: str | None = None,
) -> dict[str, Any]:
    """Load a cleaning report by either prepared_dataset_id or original_dataset_id."""
    _ensure_cleaning_dirs(settings)
    target_id = validate_dataset_id(prepared_id if prepared_id else dataset_or_prepared_id)

    direct_report = _safe_child_path(settings.cleaning_dir, f"{target_id}.json")
    if direct_report.exists():
        return json.loads(direct_report.read_text(encoding="utf-8"))

    if not prepared_id:
        latest_pointer = _safe_child_path(settings.cleaning_dir, f"latest_{target_id}.json")
        if latest_pointer.exists():
            pointer_data = json.loads(latest_pointer.read_text(encoding="utf-8"))
            resolved_prepared_id = validate_dataset_id(pointer_data["latest_prepared_dataset_id"])
            resolved_report = _safe_child_path(settings.cleaning_dir, f"{resolved_prepared_id}.json")
            if resolved_report.exists():
                return json.loads(resolved_report.read_text(encoding="utf-8"))

    raise DatasetValidationError(
        status_code=404,
        message=f"No cleaning report found for dataset '{target_id}'. Run the cleaning pipeline first.",
        error_code="CLEANING_REPORT_NOT_FOUND",
    )


def get_prepared_dataset_path(settings: Settings, report: dict[str, Any]) -> Path:
    """Resolve the stored prepared dataset file path safely."""
    prepared_id = validate_dataset_id(report["prepared_dataset_id"])
    ext = f".{report['output_format']}"
    prepared_path = _safe_child_path(settings.prepared_dir, f"{prepared_id}{ext}")
    if not prepared_path.exists():
        raise DatasetValidationError(
            status_code=404,
            message=f"Prepared dataset file for '{prepared_id}' was not found.",
            error_code="PREPARED_DATASET_NOT_FOUND",
        )
    return prepared_path


def load_prepared_dataframe(settings: Settings, report: dict[str, Any]) -> pd.DataFrame:
    """Load the prepared dataset file into a DataFrame."""
    prepared_path = get_prepared_dataset_path(settings, report)
    return load_dataframe_from_path(prepared_path, f".{report['output_format']}")
