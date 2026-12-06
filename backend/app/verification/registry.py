"""Structured evidence registry linking verifiable claims to source artifacts."""

from __future__ import annotations

import hashlib
from typing import Any


def _make_evidence_id(seed: str) -> str:
    digest = hashlib.sha256(seed.encode("utf-8")).hexdigest()[:16]
    return f"ev_{digest}"


def build_evidence_registry(
    *,
    dataset_id: str,
    dataset_sha256: str | None,
    dataset_record: dict[str, Any],
    analysis_report: dict[str, Any] | None,
    cleaning_report: dict[str, Any] | None,
    ml_experiments: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Collect structured, traceable evidence records from stored Phase 2-5 artifacts."""
    records: list[dict[str, Any]] = []
    profile = dataset_record.get("profile", {})
    quality = dataset_record.get("quality", {})
    uploaded_at = profile.get("uploaded_at", "")
    prepared_id = cleaning_report.get("prepared_dataset_id") if cleaning_report else None

    # Phase 2 Quality Evidence
    for issue in quality.get("detected_issues", []):
        claim = issue.get("title", "Quality finding")
        records.append(
            {
                "evidence_id": _make_evidence_id(f"{dataset_id}:p2:{issue.get('id')}:{claim}"),
                "dataset_id": dataset_id,
                "prepared_dataset_id": None,
                "source_phase": "phase_2_quality",
                "operation": issue.get("category", "quality_audit"),
                "category": "quality",
                "claim": claim,
                "actual_value": issue.get("affected_count"),
                "supporting_parameters": {
                    "severity": issue.get("severity"),
                    "column": issue.get("column"),
                    "affected_percentage": issue.get("affected_percentage"),
                    "evidence_text": issue.get("evidence"),
                },
                "source_artifact_ref": f"dataset_metadata:{dataset_id}",
                "timestamp": uploaded_at,
                "dataset_fingerprint": dataset_sha256,
            }
        )

    # Phase 3 Analysis Evidence
    if analysis_report:
        gen_at = analysis_report.get("generated_at", "")
        for insight in analysis_report.get("automated_insights", []):
            records.append(
                {
                    "evidence_id": _make_evidence_id(
                        f"{dataset_id}:p3:{insight.get('id')}:{insight.get('method')}"
                    ),
                    "dataset_id": dataset_id,
                    "prepared_dataset_id": None,
                    "source_phase": "phase_3_analysis",
                    "operation": insight.get("method", "statistical_analysis"),
                    "category": insight.get("category", "statistical"),
                    "claim": insight.get("description", ""),
                    "actual_value": insight.get("calculated_values"),
                    "supporting_parameters": {
                        "columns": insight.get("columns", []),
                        "importance": insight.get("importance"),
                        "supporting_evidence": insight.get("supporting_evidence"),
                    },
                    "source_artifact_ref": f"analysis_report:{dataset_id}",
                    "timestamp": gen_at,
                    "dataset_fingerprint": dataset_sha256,
                }
            )

    # Phase 4 Cleaning Evidence
    if cleaning_report:
        clean_ts = cleaning_report.get("generated_at", "")
        prep_sha = cleaning_report.get("integrity", {}).get("prepared_dataset_sha256")
        for idx, step in enumerate(cleaning_report.get("transformation_history", []), start=1):
            op = str(step.get("operation", "cleaning_step"))
            records.append(
                {
                    "evidence_id": _make_evidence_id(
                        f"{dataset_id}:p4:{prepared_id}:{idx}:{op}"
                    ),
                    "dataset_id": dataset_id,
                    "prepared_dataset_id": prepared_id,
                    "source_phase": "phase_4_cleaning",
                    "operation": op,
                    "category": "cleaning_provenance",
                    "claim": f"Step {idx}: {op} executed on copy of original dataset",
                    "actual_value": {
                        "rows_before": cleaning_report.get("rows_before"),
                        "rows_after": cleaning_report.get("rows_after"),
                        "missing_values_before": cleaning_report.get("missing_values_before"),
                        "missing_values_after": cleaning_report.get("missing_values_after"),
                    },
                    "supporting_parameters": step,
                    "source_artifact_ref": f"cleaning_report:{prepared_id}",
                    "timestamp": clean_ts,
                    "dataset_fingerprint": prep_sha or dataset_sha256,
                }
            )

    # Phase 5 ML Evidence
    for exp in ml_experiments:
        exp_id = exp.get("experiment_id", "")
        exp_ts = exp.get("created_at", "")
        exp_sha = exp.get("integrity", {}).get("source_dataset_sha256") or dataset_sha256
        exp_prep_id = exp.get("dataset_id") if exp.get("source_kind") == "prepared_dataset" else None
        for model in exp.get("models", []):
            model_name = model.get("model_name", "unknown")
            records.append(
                {
                    "evidence_id": _make_evidence_id(
                        f"{dataset_id}:p5:{exp_id}:{model_name}"
                    ),
                    "dataset_id": dataset_id,
                    "prepared_dataset_id": exp_prep_id,
                    "source_phase": "phase_5_ml",
                    "operation": f"train_evaluate:{model_name}",
                    "category": "ml_metric",
                    "claim": (
                        f"{model_name} evaluated on held-out split "
                        f"({exp.get('split_config', {}).get('test_rows', 0)} test rows) "
                        f"for target '{exp.get('target_column')}'"
                    ),
                    "actual_value": model.get("metrics"),
                    "supporting_parameters": {
                        "task_type": exp.get("task_type"),
                        "split_config": exp.get("split_config"),
                        "cross_validation": model.get("cross_validation"),
                        "preprocessing": model.get("preprocessing"),
                    },
                    "source_artifact_ref": f"ml_experiment:{exp_id}:{model_name}",
                    "timestamp": exp_ts,
                    "dataset_fingerprint": exp_sha,
                }
            )

    return records
