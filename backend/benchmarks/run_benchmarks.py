"""Reproducible Phase 9 performance and ML accuracy benchmark runner for Varianalyst."""

from __future__ import annotations

import json
import os
import platform
import sys
import tempfile
import time
import tracemalloc
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import Settings, get_settings  # noqa: E402
from app.main import app  # noqa: E402


def _build_benchmark_csv(n_rows: int, n_num_features: int, seed: int) -> bytes:
    rng = np.random.default_rng(seed)
    data: dict[str, Any] = {}
    signal = np.zeros(n_rows, dtype="float64")
    for idx in range(n_num_features):
        vals = rng.normal(loc=50.0 + idx * 5.0, scale=12.0, size=n_rows)
        if idx < 3:
            signal += (vals - np.mean(vals)) / np.std(vals) * (0.9 - idx * 0.2)
        # Inject 3% missing values into first 2 columns
        if idx < 2:
            mask = rng.random(n_rows) < 0.03
            col_series = pd.Series(vals, dtype="float64")
            col_series[mask] = np.nan
            data[f"num_{idx + 1}"] = col_series
        else:
            data[f"num_{idx + 1}"] = np.round(vals, 4)

    cats_a = rng.choice(["north", "south", "east", "west"], size=n_rows)
    cats_b = rng.choice(["alpha", "beta", "gamma"], size=n_rows)
    data["region"] = cats_a
    data["tier"] = cats_b

    logits = signal + np.where(cats_a == "north", 0.6, -0.2) + rng.normal(0, 0.4, size=n_rows)
    data["target_class"] = np.where(logits > np.median(logits), "positive", "negative")

    df = pd.DataFrame(data)
    # Add 1% duplicate rows
    dup_count = max(2, n_rows // 100)
    df = pd.concat([df, df.iloc[:dup_count]], ignore_index=True)
    return df.to_csv(index=False).encode("utf-8")


def _benchmark_dataset(
    *,
    name: str,
    n_rows: int,
    n_num_features: int,
    seed: int,
) -> dict[str, Any]:
    csv_bytes = _build_benchmark_csv(n_rows=n_rows, n_num_features=n_num_features, seed=seed)
    timings_ms: dict[str, float] = {}
    peak_mem_mb: dict[str, float] = {}

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_path = Path(tmpdir)
        bench_settings = Settings(
            max_upload_mb=50.0,
            upload_dir=(tmp_path / "datasets").resolve(),
            metadata_dir=(tmp_path / "metadata").resolve(),
            analysis_dir=(tmp_path / "analysis").resolve(),
            prepared_dir=(tmp_path / "prepared").resolve(),
            cleaning_dir=(tmp_path / "cleaning").resolve(),
            ml_dir=(tmp_path / "ml").resolve(),
            verification_dir=(tmp_path / "verification").resolve(),
            agent_dir=(tmp_path / "agents").resolve(),
        )
        app.dependency_overrides[get_settings] = lambda: bench_settings
        try:
            with TestClient(app) as client:
                def _measure(stage: str, fn):
                    tracemalloc.start()
                    t0 = time.perf_counter()
                    res = fn()
                    elapsed = (time.perf_counter() - t0) * 1000.0
                    _curr, peak = tracemalloc.get_traced_memory()
                    tracemalloc.stop()
                    timings_ms[stage] = round(elapsed, 2)
                    peak_mem_mb[stage] = round(peak / (1024 * 1024), 2)
                    return res

                up_res = _measure(
                    "phase2_upload_and_profile",
                    lambda: client.post(
                        "/api/datasets/upload",
                        files={"file": (f"{name}.csv", csv_bytes, "text/csv")},
                    ),
                )
                assert up_res.status_code == 201, up_res.text
                up_body = up_res.json()
                ds_id = up_body["dataset_id"]

                an_res = _measure(
                    "phase3_statistical_analysis",
                    lambda: client.post(f"/api/datasets/{ds_id}/analysis/run"),
                )
                assert an_res.status_code == 200, an_res.text

                clean_res = _measure(
                    "phase4_data_cleaning",
                    lambda: client.post(
                        f"/api/datasets/{ds_id}/cleaning/run",
                        json={
                            "drop_missing": {
                                "drop_columns": [],
                                "drop_rows_any_missing": False,
                                "drop_rows_subset": [],
                            },
                            "imputations": [
                                {"column": "num_1", "strategy": "median"},
                                {"column": "num_2", "strategy": "median"},
                            ],
                            "duplicates": {"remove_duplicates": True, "subset": None, "keep": "first"},
                            "type_conversions": [],
                            "categorical_standardisation": [],
                            "outlier_treatments": [],
                            "numerical_scaling": [{"column": "num_1", "method": "standard"}],
                            "output_format": "csv",
                        },
                    ),
                )
                assert clean_res.status_code == 200, clean_res.text
                prep_id = clean_res.json()["prepared_dataset_id"]

                ml_res = _measure(
                    "phase5_ml_training_and_cv",
                    lambda: client.post(
                        f"/api/datasets/{prep_id}/ml/train",
                        json={
                            "target_column": "target_class",
                            "task_type": "classification",
                            "test_size": 0.2,
                            "random_state": seed,
                            "enable_cv": True,
                            "cv_folds": 5,
                        },
                    ),
                )
                assert ml_res.status_code == 200, ml_res.text
                ml_body = ml_res.json()

                ver_res = _measure(
                    "phase6_evidence_verification",
                    lambda: client.post(f"/api/datasets/{ds_id}/verification/run"),
                )
                assert ver_res.status_code == 200, ver_res.text
                ver_body = ver_res.json()

                agent_res = _measure(
                    "phase7_full_agent_workflow",
                    lambda: client.post(
                        f"/api/datasets/{ds_id}/agent/run",
                        json={
                            "instruction": "Analyze dataset, prepare safely, train baseline ML model for target_class, and verify.",
                            "target_column": "target_class",
                            "authorize_cleaning": True,
                            "authorize_ml": True,
                        },
                    ),
                )
                assert agent_res.status_code == 200, agent_res.text

                return {
                    "dataset_name": name,
                    "input_size_bytes": len(csv_bytes),
                    "rows": up_body["summary"]["row_count"],
                    "columns": up_body["summary"]["column_count"],
                    "timings_ms": timings_ms,
                    "peak_traced_python_mb": peak_mem_mb,
                    "ml_comparison": {
                        "primary_metric": ml_body["comparison"]["primary_metric"],
                        "dummy_baseline_score": ml_body["comparison"]["dummy_baseline_score"],
                        "best_model_name": ml_body["comparison"]["best_model_name"],
                        "best_model_score": ml_body["comparison"]["best_model_score"],
                        "leaderboard": [
                            {
                                "model": item["model_name"],
                                "primary_score": item["primary_score"],
                                "accuracy": item["metrics"].get("accuracy"),
                                "cv_mean": item["cv_mean"],
                                "beats_dummy": item["beats_dummy_baseline"],
                            }
                            for item in ml_body["comparison"]["leaderboard"]
                        ],
                    },
                    "verification_summary": {
                        "overall_status": ver_body["overall_status"],
                        "total_checks": ver_body["total_checks"],
                        "passed_checks": ver_body["passed_checks"],
                        "failed_checks": ver_body["failed_checks"],
                    },
                }
        finally:
            app.dependency_overrides.clear()


def main() -> None:
    report = {
        "environment": {
            "os": platform.platform(),
            "python": sys.version.split()[0],
            "cpu_count": os.cpu_count(),
            "processor": platform.processor(),
        },
        "benchmarks": [
            _benchmark_dataset(name="small_500x9", n_rows=500, n_num_features=6, seed=42),
            _benchmark_dataset(name="medium_10000x13", n_rows=10000, n_num_features=10, seed=42),
        ],
    }
    out_path = Path(__file__).resolve().parent / "latest_benchmark.json"
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
