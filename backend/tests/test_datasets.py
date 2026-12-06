"""Comprehensive tests for Varianalyst Phase 2 dataset engine and API."""

from __future__ import annotations

import io
import json
from pathlib import Path

import openpyxl
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture(autouse=True)
def isolated_storage(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Isolate dataset and metadata storage per test."""
    upload_dir = tmp_path / "datasets"
    metadata_dir = tmp_path / "metadata"
    monkeypatch.setenv("VARIANALYST_UPLOAD_DIR", str(upload_dir))
    monkeypatch.setenv("VARIANALYST_METADATA_DIR", str(metadata_dir))
    monkeypatch.setenv("VARIANALYST_MAX_UPLOAD_MB", "5")
    return tmp_path


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


def _make_xlsx_bytes(df: pd.DataFrame) -> bytes:
    buf = io.BytesIO()
    with pd.ExcelWriter(buf, engine="openpyxl") as writer:
        df.to_excel(writer, index=False, sheet_name="Data")
    return buf.getvalue()


def test_preserve_existing_root_and_health_endpoints(client: TestClient) -> None:
    home_res = client.get("/")
    assert home_res.status_code == 200
    assert home_res.json()["project"] == "Varianalyst"

    health_res = client.get("/health")
    assert health_res.status_code == 200
    assert health_res.json()["status"] == "healthy"


def test_valid_csv_upload_profile_preview_and_overview(client: TestClient) -> None:
    csv_data = (
        "customer_id,segment,revenue,active\n"
        "101,Enterprise,1200.5,true\n"
        "102,SMB,340.0,false\n"
        "103,Enterprise,2150.0,true\n"
        "104,Consumer,0.0,true\n"
        "105,SMB,-50.0,false\n"
    ).encode("utf-8")

    upload_res = client.post(
        "/api/datasets/upload",
        files={"file": ("../../unsafe/path/sales_q1.csv", csv_data, "text/csv")},
    )
    assert upload_res.status_code == 201
    payload = upload_res.json()
    dataset_id = payload["dataset_id"]

    assert len(dataset_id) == 32
    assert payload["dataset_name"] == "sales_q1.csv"
    assert payload["file_type"] == "csv"
    assert payload["summary"]["row_count"] == 5
    assert payload["summary"]["column_count"] == 4
    assert "datasets" not in json.dumps(payload).lower() or "dataset" in json.dumps(payload).lower()
    assert str(Path("storage")) not in json.dumps(payload)

    # Recent list
    list_res = client.get("/api/datasets")
    assert list_res.status_code == 200
    assert len(list_res.json()["datasets"]) == 1
    assert list_res.json()["datasets"][0]["dataset_id"] == dataset_id

    # Overview
    overview_res = client.get(f"/api/datasets/{dataset_id}")
    assert overview_res.status_code == 200
    assert overview_res.json()["row_count"] == 5
    assert overview_res.json()["column_count"] == 4

    # Preview pagination
    p1 = client.get(f"/api/datasets/{dataset_id}/preview?page=1&page_size=2")
    assert p1.status_code == 200
    p1_data = p1.json()
    assert len(p1_data["rows"]) == 2
    assert p1_data["pagination"]["total_pages"] == 3
    assert p1_data["pagination"]["has_next"] is True
    assert p1_data["pagination"]["has_previous"] is False

    p2 = client.get(f"/api/datasets/{dataset_id}/preview?page=2&page_size=2")
    assert p2.status_code == 200
    p2_data = p2.json()
    assert len(p2_data["rows"]) == 2
    assert p2_data["rows"][0]["row_number"] == 3
    assert p2_data["pagination"]["has_previous"] is True

    # Profile statistics
    profile_res = client.get(f"/api/datasets/{dataset_id}/profile")
    assert profile_res.status_code == 200
    profile = profile_res.json()
    assert profile["memory_usage_bytes"] > 0

    cols_by_name = {c["name"]: c for c in profile["columns"]}
    rev_stats = cols_by_name["revenue"]["numeric_stats"]
    assert rev_stats is not None
    assert rev_stats["min"] == -50.0
    assert rev_stats["max"] == 2150.0
    assert rev_stats["zeros_count"] == 1
    assert rev_stats["negative_count"] == 1

    seg_stats = cols_by_name["segment"]["categorical_stats"]
    assert seg_stats is not None
    assert seg_stats["most_frequent"] in {"Enterprise", "SMB"}
    assert len(seg_stats["top_values"]) == 3


def test_valid_xlsx_upload_and_inspection(client: TestClient) -> None:
    df = pd.DataFrame(
        {
            "sample_id": ["S1", "S2", "S3", "S4"],
            "measurement": [10.2, 14.8, 12.1, 19.5],
            "group": ["A", "B", "A", "B"],
        }
    )
    xlsx_bytes = _make_xlsx_bytes(df)

    res = client.post(
        "/api/datasets/upload",
        files={
            "file": (
                "lab_results.xlsx",
                xlsx_bytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert res.status_code == 201
    data = res.json()
    assert data["file_type"] == "xlsx"
    assert data["summary"]["row_count"] == 4
    assert data["summary"]["column_count"] == 3

    dataset_id = data["dataset_id"]
    preview_res = client.get(f"/api/datasets/{dataset_id}/preview")
    assert preview_res.status_code == 200
    assert len(preview_res.json()["rows"]) == 4


def test_unsupported_file_formats_rejected(client: TestClient) -> None:
    for fname, body in [
        ("notes.txt", b"hello world"),
        ("payload.json", b'{"a": 1}'),
        ("script.py", b"print('hi')"),
        ("no_extension", b"a,b\n1,2\n"),
    ]:
        res = client.post(
            "/api/datasets/upload",
            files={"file": (fname, body, "application/octet-stream")},
        )
        assert res.status_code == 415
        assert res.json()["error_code"] == "UNSUPPORTED_FILE_TYPE"


def test_empty_files_rejected(client: TestClient) -> None:
    # 0-byte CSV
    res_zero = client.post(
        "/api/datasets/upload",
        files={"file": ("empty.csv", b"", "text/csv")},
    )
    assert res_zero.status_code == 400
    assert res_zero.json()["error_code"] == "EMPTY_FILE"

    # Whitespace-only CSV
    res_ws = client.post(
        "/api/datasets/upload",
        files={"file": ("whitespace.csv", b"   \n\t \n", "text/csv")},
    )
    assert res_ws.status_code == 400
    assert res_ws.json()["error_code"] == "EMPTY_FILE"

    # Header-only CSV (0 rows)
    res_header_only = client.post(
        "/api/datasets/upload",
        files={"file": ("headers.csv", b"col_a,col_b,col_c\n", "text/csv")},
    )
    assert res_header_only.status_code == 400
    assert res_header_only.json()["error_code"] == "EMPTY_DATASET"

    # Empty Excel workbook
    wb = openpyxl.Workbook()
    buf = io.BytesIO()
    wb.save(buf)
    res_empty_xlsx = client.post(
        "/api/datasets/upload",
        files={"file": ("empty.xlsx", buf.getvalue(), "application/octet-stream")},
    )
    assert res_empty_xlsx.status_code == 400
    assert res_empty_xlsx.json()["error_code"] == "EMPTY_DATASET"


def test_corrupted_files_rejected(client: TestClient) -> None:
    # Corrupted XLSX
    res_bad_xlsx = client.post(
        "/api/datasets/upload",
        files={"file": ("broken.xlsx", b"not-a-real-excel-archive", "application/octet-stream")},
    )
    assert res_bad_xlsx.status_code == 400
    assert res_bad_xlsx.json()["error_code"] == "CORRUPTED_FILE"

    # Binary bytes disguised as CSV
    res_bin_csv = client.post(
        "/api/datasets/upload",
        files={"file": ("fake.csv", b"PK\x03\x04\x00\x01\x02corrupted", "text/csv")},
    )
    assert res_bin_csv.status_code == 400
    assert res_bin_csv.json()["error_code"] == "CORRUPTED_FILE"


def test_file_size_limit_enforced(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("VARIANALYST_MAX_UPLOAD_MB", "0.001")  # ~1048 bytes
    oversized_csv = ("a,b\n" + ("1,2\n" * 600)).encode("utf-8")

    res = client.post(
        "/api/datasets/upload",
        files={"file": ("big.csv", oversized_csv, "text/csv")},
    )
    assert res.status_code == 413
    assert res.json()["error_code"] == "FILE_TOO_LARGE"


def test_quality_detection_missing_duplicates_constant_and_suspicious_types(
    client: TestClient,
) -> None:
    # 6 rows:
    # - row 2 and row 3 are exact duplicates
    # - 'mostly_missing' has 4/6 missing (66.7% -> high severity)
    # - 'price_text' has 1/6 missing because Pandas treats 'N/A' as NaN (5 total missing across 2 columns)
    # - 'constant_col' has only "ACTIVE"
    # - 'price_text' has numeric values formatted as text with currency symbols -> recommendation
    # - 'event_date' has ISO date strings stored as text -> recommendation
    csv_content = (
        "record_id,mostly_missing,constant_col,price_text,event_date\n"
        "1,,ACTIVE,$1200,2026-01-01\n"
        "2,ok,ACTIVE,$850,2026-01-02\n"
        "2,ok,ACTIVE,$850,2026-01-02\n"
        "4,,ACTIVE,$430,2026-01-04\n"
        "5,,ACTIVE,$910,2026-01-05\n"
        "6,,ACTIVE,N/A,2026-01-06\n"
    ).encode("utf-8")

    upload_res = client.post(
        "/api/datasets/upload",
        files={"file": ("quality_case.csv", csv_content, "text/csv")},
    )
    assert upload_res.status_code == 201
    dataset_id = upload_res.json()["dataset_id"]

    quality_res = client.get(f"/api/datasets/{dataset_id}/quality")
    assert quality_res.status_code == 200
    quality = quality_res.json()

    # Verified missing values (4 in 'mostly_missing' + 1 from 'N/A' in 'price_text' = 5)
    assert quality["missing_summary"]["total_missing_values"] == 5
    assert quality["missing_summary"]["columns_with_missing"] == 2
    assert quality["missing_summary"]["high_missing_columns_count"] == 1

    # Verified duplicates
    assert quality["duplicate_summary"]["duplicate_row_count"] == 1
    assert quality["duplicate_summary"]["unique_rows"] == 5

    # Verified constant columns ('mostly_missing' only has "ok" non-null; 'constant_col' only has "ACTIVE")
    constant_col_names = {item["column"] for item in quality["constant_columns"]}
    assert constant_col_names == {"mostly_missing", "constant_col"}

    # Detected issues vs recommendations separation
    detected_categories = {item["category"] for item in quality["detected_issues"]}
    assert "missing_values" in detected_categories
    assert "duplicate_records" in detected_categories
    assert "constant_column" in detected_categories
    assert "suspicious_data_type" not in detected_categories

    rec_categories = {item["category"] for item in quality["recommendations"]}
    assert "suspicious_data_type" in rec_categories
    suspicious_cols = {
        item["column"]
        for item in quality["recommendations"]
        if item["category"] == "suspicious_data_type"
    }
    assert "price_text" in suspicious_cols
    assert "event_date" in suspicious_cols


def test_invalid_and_missing_dataset_ids(client: TestClient) -> None:
    bad_id_res = client.get("/api/datasets/not-a-valid-id")
    assert bad_id_res.status_code == 400
    assert bad_id_res.json()["error_code"] == "INVALID_DATASET_ID"

    traversal_res = client.get("/api/datasets/..%2F..%2Fmain.py/profile")
    assert traversal_res.status_code in (400, 404)

    missing_id = "0" * 32
    for endpoint in (
        f"/api/datasets/{missing_id}",
        f"/api/datasets/{missing_id}/preview",
        f"/api/datasets/{missing_id}/profile",
        f"/api/datasets/{missing_id}/quality",
    ):
        res = client.get(endpoint)
        assert res.status_code == 404
        assert res.json()["error_code"] == "DATASET_NOT_FOUND"


def test_workspace_summary_counts(client: TestClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("VARIANALYST_ANALYSIS_DIR", str(tmp_path / "analysis"))
    monkeypatch.setenv("VARIANALYST_PREPARED_DIR", str(tmp_path / "prepared"))
    monkeypatch.setenv("VARIANALYST_CLEANING_DIR", str(tmp_path / "cleaning"))
    monkeypatch.setenv("VARIANALYST_ML_DIR", str(tmp_path / "ml"))

    empty_summary = client.get("/api/workspace/summary")
    assert empty_summary.status_code == 200
    assert empty_summary.json()["counts"]["total_datasets"] == 0
    assert empty_summary.json()["counts"]["available_ml_models"] == 0

    upload_res = client.post(
        "/api/datasets/upload",
        files={"file": ("ws_test.csv", b"a,b\n1,2\n3,4\n", "text/csv")},
    )
    assert upload_res.status_code == 201
    populated = client.get("/api/workspace/summary")
    assert populated.status_code == 200
    assert populated.json()["counts"]["total_datasets"] == 1
