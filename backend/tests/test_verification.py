"""Comprehensive automated tests for Phase 6 Evidence Verification Engine."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture(autouse=True)
def isolated_storage(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Isolate all Phase 2-6 storage directories per test."""
    monkeypatch.setenv("VARIANALYST_UPLOAD_DIR", str(tmp_path / "datasets"))
    monkeypatch.setenv("VARIANALYST_METADATA_DIR", str(tmp_path / "metadata"))
    monkeypatch.setenv("VARIANALYST_ANALYSIS_DIR", str(tmp_path / "analysis"))
    monkeypatch.setenv("VARIANALYST_PREPARED_DIR", str(tmp_path / "prepared"))
    monkeypatch.setenv("VARIANALYST_CLEANING_DIR", str(tmp_path / "cleaning"))
    monkeypatch.setenv("VARIANALYST_ML_DIR", str(tmp_path / "ml"))
    monkeypatch.setenv("VARIANALYST_VERIFICATION_DIR", str(tmp_path / "verification"))
    monkeypatch.setenv("VARIANALYST_MAX_UPLOAD_MB", "5")
    return tmp_path


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


def _upload_csv(client: TestClient, filename: str, csv_text: str) -> str:
    res = client.post(
        "/api/datasets/upload",
        files={"file": (filename, csv_text.encode("utf-8"), "text/csv")},
    )
    assert res.status_code == 201, res.text
    return res.json()["dataset_id"]


def _build_full_pipeline_dataset(client: TestClient) -> tuple[str, str, str]:
    lines = ["x,y,segment,label"]
    for i in range(1, 21):
        x = i * 2.0
        y = i * 4.0 + 1.0
        seg = "A" if i % 2 == 0 else "B"
        label = "Pos" if i > 10 else "Neg"
        if i == 3:
            lines.append(f"{x},,{seg},{label}")  # 1 missing value for Phase 4 imputation
        else:
            lines.append(f"{x},{y},{seg},{label}")
    # Add 1 duplicate row for Phase 4 deduplication
    lines.append("40.0,81.0,A,Pos")

    dataset_id = _upload_csv(client, "full_pipeline.csv", "\n".join(lines) + "\n")

    # Phase 3: Analysis
    an_res = client.post(f"/api/datasets/{dataset_id}/analysis/run")
    assert an_res.status_code == 200

    # Phase 4: Cleaning
    cl_res = client.post(
        f"/api/datasets/{dataset_id}/cleaning/run",
        json={
            "duplicates": {"remove_duplicates": True, "keep": "first"},
            "imputations": [{"column": "y", "strategy": "median"}],
            "numerical_scaling": [{"column": "x", "method": "minmax", "feature_range": [0.0, 1.0]}],
        },
    )
    assert cl_res.status_code == 200
    prepared_id = cl_res.json()["prepared_dataset_id"]

    # Phase 5: ML on prepared dataset
    ml_res = client.post(
        f"/api/datasets/{prepared_id}/ml/train",
        json={
            "target_column": "label",
            "feature_columns": ["x", "y", "segment"],
            "task_type": "classification",
            "cv_folds": 3,
        },
    )
    assert ml_res.status_code == 200
    exp_id = ml_res.json()["experiment_id"]
    return dataset_id, prepared_id, exp_id


def test_full_end_to_end_verification_passes_and_builds_evidence_registry(
    client: TestClient,
) -> None:
    dataset_id, prepared_id, exp_id = _build_full_pipeline_dataset(client)

    # Before verification runs, history is empty and GET /verification returns 404
    hist_before = client.get(f"/api/datasets/{dataset_id}/verification/history")
    assert hist_before.status_code == 200
    assert hist_before.json()["count"] == 0
    assert client.get(f"/api/datasets/{dataset_id}/verification").status_code == 404

    run_res = client.post(f"/api/datasets/{dataset_id}/verification/run")
    assert run_res.status_code == 200, run_res.text
    report = run_res.json()

    assert report["dataset_id"] == dataset_id
    assert report["overall_status"] == "PASS"
    assert report["failed_checks"] == 0
    assert report["warning_checks"] == 0
    assert report["passed_checks"] == report["total_checks"]
    assert report["passed_checks"] > 15

    # Verify lineage
    assert report["lineage"]["prepared_dataset_id"] == prepared_id
    assert exp_id in report["lineage"]["ml_experiments_verified"]
    assert report["lineage"]["original_sha256"]
    assert report["lineage"]["prepared_sha256"]

    # Verify evidence registry endpoint & structure
    ev_res = client.get(f"/api/datasets/{dataset_id}/verification/evidence")
    assert ev_res.status_code == 200
    ev_data = ev_res.json()
    assert ev_data["evidence_count"] == len(report["evidence_references"])
    assert ev_data["evidence_count"] > 0

    phases_present = {rec["source_phase"] for rec in ev_data["evidence_registry"]}
    assert "phase_3_analysis" in phases_present
    assert "phase_4_cleaning" in phases_present
    assert "phase_5_ml" in phases_present
    for rec in ev_data["evidence_registry"]:
        assert rec["evidence_id"].startswith("ev_")
        assert rec["source_artifact_ref"]
        assert "storage" not in rec["source_artifact_ref"].lower() or "dataset" in rec["source_artifact_ref"].lower()

    # Run a second verification to verify history & get-by-id
    run_res_2 = client.post(f"/api/datasets/{dataset_id}/verification/run")
    assert run_res_2.status_code == 200
    ver_id_2 = run_res_2.json()["verification_id"]

    hist_after = client.get(f"/api/datasets/{dataset_id}/verification/history").json()
    assert hist_after["count"] == 2
    assert hist_after["history"][0]["verification_id"] == ver_id_2

    latest = client.get(f"/api/datasets/{dataset_id}/verification").json()
    assert latest["verification_id"] == ver_id_2
    by_id = client.get(f"/api/datasets/{dataset_id}/verification/{report['verification_id']}").json()
    assert by_id["verification_id"] == report["verification_id"]


def test_missing_downstream_phases_produce_warning_never_pass(client: TestClient) -> None:
    dataset_id = _upload_csv(client, "only_p2.csv", "a,b\n1,2\n3,4\n5,6\n")

    res = client.post(f"/api/datasets/{dataset_id}/verification/run")
    assert res.status_code == 200
    report = res.json()

    assert report["overall_status"] == "WARNING"
    assert report["failed_checks"] == 0
    assert report["warning_checks"] >= 3  # Phase 3, 4, 5 missing


def test_incorrect_stored_statistical_values_detected_as_fail(
    client: TestClient,
    isolated_storage: Path,
) -> None:
    dataset_id = _upload_csv(client, "tamper_stat.csv", "x,y\n10,20\n20,40\n30,60\n40,80\n")
    assert client.post(f"/api/datasets/{dataset_id}/analysis/run").status_code == 200

    # Tamper with stored Phase 3 mean & Pearson r
    analysis_path = isolated_storage / "analysis" / f"{dataset_id}.json"
    analysis_data = json.loads(analysis_path.read_text(encoding="utf-8"))
    analysis_data["numerical_analysis"]["columns"][0]["mean"] = 999.0
    analysis_data["correlation_analysis"]["pairs"][0]["pearson_r"] = -0.5
    analysis_path.write_text(json.dumps(analysis_data), encoding="utf-8")

    ver_res = client.post(f"/api/datasets/{dataset_id}/verification/run")
    assert ver_res.status_code == 200
    report = ver_res.json()

    assert report["overall_status"] == "FAIL"
    assert report["failed_checks"] >= 2
    failed_metrics = {c["metric"] for c in report["detailed_checks"] if c["status"] == "FAIL"}
    assert "mean" in failed_metrics
    assert "pearson_r" in failed_metrics


def test_dataset_fingerprint_mismatch_and_corrupted_file_detected(
    client: TestClient,
    isolated_storage: Path,
) -> None:
    dataset_id = _upload_csv(client, "tamper_raw.csv", "x,y\n10,20\n20,40\n30,60\n")

    # 1. Modify raw CSV content -> hash mismatch FAIL
    raw_path = isolated_storage / "datasets" / f"{dataset_id}.csv"
    raw_path.write_text("x,y\n99,20\n20,40\n30,60\n", encoding="utf-8")

    res_hash = client.post(f"/api/datasets/{dataset_id}/verification/run").json()
    assert res_hash["overall_status"] == "FAIL"
    sha_check = next(c for c in res_hash["detailed_checks"] if c["check_id"] == "integrity_dataset_sha256")
    assert sha_check["status"] == "FAIL"

    # 2. Overwrite with corrupted binary bytes -> readability FAIL
    raw_path.write_bytes(b"\x00\xff\xfeCORRUPTED_BINARY_BYTES")
    res_corrupt = client.post(f"/api/datasets/{dataset_id}/verification/run").json()
    assert res_corrupt["overall_status"] == "FAIL"
    read_check = next(c for c in res_corrupt["detailed_checks"] if c["check_id"] == "integrity_dataset_readable")
    assert read_check["status"] == "FAIL"


def test_cleaning_provenance_tamper_detected(
    client: TestClient,
    isolated_storage: Path,
) -> None:
    dataset_id, prepared_id, _ = _build_full_pipeline_dataset(client)

    # Tamper with prepared CSV file on disk
    prep_path = isolated_storage / "prepared" / f"{prepared_id}.csv"
    prep_path.write_text("x,y,segment,label\n0.0,1.0,A,Pos\n", encoding="utf-8")

    report = client.post(f"/api/datasets/{dataset_id}/verification/run").json()
    assert report["overall_status"] == "FAIL"
    failed_ids = {c["check_id"] for c in report["detailed_checks"] if c["status"] == "FAIL"}
    assert "p4_prepared_sha256" in failed_ids
    assert "p4_after_rows_after" in failed_ids


def test_ml_artifact_tampering_and_metric_tampering_detected(
    client: TestClient,
    isolated_storage: Path,
) -> None:
    dataset_id, _, exp_id = _build_full_pipeline_dataset(client)

    # 1. Tamper with stored evaluation metric in experiment JSON
    exp_path = isolated_storage / "ml" / "experiments" / f"{exp_id}.json"
    exp_data = json.loads(exp_path.read_text(encoding="utf-8"))
    for m in exp_data["models"]:
        if m["model_name"] == "random_forest_classifier":
            m["metrics"]["accuracy"] = 0.01
    exp_path.write_text(json.dumps(exp_data), encoding="utf-8")

    rep1 = client.post(f"/api/datasets/{dataset_id}/verification/run").json()
    assert rep1["overall_status"] == "FAIL"
    assert any(
        c["status"] == "FAIL"
        and c["target"] == "random_forest_classifier"
        and c["metric"] == "accuracy"
        for c in rep1["detailed_checks"]
    )

    # 2. Tamper with joblib model artifact bytes -> hash & load check FAIL
    artifact_path = isolated_storage / "ml" / "models" / f"{exp_id}_dummy_classifier.joblib"
    artifact_path.write_bytes(b"corrupted-joblib-bytes")

    rep2 = client.post(f"/api/datasets/{dataset_id}/verification/run").json()
    assert rep2["overall_status"] == "FAIL"
    assert any(
        c["status"] == "FAIL" and c["check_id"] == f"p5_hash_{exp_id}_dummy_classifier"
        for c in rep2["detailed_checks"]
    )


def test_invalid_identifiers_for_verification_endpoints(client: TestClient) -> None:
    assert client.post("/api/datasets/bad-id/verification/run").status_code == 400
    assert client.get("/api/datasets/bad-id/verification").status_code == 400
    assert client.get("/api/datasets/bad-id/verification/history").status_code == 400
    assert client.get("/api/datasets/bad-id/verification/evidence").status_code == 400

    missing_id = "d" * 32
    assert client.post(f"/api/datasets/{missing_id}/verification/run").status_code == 404
    assert client.get(f"/api/datasets/{missing_id}/verification").status_code == 404
    assert client.get(f"/api/datasets/{missing_id}/verification/history").status_code == 404

    valid_id = _upload_csv(client, "valid.csv", "a,b\n1,2\n3,4\n")
    assert client.get(f"/api/datasets/{valid_id}/verification/bad-ver-id").status_code == 400
    assert client.get(f"/api/datasets/{valid_id}/verification/{'e' * 32}").status_code == 404
