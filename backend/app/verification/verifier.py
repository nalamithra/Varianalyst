"""Independent verification orchestrator for Varianalyst Phase 6."""

from __future__ import annotations

import datetime as dt
import uuid
from typing import Any

from app.analysis_engine.storage import load_analysis_report
from app.config import Settings
from app.data_engine.loader import load_dataframe_from_path
from app.data_engine.storage import get_dataset_file_path, load_dataset_record
from app.data_engine.validation import DatasetValidationError, validate_dataset_id
from app.verification.cleaning_verifier import verify_cleaning_provenance
from app.verification.hashing import compute_file_sha256
from app.verification.ml_verifier import verify_ml_experiments
from app.verification.registry import build_evidence_registry
from app.verification.statistical_verifier import verify_dataset_and_analysis_statistics


def run_dataset_verification(settings: Settings, dataset_id: str) -> dict[str, Any]:
    """Execute independent end-to-end verification across Phases 2, 3, 4, and 5."""
    validate_dataset_id(dataset_id)
    dataset_record = load_dataset_record(settings, dataset_id)
    profile = dataset_record["profile"]

    verification_id = uuid.uuid4().hex
    timestamp = dt.datetime.now(dt.timezone.utc).isoformat()
    checks: list[dict[str, Any]] = []
    limitations_and_warnings: list[str] = [
        (
            "SHA-256 fingerprints verify file content integrity against modification since ingestion; "
            "a matching hash alone does not prove analytical correctness, which is independently checked below."
        )
    ]

    # 1. Dataset Integrity & Raw Readability
    recorded_sha256 = dataset_record.get("integrity", {}).get("sha256")
    current_raw_sha256: str | None = None
    raw_df = None

    try:
        raw_path = get_dataset_file_path(settings, dataset_id, profile["file_type"])
        current_raw_sha256 = compute_file_sha256(raw_path)

        if recorded_sha256:
            hash_matches = current_raw_sha256 == recorded_sha256
            checks.append(
                {
                    "check_id": "integrity_dataset_sha256",
                    "phase": "phase_2_integrity",
                    "category": "data_integrity",
                    "target": dataset_id,
                    "metric": "dataset_sha256",
                    "expected_value": recorded_sha256,
                    "recomputed_value": current_raw_sha256,
                    "difference": None,
                    "tolerance": None,
                    "status": "PASS" if hash_matches else "FAIL",
                    "details": (
                        "Uploaded dataset SHA-256 matches original ingestion fingerprint."
                        if hash_matches
                        else "Uploaded dataset SHA-256 fingerprint mismatch detected (file altered or corrupted)."
                    ),
                }
            )
        else:
            checks.append(
                {
                    "check_id": "integrity_dataset_sha256",
                    "phase": "phase_2_integrity",
                    "category": "data_integrity",
                    "target": dataset_id,
                    "metric": "dataset_sha256",
                    "expected_value": None,
                    "recomputed_value": current_raw_sha256,
                    "difference": None,
                    "tolerance": None,
                    "status": "WARNING",
                    "details": "Upload metadata predates SHA-256 fingerprinting; computed current hash only.",
                }
            )

        raw_df = load_dataframe_from_path(raw_path, f".{profile['file_type']}")
        checks.append(
            {
                "check_id": "integrity_dataset_readable",
                "phase": "phase_2_integrity",
                "category": "data_integrity",
                "target": dataset_id,
                "metric": "dataset_readable",
                "expected_value": True,
                "recomputed_value": True,
                "difference": None,
                "tolerance": None,
                "status": "PASS",
                "details": "Stored raw dataset parsed cleanly without corruption.",
            }
        )
    except DatasetValidationError as exc:
        checks.append(
            {
                "check_id": "integrity_dataset_readable",
                "phase": "phase_2_integrity",
                "category": "data_integrity",
                "target": dataset_id,
                "metric": "dataset_readable",
                "expected_value": True,
                "recomputed_value": False,
                "difference": None,
                "tolerance": None,
                "status": "FAIL",
                "details": f"Stored raw dataset failed integrity/readability check: {exc.message}",
            }
        )

    # 2. Load Phase 3 Analysis Report & Run Independent Statistical Verification
    analysis_report: dict[str, Any] | None = None
    analysis_read_failed = False
    try:
        analysis_report = load_analysis_report(settings, dataset_id)
    except DatasetValidationError as exc:
        analysis_read_failed = True
        checks.append(
            {
                "check_id": "p3_analysis_readable",
                "phase": "phase_3_analysis",
                "category": "statistical_presence",
                "target": dataset_id,
                "metric": "analysis_report_readable",
                "expected_value": True,
                "recomputed_value": False,
                "difference": None,
                "tolerance": None,
                "status": "FAIL",
                "details": exc.message,
            }
        )

    if raw_df is not None and not analysis_read_failed:
        checks.extend(
            verify_dataset_and_analysis_statistics(
                raw_df,
                profile=profile,
                analysis_report=analysis_report,
            )
        )
    elif raw_df is None:
        checks.append(
            {
                "check_id": "p3_statistical_skipped",
                "phase": "phase_3_analysis",
                "category": "statistical_presence",
                "target": dataset_id,
                "metric": "statistical_recomputation",
                "expected_value": True,
                "recomputed_value": False,
                "difference": None,
                "tolerance": None,
                "status": "FAIL",
                "details": "Independent statistical verification could not run because raw dataset is unreadable.",
            }
        )

    # 3. Phase 4 Cleaning Verification
    cleaning_checks, cleaning_report = verify_cleaning_provenance(
        settings,
        dataset_id=dataset_id,
        raw_df=raw_df,
        current_raw_sha256=current_raw_sha256,
    )
    checks.extend(cleaning_checks)

    # 4. Phase 5 ML Verification
    prepared_id = cleaning_report.get("prepared_dataset_id") if cleaning_report else None
    ml_checks, ml_experiments = verify_ml_experiments(
        settings,
        dataset_id=dataset_id,
        prepared_dataset_id=prepared_id,
    )
    checks.extend(ml_checks)

    # 5. Build Structured Evidence Registry
    evidence_records = build_evidence_registry(
        dataset_id=dataset_id,
        dataset_sha256=current_raw_sha256 or recorded_sha256,
        dataset_record=dataset_record,
        analysis_report=analysis_report,
        cleaning_report=cleaning_report,
        ml_experiments=ml_experiments,
    )

    if not evidence_records:
        limitations_and_warnings.append(
            "No downstream quality issues, analysis insights, cleaning steps, or ML evaluations were recorded in the evidence registry."
        )

    # Aggregate status counts
    passed_checks = sum(1 for c in checks if c["status"] == "PASS")
    warning_checks = sum(1 for c in checks if c["status"] == "WARNING")
    failed_checks = sum(1 for c in checks if c["status"] == "FAIL")
    total_checks = len(checks)

    if failed_checks > 0:
        overall_status = "FAIL"
    elif warning_checks > 0 or passed_checks == 0:
        overall_status = "WARNING"
        limitations_and_warnings.append(
            "Verification completed with WARNING status because one or more optional phases or baseline fingerprints were missing."
        )
    else:
        overall_status = "PASS"

    lineage = {
        "original_dataset_id": dataset_id,
        "original_dataset_name": profile.get("dataset_name"),
        "original_sha256": current_raw_sha256 or recorded_sha256,
        "analysis_verified": analysis_report is not None and not analysis_read_failed,
        "prepared_dataset_id": prepared_id,
        "prepared_sha256": (
            cleaning_report.get("integrity", {}).get("prepared_dataset_sha256")
            if cleaning_report
            else None
        ),
        "ml_experiments_verified": [exp["experiment_id"] for exp in ml_experiments],
    }

    return {
        "verification_id": verification_id,
        "dataset_id": dataset_id,
        "dataset_name": profile.get("dataset_name"),
        "verification_timestamp": timestamp,
        "overall_status": overall_status,
        "total_checks": total_checks,
        "passed_checks": passed_checks,
        "warning_checks": warning_checks,
        "failed_checks": failed_checks,
        "lineage": lineage,
        "detailed_checks": checks,
        "evidence_references": [rec["evidence_id"] for rec in evidence_records],
        "evidence_registry": evidence_records,
        "limitations_and_warnings": limitations_and_warnings,
    }
