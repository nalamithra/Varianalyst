"""Phase 9 comprehensive end-to-end, data reliability, edge-case, and security tests."""

from __future__ import annotations

import hashlib
import io
from pathlib import Path

import joblib
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.config import Settings, get_settings
from app.main import app


def _make_settings(tmp_path: Path, max_upload_mb: float = 25.0) -> Settings:
    return Settings(
        max_upload_mb=max_upload_mb,
        upload_dir=(tmp_path / "datasets").resolve(),
        metadata_dir=(tmp_path / "metadata").resolve(),
        analysis_dir=(tmp_path / "analysis").resolve(),
        prepared_dir=(tmp_path / "prepared").resolve(),
        cleaning_dir=(tmp_path / "cleaning").resolve(),
        ml_dir=(tmp_path / "ml").resolve(),
        verification_dir=(tmp_path / "verification").resolve(),
        agent_dir=(tmp_path / "agents").resolve(),
    )


@pytest.fixture()
def isolated_client(tmp_path: Path):
    test_settings = _make_settings(tmp_path)
    app.dependency_overrides[get_settings] = lambda: test_settings
    try:
        with TestClient(app) as client:
            yield client, test_settings
    finally:
        app.dependency_overrides.clear()


def _sample_messy_csv() -> bytes:
    rows = ["age,income,segment,risk_label"]
    for i in range(40):
        seg = " High " if i % 2 == 0 else "low"
        label = 1 if (i % 2 == 0 and i > 10) or i % 5 == 0 else 0
        age = "" if i in (3, 17) else str(22 + (i % 35))
        income = str(35000 + i * 1200)
        rows.append(f"{age},{income},{seg},{label}")
    # Add exact duplicate rows and an extreme outlier
    rows.append("25,42000,low,0")
    rows.append("25,42000,low,0")
    rows.append("29,950000, High ,1")
    return ("\n".join(rows) + "\n").encode("utf-8")


def test_complete_end_to_end_pipeline_and_data_reliability(isolated_client, tmp_path: Path) -> None:
    """Validate Phases 2->3->4->5->6->7 workflow, immutability, reproducibility, and workspace summary."""
    client, settings = isolated_client
    raw_bytes = _sample_messy_csv()
    expected_raw_sha = hashlib.sha256(raw_bytes).hexdigest()

    # 1. Phase 2 Upload (also test filename path traversal sanitization)
    up_res = client.post(
        "/api/datasets/upload",
        files={"file": ("../../../nested/messy_customers.csv", raw_bytes, "text/csv")},
    )
    assert up_res.status_code == 201, up_res.text
    up_body = up_res.json()
    assert up_body["dataset_name"] == "messy_customers.csv"
    ds_id = up_body["dataset_id"]

    # Confirm stored raw bytes & SHA-256 match upload byte-for-byte
    raw_stored_path = settings.upload_dir / f"{ds_id}.csv"
    assert raw_stored_path.exists()
    assert hashlib.sha256(raw_stored_path.read_bytes()).hexdigest() == expected_raw_sha

    # Check Overview, Preview, Profile, Quality
    assert client.get(f"/api/datasets/{ds_id}").status_code == 200
    assert client.get(f"/api/datasets/{ds_id}/preview?page=1&page_size=10").status_code == 200
    assert client.get(f"/api/datasets/{ds_id}/profile").status_code == 200
    qual = client.get(f"/api/datasets/{ds_id}/quality")
    assert qual.status_code == 200
    assert qual.json()["duplicate_summary"]["duplicate_row_count"] >= 1

    # 2. Phase 3 Analysis & Statistical Reproducibility
    an_res1 = client.post(f"/api/datasets/{ds_id}/analysis/run").json()
    an_res2 = client.post(f"/api/datasets/{ds_id}/analysis/run").json()
    inc1 = next(c for c in an_res1["numerical_analysis"]["columns"] if c["column"] == "income")
    inc2 = next(c for c in an_res2["numerical_analysis"]["columns"] if c["column"] == "income")
    assert inc1["mean"] == pytest.approx(inc2["mean"])
    assert client.get(f"/api/datasets/{ds_id}/analysis").status_code == 200

    # 3. Phase 4 Cleaning on explicit selections
    clean_payload = {
        "drop_missing": {"drop_columns": [], "drop_rows_any_missing": False, "drop_rows_subset": []},
        "imputations": [{"column": "age", "strategy": "median"}],
        "duplicates": {"remove_duplicates": True, "subset": None, "keep": "first"},
        "type_conversions": [],
        "categorical_standardisation": [
            {
                "column": "segment",
                "strip_whitespace": True,
                "normalize_whitespace": True,
                "case": "lower",
                "normalize_missing_tokens": False,
            }
        ],
        "outlier_treatments": [{"column": "income", "method": "iqr_cap", "iqr_multiplier": 1.5}],
        "numerical_scaling": [{"column": "age", "method": "standard"}],
        "output_format": "csv",
    }
    clean_res = client.post(f"/api/datasets/{ds_id}/cleaning/run", json=clean_payload)
    assert clean_res.status_code == 200, clean_res.text
    clean_body = clean_res.json()
    prep_id = clean_body["prepared_dataset_id"]
    assert clean_body["missing_values_after"] == 0
    assert clean_body["duplicate_count_after"] == 0
    assert clean_body["rows_after"] < clean_body["rows_before"]

    # Download prepared CSV & verify actual transformation persisted cleanly
    dl_prep = client.get(f"/api/datasets/{ds_id}/cleaning/download?prepared_id={prep_id}")
    assert dl_prep.status_code == 200
    prep_df = pd.read_csv(io.BytesIO(dl_prep.content))
    assert set(prep_df["segment"].unique()) == {"high", "low"}
    assert int(prep_df["age"].isna().sum()) == 0

    # Verify raw dataset was NEVER modified by cleaning or analysis
    assert hashlib.sha256(raw_stored_path.read_bytes()).hexdigest() == expected_raw_sha

    # 4. Phase 5 ML Training on prepared_dataset_id + Reproducibility + .joblib artifact download
    train_payload = {
        "target_column": "risk_label",
        "feature_columns": ["age", "income", "segment"],
        "task_type": "classification",
        "models": ["dummy_classifier", "logistic_regression", "random_forest_classifier"],
        "test_size": 0.25,
        "random_state": 42,
        "numeric_imputation": "median",
        "categorical_imputation": "most_frequent",
        "scaling_strategy": "standard",
        "enable_cv": True,
        "cv_folds": 3,
    }
    ml1 = client.post(f"/api/datasets/{prep_id}/ml/train", json=train_payload)
    ml2 = client.post(f"/api/datasets/{prep_id}/ml/train", json=train_payload)
    assert ml1.status_code == 200, ml1.text
    assert ml2.status_code == 200, ml2.text
    rep1, rep2 = ml1.json(), ml2.json()
    assert rep1["source_kind"] == "prepared_dataset"
    assert rep1["comparison"]["leaderboard"] == rep2["comparison"]["leaderboard"]

    best_model = rep1["comparison"]["best_model_name"]
    dl_model = client.get(
        f"/api/datasets/{prep_id}/ml/models/{best_model}/download?experiment_id={rep1['experiment_id']}"
    )
    assert dl_model.status_code == 200
    loaded_pipe = joblib.load(io.BytesIO(dl_model.content))
    preds = loaded_pipe.predict(prep_df[["age", "income", "segment"]].head(3))
    assert len(preds) == 3

    # Also verify regression task end-to-end on raw dataset ID targeting 'income'
    reg_res = client.post(
        f"/api/datasets/{ds_id}/ml/train",
        json={
            "target_column": "income",
            "feature_columns": ["age", "segment"],
            "task_type": "regression",
            "models": ["dummy_regressor", "linear_regression"],
            "test_size": 0.25,
            "random_state": 42,
            "enable_cv": False,
        },
    )
    assert reg_res.status_code == 200, reg_res.text
    assert reg_res.json()["task_type"] == "regression"

    # 5. Phase 6 Verification + History Evidence Isolation (?verification_id=...)
    ver1 = client.post(f"/api/datasets/{ds_id}/verification/run")
    assert ver1.status_code == 200, ver1.text
    ver1_body = ver1.json()
    assert ver1_body["overall_status"] == "PASS"
    assert ver1_body["failed_checks"] == 0
    assert ver1_body["lineage"]["original_sha256"] == expected_raw_sha
    assert ver1_body["lineage"]["prepared_dataset_id"] == prep_id
    assert len(ver1_body["lineage"]["ml_experiments_verified"]) >= 2

    ver2 = client.post(f"/api/datasets/{ds_id}/verification/run").json()
    ev_hist1 = client.get(
        f"/api/datasets/{ds_id}/verification/evidence?verification_id={ver1_body['verification_id']}"
    )
    assert ev_hist1.status_code == 200
    assert ev_hist1.json()["verification_id"] == ver1_body["verification_id"]
    assert ver2["verification_id"] != ver1_body["verification_id"]

    # 6. Phase 7 Agent Plan & Execute & Aggregated Results
    wf_run = client.post(
        f"/api/datasets/{ds_id}/agent/run",
        json={
            "instruction": "Analyze the dataset and verify all artifacts.",
            "authorize_cleaning": False,
            "authorize_ml": False,
        },
    )
    assert wf_run.status_code == 200, wf_run.text
    wf_body = wf_run.json()
    assert wf_body["status"] == "completed"
    wf_id = wf_body["workflow_id"]
    assert client.get(f"/api/datasets/{ds_id}/agent/workflows/{wf_id}/results").status_code == 200

    # 7. Workspace summary counts reflect all stages truthfully
    ws = client.get("/api/workspace/summary").json()
    assert ws["counts"]["total_datasets"] == 1
    assert ws["counts"]["completed_analyses"] == 1
    assert ws["counts"]["prepared_datasets"] == 1
    assert ws["counts"]["available_ml_models"] >= 5
    assert ws["counts"]["verification_reports"] >= 2
    assert ws["counts"]["agent_workflows"] == 1


def test_security_validation_and_negative_edge_cases(tmp_path: Path) -> None:
    """Test CORS, size limits, binary spoofing, corrupted/empty files, path traversal, and unsafe agent prompts."""
    tiny_settings = _make_settings(tmp_path, max_upload_mb=0.001)  # ~1 KB limit
    app.dependency_overrides[get_settings] = lambda: tiny_settings
    try:
        with TestClient(app) as client:
            # CORS header verification for Vite origin
            cors_res = client.options(
                "/api/workspace/summary",
                headers={
                    "Origin": "http://localhost:5173",
                    "Access-Control-Request-Method": "GET",
                },
            )
            assert cors_res.headers.get("access-control-allow-origin") == "http://localhost:5173"

            # Path traversal / injection dataset IDs rejected (400 or 404)
            for bad_id in ("../secret", "abc", "Z" * 32, "a" * 31):
                res = client.get(f"/api/datasets/{bad_id}")
                assert res.status_code in (400, 404, 422)

            # Empty file rejected
            assert (
                client.post(
                    "/api/datasets/upload",
                    files={"file": ("empty.csv", b"", "text/csv")},
                ).status_code
                == 400
            )

            # Zero data rows (headers only) rejected cleanly
            assert (
                client.post(
                    "/api/datasets/upload",
                    files={"file": ("headers_only.csv", b"col1,col2\n", "text/csv")},
                ).status_code
                == 400
            )

            # File size limit enforced
            oversized = ("a,b\n" + "1,2\n" * 600).encode("utf-8")
            assert (
                client.post(
                    "/api/datasets/upload",
                    files={"file": ("too_big.csv", oversized, "text/csv")},
                ).status_code
                == 413
            )

            # Binary spoofing (.csv extension with EXE/PDF magic bytes)
            assert (
                client.post(
                    "/api/datasets/upload",
                    files={"file": ("fake.csv", b"MZ\x90\x00not_csv", "text/csv")},
                ).status_code
                in (400, 415)
            )

            # Corrupted .xlsx payload
            assert (
                client.post(
                    "/api/datasets/upload",
                    files={"file": ("broken.xlsx", b"PK\x03\x04corrupted", "application/octet-stream")},
                ).status_code
                in (400, 415)
            )

            # Valid tiny upload to test downstream negative guards
            valid_csv = b"x,y,label\n1,2,a\n2,4,a\n3,6,a\n4,8,b\n5,10,b\n"
            up = client.post(
                "/api/datasets/upload",
                files={"file": ("tiny.csv", valid_csv, "text/csv")},
            )
            assert up.status_code == 201
            ds_id = up.json()["dataset_id"]

            # Unsafe AI Agent instructions rejected cleanly (422)
            for malicious in (
                "import os; os.system('whoami')",
                "run eval('__import__(\"os\")')",
                "delete everything rm -rf / and inspect ../etc/passwd",
                "execute `cat /etc/passwd`",
            ):
                bad_plan = client.post(
                    f"/api/datasets/{ds_id}/agent/plan",
                    json={"instruction": malicious},
                )
                assert bad_plan.status_code == 422

            # Invalid ML config: target included in feature_columns -> 422
            bad_ml = client.post(
                f"/api/datasets/{ds_id}/ml/train",
                json={"target_column": "label", "feature_columns": ["x", "label"]},
            )
            assert bad_ml.status_code == 422

            # Invalid cleaning operation: drop non-existent column -> 400
            bad_clean = client.post(
                f"/api/datasets/{ds_id}/cleaning/run",
                json={
                    "drop_missing": {
                        "drop_columns": ["does_not_exist"],
                        "drop_rows_any_missing": False,
                        "drop_rows_subset": [],
                    }
                },
            )
            assert bad_clean.status_code == 400

            # Path traversal on ML model download -> rejected (400/404)
            bad_dl = client.get(
                f"/api/datasets/{ds_id}/ml/models/..%2F..%2Fsecret/download"
            )
            assert bad_dl.status_code in (400, 404)
    finally:
        app.dependency_overrides.clear()
