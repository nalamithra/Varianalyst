"""FastAPI routes for Phase 6 Evidence Verification Engine."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query

from app.config import Settings, get_settings
from app.data_engine.storage import load_dataset_record
from app.verification.storage import (
    list_verification_history,
    load_latest_verification_report,
    load_verification_by_id,
    save_verification_report,
)
from app.verification.verifier import run_dataset_verification

router = APIRouter(prefix="/api/datasets", tags=["verification"])


@router.get("/{dataset_id}/verification")
def get_latest_verification(
    dataset_id: str,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Retrieve the latest verification report for a dataset."""
    load_dataset_record(settings, dataset_id)
    return load_latest_verification_report(settings, dataset_id)


@router.post("/{dataset_id}/verification/run")
def run_verification(
    dataset_id: str,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Run independent verification across Phase 2-5 artifacts and store the report."""
    report = run_dataset_verification(settings, dataset_id)
    save_verification_report(settings, report)
    return report


@router.get("/{dataset_id}/verification/history")
def get_verification_history(
    dataset_id: str,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """List verification run history for a dataset."""
    load_dataset_record(settings, dataset_id)
    history = list_verification_history(settings, dataset_id)
    return {
        "dataset_id": dataset_id,
        "count": len(history),
        "history": history,
    }


@router.get("/{dataset_id}/verification/evidence")
def get_verification_evidence(
    dataset_id: str,
    verification_id: str | None = Query(
        default=None,
        description="Optional verification ID; defaults to the latest verification report.",
    ),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Retrieve the structured evidence registry from a specific or latest verification run."""
    load_dataset_record(settings, dataset_id)
    report = (
        load_verification_by_id(settings, dataset_id, verification_id)
        if verification_id
        else load_latest_verification_report(settings, dataset_id)
    )
    evidence = report.get("evidence_registry", [])
    return {
        "dataset_id": dataset_id,
        "verification_id": report["verification_id"],
        "verification_timestamp": report["verification_timestamp"],
        "evidence_count": len(evidence),
        "evidence_registry": evidence,
    }


@router.get("/{dataset_id}/verification/{verification_id}")
def get_verification_by_id(
    dataset_id: str,
    verification_id: str,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Retrieve a specific verification report by verification ID."""
    load_dataset_record(settings, dataset_id)
    return load_verification_by_id(settings, dataset_id, verification_id)
