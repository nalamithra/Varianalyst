"""Safe persistence for Phase 6 verification reports, history, and evidence."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from app.config import Settings
from app.data_engine.validation import DatasetValidationError, validate_dataset_id


def _ensure_verification_dir(settings: Settings) -> Path:
    ver_dir = settings.verification_dir.resolve()
    ver_dir.mkdir(parents=True, exist_ok=True)
    return ver_dir


def _safe_child_path(base_dir: Path, filename: str) -> Path:
    resolved_base = base_dir.resolve()
    candidate = (resolved_base / filename).resolve()
    if candidate.parent != resolved_base:
        raise DatasetValidationError(
            status_code=400,
            message="Invalid verification storage path resolution.",
            error_code="INVALID_STORAGE_PATH",
        )
    return candidate


def save_verification_report(settings: Settings, report: dict[str, Any]) -> None:
    """Persist a Phase 6 verification report and update latest pointer for dataset."""
    ver_dir = _ensure_verification_dir(settings)
    verification_id = validate_dataset_id(report["verification_id"])
    dataset_id = validate_dataset_id(report["dataset_id"])

    report_path = _safe_child_path(ver_dir, f"{verification_id}.json")
    latest_path = _safe_child_path(ver_dir, f"latest_{dataset_id}.json")

    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    latest_path.write_text(
        json.dumps({"latest_verification_id": verification_id}, indent=2),
        encoding="utf-8",
    )


def load_latest_verification_report(settings: Settings, dataset_id: str) -> dict[str, Any]:
    """Load the latest verification report for a dataset."""
    ver_dir = _ensure_verification_dir(settings)
    validated_dataset_id = validate_dataset_id(dataset_id)

    latest_path = _safe_child_path(ver_dir, f"latest_{validated_dataset_id}.json")
    if not latest_path.exists():
        raise DatasetValidationError(
            status_code=404,
            message=f"No verification report found for dataset '{validated_dataset_id}'. Run verification first.",
            error_code="VERIFICATION_NOT_FOUND",
        )

    pointer = json.loads(latest_path.read_text(encoding="utf-8"))
    verification_id = validate_dataset_id(pointer["latest_verification_id"])
    return load_verification_by_id(settings, validated_dataset_id, verification_id)


def load_verification_by_id(
    settings: Settings,
    dataset_id: str,
    verification_id: str,
) -> dict[str, Any]:
    """Load a specific verification report ensuring it belongs to dataset_id."""
    ver_dir = _ensure_verification_dir(settings)
    validated_dataset_id = validate_dataset_id(dataset_id)
    validated_ver_id = validate_dataset_id(verification_id)

    report_path = _safe_child_path(ver_dir, f"{validated_ver_id}.json")
    if not report_path.exists():
        raise DatasetValidationError(
            status_code=404,
            message=f"Verification report '{validated_ver_id}' was not found.",
            error_code="VERIFICATION_NOT_FOUND",
        )

    data = json.loads(report_path.read_text(encoding="utf-8"))
    if data.get("dataset_id") != validated_dataset_id:
        raise DatasetValidationError(
            status_code=404,
            message=f"Verification report '{validated_ver_id}' does not belong to dataset '{validated_dataset_id}'.",
            error_code="VERIFICATION_NOT_FOUND",
        )
    return data


def list_verification_history(settings: Settings, dataset_id: str) -> list[dict[str, Any]]:
    """List past verification runs for a dataset sorted newest first."""
    ver_dir = _ensure_verification_dir(settings)
    validated_dataset_id = validate_dataset_id(dataset_id)
    history: list[dict[str, Any]] = []

    for file_path in ver_dir.glob("*.json"):
        if file_path.name.startswith("latest_"):
            continue
        try:
            data = json.loads(file_path.read_text(encoding="utf-8"))
            if data.get("dataset_id") != validated_dataset_id:
                continue
            history.append(
                {
                    "verification_id": data["verification_id"],
                    "dataset_id": data["dataset_id"],
                    "verification_timestamp": data["verification_timestamp"],
                    "overall_status": data["overall_status"],
                    "total_checks": data["total_checks"],
                    "passed_checks": data["passed_checks"],
                    "warning_checks": data["warning_checks"],
                    "failed_checks": data["failed_checks"],
                    "evidence_count": len(data.get("evidence_references", [])),
                }
            )
        except (OSError, json.JSONDecodeError, KeyError, TypeError):
            continue

    history.sort(key=lambda item: item.get("verification_timestamp", ""), reverse=True)
    return history
