"""Comprehensive automated tests for Phase 4 data cleaning and preparation engine."""

from __future__ import annotations

import io
from pathlib import Path

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture(autouse=True)
def isolated_storage(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Isolate dataset, metadata, analysis, prepared, and cleaning storage per test."""
    monkeypatch.setenv("VARIANALYST_UPLOAD_DIR", str(tmp_path / "datasets"))
    monkeypatch.setenv("VARIANALYST_METADATA_DIR", str(tmp_path / "metadata"))
    monkeypatch.setenv("VARIANALYST_ANALYSIS_DIR", str(tmp_path / "analysis"))
    monkeypatch.setenv("VARIANALYST_PREPARED_DIR", str(tmp_path / "prepared"))
    monkeypatch.setenv("VARIANALYST_CLEANING_DIR", str(tmp_path / "cleaning"))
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


def test_cleaning_recommendations_and_missing_imputation(client: TestClient) -> None:
    csv_text = (
        "score,age,city\n"
        "10,20,New York\n"
        "20,,new york\n"
        "30,30,  Boston  \n"
        ",40,Boston\n"
        "10,20,New York\n"
    )
    dataset_id = _upload_csv(client, "impute_case.csv", csv_text)

    rec_res = client.get(f"/api/datasets/{dataset_id}/cleaning/recommendations")
    assert rec_res.status_code == 200
    recs = rec_res.json()
    assert recs["duplicate_summary"]["duplicate_row_count"] == 1
    assert len(recs["missing_values"]) == 2
    assert len(recs["categorical_standardisation_candidates"]) == 1

    # Run mean, median, and constant/mode imputation
    run_res = client.post(
        f"/api/datasets/{dataset_id}/cleaning/run",
        json={
            "imputations": [
                {"column": "score", "strategy": "mean"},
                {"column": "age", "strategy": "median"},
                {"column": "city", "strategy": "mode"},
            ]
        },
    )
    assert run_res.status_code == 200
    report = run_res.json()
    assert report["missing_values_before"] == 2
    assert report["missing_values_after"] == 0
    assert report["duplicate_count_before"] == 1
    assert report["duplicate_count_after"] == 1  # Not removed because not requested

    preview_res = client.get(f"/api/datasets/{dataset_id}/cleaning/preview")
    assert preview_res.status_code == 200
    rows = [r["values"] for r in preview_res.json()["rows"]]
    assert rows[3]["score"] == 17.5  # mean of [10, 20, 30, 10] = 17.5
    assert rows[1]["age"] == 25.0  # median of [20, 30, 40, 20] = 25.0


def test_entirely_missing_column_handled_safely(client: TestClient) -> None:
    csv_text = "id,all_empty,val\n1,,10\n2,,20\n3,,30\n"
    dataset_id = _upload_csv(client, "all_null.csv", csv_text)

    # Mean/mode on all-null column must fail safely with 400
    bad_res = client.post(
        f"/api/datasets/{dataset_id}/cleaning/run",
        json={"imputations": [{"column": "all_empty", "strategy": "mean"}]},
    )
    assert bad_res.status_code == 400
    assert bad_res.json()["error_code"] == "ENTIRELY_MISSING_COLUMN"

    # Constant fill on all-null column succeeds
    const_res = client.post(
        f"/api/datasets/{dataset_id}/cleaning/run",
        json={"imputations": [{"column": "all_empty", "strategy": "constant", "fill_value": "unknown"}]},
    )
    assert const_res.status_code == 200
    assert const_res.json()["missing_values_after"] == 0

    # Explicit column drop succeeds
    drop_res = client.post(
        f"/api/datasets/{dataset_id}/cleaning/run",
        json={"drop_missing": {"drop_columns": ["all_empty"]}},
    )
    assert drop_res.status_code == 200
    assert drop_res.json()["columns_before"] == 3
    assert drop_res.json()["columns_after"] == 2
    assert drop_res.json()["missing_values_after"] == 0


def test_duplicate_detection_and_explicit_removal(client: TestClient) -> None:
    csv_text = "a,b\n1,x\n1,x\n2,y\n3,z\n"
    dataset_id = _upload_csv(client, "dups.csv", csv_text)

    run_res = client.post(
        f"/api/datasets/{dataset_id}/cleaning/run",
        json={"duplicates": {"remove_duplicates": True, "keep": "first"}},
    )
    assert run_res.status_code == 200
    report = run_res.json()
    assert report["rows_before"] == 4
    assert report["rows_after"] == 3
    assert report["duplicate_count_before"] == 1
    assert report["duplicate_count_after"] == 0


def test_safe_type_conversions_and_invalid_conversion_rejection(client: TestClient) -> None:
    csv_text = (
        "price_str,qty_str,event_date,flag_str\n"
        "\"$1,200.50\",10,2026-01-01,yes\n"
        "\"$850.00\",20,2026-01-02,no\n"
    )
    dataset_id = _upload_csv(client, "types_ok.csv", csv_text)

    ok_res = client.post(
        f"/api/datasets/{dataset_id}/cleaning/run",
        json={
            "type_conversions": [
                {"column": "price_str", "target_type": "float"},
                {"column": "qty_str", "target_type": "int"},
                {"column": "event_date", "target_type": "datetime"},
                {"column": "flag_str", "target_type": "boolean"},
            ]
        },
    )
    assert ok_res.status_code == 200
    report = ok_res.json()
    assert len(report["data_type_changes"]) == 4

    preview = client.get(f"/api/datasets/{dataset_id}/cleaning/preview").json()
    assert preview["rows"][0]["values"]["price_str"] == 1200.5
    assert preview["rows"][0]["values"]["qty_str"] == 10
    assert preview["rows"][0]["values"]["flag_str"] is True

    # Invalid type conversion must report error and never silently discard values
    bad_csv = "amount,when\n100,2026-01-01\nnot_a_number,bad_date\n"
    bad_id = _upload_csv(client, "types_bad.csv", bad_csv)

    bad_num_res = client.post(
        f"/api/datasets/{bad_id}/cleaning/run",
        json={"type_conversions": [{"column": "amount", "target_type": "float"}]},
    )
    assert bad_num_res.status_code == 400
    assert bad_num_res.json()["error_code"] == "INVALID_TYPE_CONVERSION"
    assert "not_a_number" in bad_num_res.json()["detail"]

    bad_dt_res = client.post(
        f"/api/datasets/{bad_id}/cleaning/run",
        json={"type_conversions": [{"column": "when", "target_type": "datetime"}]},
    )
    assert bad_dt_res.status_code == 400
    assert bad_dt_res.json()["error_code"] == "INVALID_TYPE_CONVERSION"
    assert "bad_date" in bad_dt_res.json()["detail"]


def test_categorical_standardisation(client: TestClient) -> None:
    csv_text = (
        "region\n"
        "  north   america \n"
        "NORTH AMERICA\n"
        "North  America\n"
    )
    dataset_id = _upload_csv(client, "cats.csv", csv_text)

    res = client.post(
        f"/api/datasets/{dataset_id}/cleaning/run",
        json={
            "categorical_standardisation": [
                {
                    "column": "region",
                    "strip_whitespace": True,
                    "normalize_whitespace": True,
                    "case": "title",
                }
            ]
        },
    )
    assert res.status_code == 200
    preview = client.get(f"/api/datasets/{dataset_id}/cleaning/preview").json()
    values = [row["values"]["region"] for row in preview["rows"]]
    assert values == ["North America", "North America", "North America"]


def test_minmax_standard_and_robust_scaling_with_fitted_params(client: TestClient) -> None:
    csv_text = (
        "mm,std_col,rob\n"
        "0,10,10\n"
        "5,20,20\n"
        "10,30,30\n"
        "10,40,40\n"
        "20,50,100\n"
    )
    dataset_id = _upload_csv(client, "scaling.csv", csv_text)

    res = client.post(
        f"/api/datasets/{dataset_id}/cleaning/run",
        json={
            "numerical_scaling": [
                {"column": "mm", "method": "minmax", "feature_range": [0.0, 1.0]},
                {"column": "std_col", "method": "standard"},
                {"column": "rob", "method": "robust"},
            ]
        },
    )
    assert res.status_code == 200
    report = res.json()
    scaling = {item["column"]: item for item in report["scaling_summary"]}

    assert scaling["mm"]["fitted_parameters"]["data_min"] == 0.0
    assert scaling["mm"]["fitted_parameters"]["data_max"] == 20.0
    assert scaling["std_col"]["fitted_parameters"]["mean"] == 30.0
    assert scaling["rob"]["fitted_parameters"]["center_median"] == 30.0

    preview = client.get(f"/api/datasets/{dataset_id}/cleaning/preview").json()
    mm_vals = [r["values"]["mm"] for r in preview["rows"]]
    std_vals = [r["values"]["std_col"] for r in preview["rows"]]
    rob_vals = [r["values"]["rob"] for r in preview["rows"]]

    assert min(mm_vals) == pytest.approx(0.0)
    assert max(mm_vals) == pytest.approx(1.0)
    assert sum(std_vals) / len(std_vals) == pytest.approx(0.0, abs=1e-6)
    assert rob_vals[2] == pytest.approx(0.0)  # median row centered at 0


def test_iqr_outlier_capping_preserves_rows_and_original_dataset(client: TestClient) -> None:
    csv_text = "val\n10\n11\n12\n12\n13\n13\n14\n15\n200\n-100\n"
    dataset_id = _upload_csv(client, "outliers_clean.csv", csv_text)

    res = client.post(
        f"/api/datasets/{dataset_id}/cleaning/run",
        json={"outlier_treatments": [{"column": "val", "method": "iqr_cap", "iqr_multiplier": 1.5}]},
    )
    assert res.status_code == 200
    report = res.json()

    assert report["rows_before"] == 10
    assert report["rows_after"] == 10  # Never drops rows
    out_summary = report["outlier_treatment_summary"][0]
    assert out_summary["affected_rows_count"] == 2
    assert out_summary["capped_low_count"] == 1
    assert out_summary["capped_high_count"] == 1

    # Verify original dataset was NOT modified
    orig_preview = client.get(f"/api/datasets/{dataset_id}/preview?page=1&page_size=20").json()
    orig_vals = [r["values"]["val"] for r in orig_preview["rows"]]
    assert 200 in orig_vals
    assert -100 in orig_vals

    # Verify prepared dataset has capped values
    prep_preview = client.get(f"/api/datasets/{dataset_id}/cleaning/preview?page=1&page_size=20").json()
    prep_vals = [r["values"]["val"] for r in prep_preview["rows"]]
    assert max(prep_vals) == pytest.approx(out_summary["upper_fence"])
    assert min(prep_vals) == pytest.approx(out_summary["lower_fence"])


def test_cleaning_report_retrieval_download_and_invalid_ids(client: TestClient) -> None:
    csv_text = "x,cat\n1, A \n2, B \n2, B \n"
    dataset_id = _upload_csv(client, "export_case.csv", csv_text)

    run_res = client.post(
        f"/api/datasets/{dataset_id}/cleaning/run",
        json={
            "duplicates": {"remove_duplicates": True},
            "categorical_standardisation": [{"column": "cat", "strip_whitespace": True}],
            "output_format": "xlsx",
        },
    )
    assert run_res.status_code == 200
    report = run_res.json()
    prepared_id = report["prepared_dataset_id"]

    # Retrieve report by original ID and by prepared ID
    by_orig = client.get(f"/api/datasets/{dataset_id}/cleaning/report")
    by_prep = client.get(f"/api/datasets/{prepared_id}/cleaning/report")
    assert by_orig.status_code == 200
    assert by_prep.status_code == 200
    assert by_orig.json()["prepared_dataset_id"] == prepared_id
    assert by_prep.json()["original_dataset_id"] == dataset_id

    required_keys = {
        "original_dataset_id",
        "prepared_dataset_id",
        "operations_performed",
        "parameters_used",
        "rows_before",
        "rows_after",
        "columns_before",
        "columns_after",
        "missing_values_before",
        "missing_values_after",
        "duplicate_count_before",
        "duplicate_count_after",
        "data_type_changes",
        "warnings_and_limitations",
        "transformation_history",
    }
    assert required_keys.issubset(report.keys())

    # Download prepared XLSX file and verify contents
    dl_res = client.get(f"/api/datasets/{prepared_id}/cleaning/download")
    assert dl_res.status_code == 200
    assert "attachment" in dl_res.headers.get("content-disposition", "")
    assert "prepared_export_case.xlsx" in dl_res.headers.get("content-disposition", "")
    df_downloaded = pd.read_excel(io.BytesIO(dl_res.content), engine="openpyxl")
    assert len(df_downloaded) == 2
    assert df_downloaded["cat"].tolist() == ["A", "B"]

    # Invalid and missing IDs
    assert client.get("/api/datasets/bad-id/cleaning/recommendations").status_code == 400
    assert client.post("/api/datasets/bad-id/cleaning/run", json={}).status_code == 400
    missing_id = "e" * 32
    assert client.get(f"/api/datasets/{missing_id}/cleaning/recommendations").status_code == 404
    assert client.get(f"/api/datasets/{missing_id}/cleaning/report").status_code == 404
    assert client.get(f"/api/datasets/{missing_id}/cleaning/download").status_code == 404
