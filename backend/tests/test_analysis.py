"""Comprehensive automated tests for Phase 3 autonomous data analysis engine and API."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture(autouse=True)
def isolated_storage(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Isolate dataset, metadata, and analysis storage per test."""
    monkeypatch.setenv("VARIANALYST_UPLOAD_DIR", str(tmp_path / "datasets"))
    monkeypatch.setenv("VARIANALYST_METADATA_DIR", str(tmp_path / "metadata"))
    monkeypatch.setenv("VARIANALYST_ANALYSIS_DIR", str(tmp_path / "analysis"))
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


def test_numerical_and_categorical_statistics_exact_values(client: TestClient) -> None:
    # Controlled dataset:
    # x = [10, 20, 20, 30, 40] -> mean=24, median=20, mode=20, min=10, max=40, q25=20, q75=30, iqr=10
    # sample variance = ((14^2)+(4^2)+(4^2)+(6^2)+(16^2))/4 = (196+16+16+36+256)/4 = 520/4 = 130.0
    # category = [Alpha, Alpha, Alpha, Beta, Gamma] -> Alpha=60%, Beta=20%, Gamma=20%
    csv_text = (
        "x,category\n"
        "10,Alpha\n"
        "20,Alpha\n"
        "20,Alpha\n"
        "30,Beta\n"
        "40,Gamma\n"
    )
    dataset_id = _upload_csv(client, "controlled_stats.csv", csv_text)

    run_res = client.post(f"/api/datasets/{dataset_id}/analysis/run")
    assert run_res.status_code == 200
    report = run_res.json()

    num_cols = {c["column"]: c for c in report["numerical_analysis"]["columns"]}
    x = num_cols["x"]
    assert x["count"] == 5
    assert x["mean"] == 24.0
    assert x["median"] == 20.0
    assert x["mode"] == 20
    assert x["mode_frequency"] == 2
    assert x["min"] == 10.0
    assert x["max"] == 40.0
    assert x["range"] == 30.0
    assert x["quartiles"]["q25"] == 20.0
    assert x["quartiles"]["q50"] == 20.0
    assert x["quartiles"]["q75"] == 30.0
    assert x["iqr"] == 10.0
    assert x["variance"] == 130.0
    assert x["std"] == pytest.approx(11.4018, rel=1e-3)
    assert x["skewness"] is not None
    assert len(x["distribution_summary"]["histogram"]) > 0

    cat_cols = {c["column"]: c for c in report["categorical_analysis"]["columns"]}
    cat = cat_cols["category"]
    assert cat["unique_count"] == 3
    assert cat["most_frequent"]["value"] == "Alpha"
    assert cat["most_frequent"]["count"] == 3
    assert cat["most_frequent"]["proportion"] == pytest.approx(0.6)
    assert cat["most_frequent"]["percentage"] == 60.0
    assert cat["least_frequent"]["count"] == 1
    assert cat["least_frequent"]["percentage"] == 20.0


def test_correlation_calculations_and_missing_values(client: TestClient) -> None:
    # Perfect positive: y = 2*x; Perfect negative: z = -3*x
    # One missing value in z on row 6 should be safely ignored via pairwise dropna
    csv_text = (
        "x,y,z\n"
        "1,2,-3\n"
        "2,4,-6\n"
        "3,6,-9\n"
        "4,8,-12\n"
        "5,10,-15\n"
        "6,12,\n"
    )
    dataset_id = _upload_csv(client, "correlations.csv", csv_text)

    res = client.get(f"/api/datasets/{dataset_id}/analysis/correlations")
    assert res.status_code == 200
    corr = res.json()["correlation_analysis"]

    assert corr["status"] == "completed"
    assert corr["pearson_matrix"]["x"]["y"] == pytest.approx(1.0, abs=1e-4)
    assert corr["spearman_matrix"]["x"]["y"] == pytest.approx(1.0, abs=1e-4)
    assert corr["pearson_matrix"]["x"]["z"] == pytest.approx(-1.0, abs=1e-4)
    assert corr["spearman_matrix"]["x"]["z"] == pytest.approx(-1.0, abs=1e-4)

    assert len(corr["strong_positive_relationships"]) >= 1
    assert len(corr["strong_negative_relationships"]) >= 2

    # Ensure insights report strong correlation without claiming causation
    insights_res = client.get(f"/api/datasets/{dataset_id}/analysis/insights")
    assert insights_res.status_code == 200
    insights = insights_res.json()["automated_insights"]
    corr_insights = [item for item in insights if item["category"] == "correlation"]
    assert len(corr_insights) >= 2
    for item in corr_insights:
        assert "does not imply causation" in item["description"].lower()
        assert len(item["columns"]) == 2
        assert item["method"]
        assert item["supporting_evidence"]


def test_outlier_detection_preserves_original_dataset(client: TestClient) -> None:
    # Tight cluster around 10..15 with an extreme upper outlier (200) and lower outlier (-100)
    csv_text = (
        "metric\n"
        "10\n11\n12\n12\n13\n13\n14\n15\n200\n-100\n"
    )
    dataset_id = _upload_csv(client, "outliers.csv", csv_text)

    out_res = client.get(f"/api/datasets/{dataset_id}/analysis/outliers")
    assert out_res.status_code == 200
    outliers = out_res.json()["outlier_analysis"]

    assert outliers["method"] == "tukey_iqr_1.5"
    assert outliers["columns_with_outliers"] == 1
    assert outliers["total_outliers_detected"] == 2

    col_report = outliers["columns"][0]
    assert col_report["column"] == "metric"
    assert col_report["outlier_count"] == 2
    assert col_report["outlier_percentage"] == 20.0
    assert col_report["below_lower_count"] == 1
    assert col_report["above_upper_count"] == 1
    assert 200.0 in col_report["sample_outliers"]
    assert -100.0 in col_report["sample_outliers"]

    # Confirm original uploaded dataset still contains all 10 unmodified rows
    preview_res = client.get(f"/api/datasets/{dataset_id}/preview?page=1&page_size=20")
    assert preview_res.status_code == 200
    assert preview_res.json()["pagination"]["total_rows"] == 10


def test_date_column_analysis_and_invalid_dates_handled_safely(client: TestClient) -> None:
    csv_text = (
        "event_date,label\n"
        "2026-01-01,start\n"
        "2026-01-11,mid\n"
        "invalid-date,bad\n"
        "2026-01-31,end\n"
        ",missing\n"
    )
    dataset_id = _upload_csv(client, "dates.csv", csv_text)

    res = client.get(f"/api/datasets/{dataset_id}/analysis")
    assert res.status_code == 200
    report = res.json()

    date_analysis = report["date_analysis"]
    assert date_analysis["date_columns_count"] == 1
    date_col = date_analysis["columns"][0]
    assert date_col["column"] == "event_date"
    assert date_col["valid_date_count"] == 3
    assert date_col["missing_count"] == 1
    assert date_col["invalid_date_count"] == 1
    assert date_col["min_date"].startswith("2026-01-01")
    assert date_col["max_date"].startswith("2026-01-31")
    assert date_col["range_days"] == 30.0
    assert "30.0 days" in date_col["range_summary"]


def test_missing_values_and_constant_columns_handled_safely(client: TestClient) -> None:
    csv_text = (
        "const_num,const_cat,mostly_empty,normal_num\n"
        "5,SAME,,10\n"
        "5,SAME,,20\n"
        "5,SAME,present,30\n"
        "5,SAME,,40\n"
        "5,SAME,,50\n"
    )
    dataset_id = _upload_csv(client, "const_missing.csv", csv_text)

    res = client.get(f"/api/datasets/{dataset_id}/analysis")
    assert res.status_code == 200
    report = res.json()

    num_cols = {c["column"]: c for c in report["numerical_analysis"]["columns"]}
    assert num_cols["const_num"]["is_constant"] is True
    assert num_cols["const_num"]["skewness"] is None
    assert num_cols["const_num"]["std"] == 0.0

    # Constant columns must be excluded cleanly from correlation without NaNs
    corr = report["correlation_analysis"]
    excluded_names = {item["column"] for item in corr["excluded_columns"]}
    assert "const_num" in excluded_names
    assert corr["status"] == "insufficient_numerical_columns"

    # Missing value insight generated for 'mostly_empty' (80% missing)
    insights = report["automated_insights"]
    missing_insights = [
        item for item in insights if item["category"] == "missing_values"
    ]
    assert len(missing_insights) == 1
    assert missing_insights[0]["columns"] == ["mostly_empty"]
    assert missing_insights[0]["calculated_values"]["missing_percentage"] == 80.0


def test_small_dataset_handled_without_division_by_zero(client: TestClient) -> None:
    # Single-row dataset
    csv_text = "amount,region\n42.5,North\n"
    dataset_id = _upload_csv(client, "tiny.csv", csv_text)

    res = client.get(f"/api/datasets/{dataset_id}/analysis")
    assert res.status_code == 200
    report = res.json()

    assert report["dataset_overview"]["row_count"] == 1
    num_col = report["numerical_analysis"]["columns"][0]
    assert num_col["mean"] == 42.5
    assert num_col["std"] is None
    assert num_col["variance"] is None
    assert num_col["skewness"] is None
    assert report["outlier_analysis"]["columns"][0]["status"] == "skipped_insufficient_data"
    assert any("Small sample size" in w for w in report["warnings_and_limitations"])


def test_invalid_and_missing_dataset_ids_for_analysis_endpoints(client: TestClient) -> None:
    missing_id = "f" * 32
    endpoints = [
        ("POST", f"/api/datasets/bad-id/analysis/run", 400, "INVALID_DATASET_ID"),
        ("GET", f"/api/datasets/bad-id/analysis", 400, "INVALID_DATASET_ID"),
        ("POST", f"/api/datasets/{missing_id}/analysis/run", 404, "DATASET_NOT_FOUND"),
        ("GET", f"/api/datasets/{missing_id}/analysis", 404, "DATASET_NOT_FOUND"),
        ("GET", f"/api/datasets/{missing_id}/analysis/summaries", 404, "DATASET_NOT_FOUND"),
        ("GET", f"/api/datasets/{missing_id}/analysis/correlations", 404, "DATASET_NOT_FOUND"),
        ("GET", f"/api/datasets/{missing_id}/analysis/outliers", 404, "DATASET_NOT_FOUND"),
        ("GET", f"/api/datasets/{missing_id}/analysis/insights", 404, "DATASET_NOT_FOUND"),
    ]
    for method, url, expected_status, expected_code in endpoints:
        res = client.post(url) if method == "POST" else client.get(url)
        assert res.status_code == expected_status
        assert res.json()["error_code"] == expected_code


def test_complete_analysis_report_and_summary_endpoints_structure(client: TestClient) -> None:
    csv_text = (
        "date,score,hours,tier\n"
        "2026-02-01,60,2,Low\n"
        "2026-02-02,70,4,Mid\n"
        "2026-02-03,80,6,Mid\n"
        "2026-02-04,90,8,High\n"
        "2026-02-05,100,10,High\n"
    )
    dataset_id = _upload_csv(client, "full_report.csv", csv_text)

    # Complete report endpoint
    full_res = client.get(f"/api/datasets/{dataset_id}/analysis")
    assert full_res.status_code == 200
    full_report = full_res.json()

    expected_top_keys = {
        "dataset_id",
        "generated_at",
        "analysis_version",
        "dataset_overview",
        "numerical_analysis",
        "categorical_analysis",
        "correlation_analysis",
        "outlier_analysis",
        "date_analysis",
        "automated_insights",
        "warnings_and_limitations",
    }
    assert expected_top_keys.issubset(full_report.keys())
    assert full_report["dataset_id"] == dataset_id

    # Summaries endpoint
    sum_res = client.get(f"/api/datasets/{dataset_id}/analysis/summaries")
    assert sum_res.status_code == 200
    sum_data = sum_res.json()
    assert "numerical_analysis" in sum_data
    assert "categorical_analysis" in sum_data
    assert "date_analysis" in sum_data
    assert sum_data["numerical_analysis"]["numerical_columns_count"] == 2
    assert sum_data["categorical_analysis"]["categorical_columns_count"] == 1
    assert sum_data["date_analysis"]["date_columns_count"] == 1


def test_skewness_and_categorical_dominance_insights(client: TestClient) -> None:
    # Right-skewed numerical values + dominant category ("Core" = 7/8 = 87.5%)
    csv_text = (
        "spend,plan\n"
        "10,Core\n"
        "11,Core\n"
        "12,Core\n"
        "12,Core\n"
        "13,Core\n"
        "14,Core\n"
        "15,Core\n"
        "500,Enterprise\n"
    )
    dataset_id = _upload_csv(client, "skew_dom.csv", csv_text)

    run_res = client.post(f"/api/datasets/{dataset_id}/analysis/run")
    assert run_res.status_code == 200
    report = run_res.json()

    categories = {item["category"] for item in report["automated_insights"]}
    assert "distribution_skewness" in categories
    assert "categorical_dominance" in categories

    # Cached GET matches POST run output
    get_res = client.get(f"/api/datasets/{dataset_id}/analysis")
    assert get_res.status_code == 200
    assert get_res.json()["generated_at"] == report["generated_at"]
