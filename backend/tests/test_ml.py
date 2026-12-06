"""Comprehensive automated tests for Phase 5 Machine Learning Engine."""

from __future__ import annotations

import io
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture(autouse=True)
def isolated_storage(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Isolate all Phase 2-5 storage directories per test."""
    monkeypatch.setenv("VARIANALYST_UPLOAD_DIR", str(tmp_path / "datasets"))
    monkeypatch.setenv("VARIANALYST_METADATA_DIR", str(tmp_path / "metadata"))
    monkeypatch.setenv("VARIANALYST_ANALYSIS_DIR", str(tmp_path / "analysis"))
    monkeypatch.setenv("VARIANALYST_PREPARED_DIR", str(tmp_path / "prepared"))
    monkeypatch.setenv("VARIANALYST_CLEANING_DIR", str(tmp_path / "cleaning"))
    monkeypatch.setenv("VARIANALYST_ML_DIR", str(tmp_path / "ml"))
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


def test_ml_problem_detection_and_recommendations(client: TestClient) -> None:
    rows = ["record_id,age,region,income,churn,empty_col"]
    for i in range(1, 21):
        region = "North" if i % 2 == 0 else "South"
        churn = "Yes" if i > 10 else "No"
        income = round(30000.0 + i * 1500.0, 2)
        rows.append(f"{i},{20 + i},{region},{income},{churn},")
    dataset_id = _upload_csv(client, "ml_recs.csv", "\n".join(rows) + "\n")

    rec_res = client.get(f"/api/datasets/{dataset_id}/ml/recommendations")
    assert rec_res.status_code == 200
    recs = rec_res.json()

    assert recs["ml_ready"] is True
    by_col = {c["column"]: c for c in recs["candidate_targets"]}
    assert "churn" in by_col
    assert by_col["churn"]["recommended_task"] == "classification"
    assert "income" in by_col
    assert by_col["income"]["recommended_task"] == "regression"
    assert "record_id" not in by_col
    assert any(item["column"] == "empty_col" for item in recs["excluded_features"])


def test_classification_training_evaluation_comparison_importance_and_artifacts(
    client: TestClient,
) -> None:
    # 24 rows with clear signal + missing numeric & categorical values to test leakage-safe imputation
    lines = ["score,spend,tier,approved"]
    for i in range(24):
        if i < 12:
            score = "" if i == 0 else str(10 + i)
            spend = str(100 + i * 5)
            tier = "" if i == 1 else "Basic"
            approved = "No"
        else:
            score = "" if i == 13 else str(70 + i)
            spend = str(800 + i * 10)
            tier = "Pro" if i % 2 == 0 else "Enterprise"
            approved = "Yes"
        lines.append(f"{score},{spend},{tier},{approved}")

    dataset_id = _upload_csv(client, "clf_case.csv", "\n".join(lines) + "\n")

    train_res = client.post(
        f"/api/datasets/{dataset_id}/ml/train",
        json={
            "target_column": "approved",
            "feature_columns": ["score", "spend", "tier"],
            "task_type": "auto",
            "test_size": 0.25,
            "random_state": 42,
            "cv_folds": 4,
        },
    )
    assert train_res.status_code == 200, train_res.text
    report = train_res.json()
    exp_id = report["experiment_id"]

    assert report["task_type"] == "classification"
    assert report["split_config"]["train_rows"] == 18
    assert report["split_config"]["test_rows"] == 6
    assert report["preprocessing_config"]["leakage_safe_fit_on_train_only"] is True
    assert set(report["saved_model_artifacts"]) == {
        "dummy_classifier",
        "logistic_regression",
        "decision_tree_classifier",
        "random_forest_classifier",
    }

    models_by_name = {m["model_name"]: m for m in report["models"]}
    rf = models_by_name["random_forest_classifier"]
    assert rf["metrics"]["accuracy"] >= 0.8
    assert rf["metrics"]["f1_weighted"] >= 0.8
    assert rf["metrics"]["roc_auc"] is not None
    assert len(rf["metrics"]["confusion_matrix"]["matrix"]) == 2
    assert rf["cross_validation"]["enabled"] is True
    assert len(rf["cross_validation"]["scores"]) == 4
    assert rf["feature_importance"]["supported"] is True
    assert len(rf["feature_importance"]["by_original_feature"]) == 3

    lr = models_by_name["logistic_regression"]
    assert lr["feature_importance"]["supported"] is True
    assert models_by_name["dummy_classifier"]["feature_importance"]["supported"] is False

    # Comparison endpoint
    comp_res = client.get(f"/api/datasets/{dataset_id}/ml/comparison")
    assert comp_res.status_code == 200
    comp = comp_res.json()["comparison"]
    assert comp["leaderboard"][0]["rank"] == 1
    assert any(entry["beats_dummy_baseline"] is True for entry in comp["leaderboard"])

    # Evaluation & Experiments list endpoints
    assert client.get(f"/api/datasets/{dataset_id}/ml/experiments").json()["experiments_count"] == 1
    assert client.get(f"/api/datasets/{dataset_id}/ml/evaluation?experiment_id={exp_id}").status_code == 200

    # Model metadata & downloadable joblib pipeline verification
    model_meta = client.get(f"/api/datasets/{dataset_id}/ml/models/random_forest_classifier")
    assert model_meta.status_code == 200
    assert model_meta.json()["artifact_saved"] is True

    dl = client.get(f"/api/datasets/{dataset_id}/ml/models/random_forest_classifier/download")
    assert dl.status_code == 200
    loaded_pipeline = joblib.load(io.BytesIO(dl.content))
    sample_pred = loaded_pipeline.predict(
        pd.DataFrame([{"score": 80.0, "spend": 900.0, "tier": "Pro"}])
    )
    assert len(sample_pred) == 1

    # Verify original dataset remains untouched (still contains missing values)
    orig = client.get(f"/api/datasets/{dataset_id}").json()
    assert orig["total_missing_values"] == 3


def test_regression_training_and_leakage_prevention_and_reproducibility(
    client: TestClient,
) -> None:
    # Regression dataset where test rows have deliberately large x values to verify scaler fits ONLY on train!
    lines = ["x,cat,y"]
    for i in range(1, 21):
        val_x = i * 10.0
        cat = "A" if i % 2 == 0 else "B"
        val_y = 3.0 * val_x + (15.0 if cat == "A" else 0.0)
        lines.append(f"{val_x},{cat},{val_y}")

    dataset_id = _upload_csv(client, "reg_case.csv", "\n".join(lines) + "\n")

    payload = {
        "target_column": "y",
        "feature_columns": ["x", "cat"],
        "task_type": "regression",
        "test_size": 0.2,
        "random_state": 7,
        "scaling_strategy": "standard",
        "cv_folds": 4,
    }
    res1 = client.post(f"/api/datasets/{dataset_id}/ml/train", json=payload)
    res2 = client.post(f"/api/datasets/{dataset_id}/ml/train", json=payload)
    assert res1.status_code == 200
    assert res2.status_code == 200

    r1 = res1.json()
    r2 = res2.json()
    assert r1["comparison"]["best_model_score"] == r2["comparison"]["best_model_score"]
    assert r1["models"][1]["metrics"] == r2["models"][1]["metrics"]

    models_by_name = {m["model_name"]: m for m in r1["models"]}
    lr = models_by_name["linear_regression"]
    assert lr["metrics"]["r2"] == pytest.approx(1.0, abs=1e-4)
    assert lr["metrics"]["rmse"] == pytest.approx(0.0, abs=1e-3)
    assert lr["metrics"]["mae"] == pytest.approx(0.0, abs=1e-3)

    # Verify leakage-safe preprocessing: StandardScaler mean_ in saved pipeline must equal train split mean, NOT full dataset mean!
    dl = client.get(
        f"/api/datasets/{dataset_id}/ml/models/linear_regression/download?experiment_id={r1['experiment_id']}"
    )
    loaded_pipe = joblib.load(io.BytesIO(dl.content))
    fitted_scaler = loaded_pipe.named_steps["preprocessor"].named_transformers_["num"].named_steps["scaler"]
    full_mean = float(np.mean([i * 10.0 for i in range(1, 21)]))  # 105.0
    train_mean = float(fitted_scaler.mean_[0])
    # Reconstruct exact split to verify train_mean equals X_train['x'].mean()
    from sklearn.model_selection import train_test_split

    all_x = pd.DataFrame({"x": [i * 10.0 for i in range(1, 21)]})
    x_tr, _ = train_test_split(all_x, test_size=0.2, random_state=7)
    assert train_mean == pytest.approx(float(x_tr["x"].mean()), abs=1e-6)
    assert abs(train_mean - full_mean) > 1e-3


def test_ml_training_works_with_prepared_dataset_id(client: TestClient) -> None:
    csv_text = "\n".join(
        ["x,y"] + [f"{i},{i * 2}" for i in range(1, 13)] + ["12,24"]
    ) + "\n"
    orig_id = _upload_csv(client, "prep_ml.csv", csv_text)

    clean_res = client.post(
        f"/api/datasets/{orig_id}/cleaning/run",
        json={"duplicates": {"remove_duplicates": True}},
    )
    assert clean_res.status_code == 200
    prepared_id = clean_res.json()["prepared_dataset_id"]

    train_res = client.post(
        f"/api/datasets/{prepared_id}/ml/train",
        json={"target_column": "y", "task_type": "regression", "models": ["dummy_regressor", "linear_regression"]},
    )
    assert train_res.status_code == 200
    assert train_res.json()["source_kind"] == "prepared_dataset"


def test_ml_validation_edge_cases_and_invalid_ids(client: TestClient) -> None:
    csv_text = (
        "feat,const_target,dt_col,text_target,rare_cls,all_null\n"
        "1,5,2026-01-01,A,C1,\n"
        "2,5,2026-01-02,B,C1,\n"
        "3,5,2026-01-03,A,C1,\n"
        "4,5,2026-01-04,B,C2,\n"
        "5,5,2026-01-05,A,C2,\n"
        "6,5,2026-01-06,B,C2,\n"
        "7,5,2026-01-07,A,C3,\n"
    )
    dataset_id = _upload_csv(client, "edge_ml.csv", csv_text)

    # Constant target -> 400
    assert (
        client.post(
            f"/api/datasets/{dataset_id}/ml/train",
            json={"target_column": "const_target"},
        ).status_code
        == 400
    )

    # Datetime string or native datetime? Here dt_col is string with 7 unique values; if regression requested on text_target -> 400
    bad_task = client.post(
        f"/api/datasets/{dataset_id}/ml/train",
        json={"target_column": "text_target", "task_type": "regression"},
    )
    assert bad_task.status_code == 400
    assert bad_task.json()["error_code"] == "INVALID_TASK_FOR_TARGET"

    # Classification class with only 1 sample ('C3') -> 400
    rare = client.post(
        f"/api/datasets/{dataset_id}/ml/train",
        json={"target_column": "rare_cls", "task_type": "classification"},
    )
    assert rare.status_code == 400
    assert rare.json()["error_code"] == "INSUFFICIENT_CLASS_SAMPLES"

    # Target inside feature_columns -> 422
    leak_req = client.post(
        f"/api/datasets/{dataset_id}/ml/train",
        json={"target_column": "text_target", "feature_columns": ["feat", "text_target"]},
    )
    assert leak_req.status_code == 422

    # Explicitly selecting all-null feature -> 400
    null_feat = client.post(
        f"/api/datasets/{dataset_id}/ml/train",
        json={"target_column": "text_target", "feature_columns": ["all_null"]},
    )
    assert null_feat.status_code == 400
    assert null_feat.json()["error_code"] == "ALL_NULL_FEATURE"

    # Invalid model selection -> 400
    bad_model = client.post(
        f"/api/datasets/{dataset_id}/ml/train",
        json={"target_column": "text_target", "models": ["linear_regression"]},
    )
    assert bad_model.status_code == 400
    assert bad_model.json()["error_code"] == "INVALID_MODEL_SELECTION"

    # Too few rows (< 6) -> 400
    tiny_id = _upload_csv(client, "tiny_ml.csv", "x,y\n1,10\n2,20\n3,30\n4,40\n")
    tiny_res = client.post(f"/api/datasets/{tiny_id}/ml/train", json={"target_column": "y"})
    assert tiny_res.status_code == 400
    assert tiny_res.json()["error_code"] == "INSUFFICIENT_ML_DATA"

    # Invalid & missing dataset IDs
    assert client.get("/api/datasets/invalid-id/ml/recommendations").status_code == 400
    missing_id = "c" * 32
    assert client.get(f"/api/datasets/{missing_id}/ml/recommendations").status_code == 404
    assert client.get(f"/api/datasets/{missing_id}/ml/evaluation").status_code == 404
    assert client.get(f"/api/datasets/{missing_id}/ml/comparison").status_code == 404
