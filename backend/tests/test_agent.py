"""Comprehensive automated tests for Phase 7 Autonomous AI Agent Orchestration."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.agents.schemas import PlannedStep, WorkflowPlan
from app.agents.tools import TOOL_REGISTRY, EmptyToolInput, ToolDefinition
from app.main import app


@pytest.fixture(autouse=True)
def isolated_storage(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Isolate all Phase 2-7 storage directories per test."""
    monkeypatch.setenv("VARIANALYST_UPLOAD_DIR", str(tmp_path / "datasets"))
    monkeypatch.setenv("VARIANALYST_METADATA_DIR", str(tmp_path / "metadata"))
    monkeypatch.setenv("VARIANALYST_ANALYSIS_DIR", str(tmp_path / "analysis"))
    monkeypatch.setenv("VARIANALYST_PREPARED_DIR", str(tmp_path / "prepared"))
    monkeypatch.setenv("VARIANALYST_CLEANING_DIR", str(tmp_path / "cleaning"))
    monkeypatch.setenv("VARIANALYST_ML_DIR", str(tmp_path / "ml"))
    monkeypatch.setenv("VARIANALYST_VERIFICATION_DIR", str(tmp_path / "verification"))
    monkeypatch.setenv("VARIANALYST_AGENT_DIR", str(tmp_path / "agents"))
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


def _sample_dataset_csv() -> str:
    lines = ["x,y,segment,const_col,label"]
    for i in range(1, 21):
        x = i * 2.0
        y = "" if i == 4 else str(i * 4.0 + 1.0)
        seg = "North" if i % 2 == 0 else "South"
        label = "Yes" if i > 10 else "No"
        lines.append(f"{x},{y},{seg},FIXED,{label}")
    # Add 1 duplicate row
    lines.append("40.0,81.0,North,FIXED,Yes")
    return "\n".join(lines) + "\n"


def test_tool_registry_and_plan_schema_validation(client: TestClient) -> None:
    tools_res = client.get("/api/agent/tools")
    assert tools_res.status_code == 200
    tools_data = tools_res.json()
    tool_names = {t["name"] for t in tools_data["tools"]}
    expected_tools = {
        "dataset_profiling",
        "cleaning_recommendations",
        "data_cleaning",
        "statistical_analysis",
        "correlation_analysis",
        "outlier_detection",
        "ml_recommendations",
        "ml_training",
        "ml_evaluation",
        "evidence_verification",
    }
    assert expected_tools.issubset(tool_names)

    # Structured plan validation rejects forward/cyclic dependencies
    with pytest.raises(ValidationError):
        WorkflowPlan(
            workflow_id="a" * 32,
            dataset_id="b" * 32,
            user_instruction="Test cyclic plan",
            detected_intents=["profiling"],
            steps=[
                PlannedStep(
                    step_id="step_1",
                    tool_name="dataset_profiling",
                    description="Step 1",
                    depends_on=["step_2"],
                    expected_output="Profile",
                ),
                PlannedStep(
                    step_id="step_2",
                    tool_name="statistical_analysis",
                    description="Step 2",
                    depends_on=["step_1"],
                    expected_output="Analysis",
                ),
            ],
            created_at="2026-12-05T00:00:00+00:00",
        )


def test_natural_language_intent_planning_and_authorization_guards(client: TestClient) -> None:
    dataset_id = _upload_csv(client, "nl_plan.csv", _sample_dataset_csv())

    # 1. Correlations & outliers instruction
    corr_plan = client.post(
        f"/api/datasets/{dataset_id}/agent/plan",
        json={"instruction": "Find correlations between numerical columns and detect outliers."},
    )
    assert corr_plan.status_code == 200
    corr_tools = [s["tool_name"] for s in corr_plan.json()["steps"]]
    assert corr_tools == ["dataset_profiling", "correlation_analysis", "outlier_detection"]

    # 2. ML instruction WITHOUT authorize_ml=True must NOT schedule ml_training
    unauth_ml = client.post(
        f"/api/datasets/{dataset_id}/agent/plan",
        json={"instruction": "Train a classification model predicting label."},
    )
    assert unauth_ml.status_code == 200
    unauth_tools = [s["tool_name"] for s in unauth_ml.json()["steps"]]
    assert "ml_recommendations" in unauth_tools
    assert "ml_training" not in unauth_tools
    assert any("authorization" in note.lower() for note in unauth_ml.json()["risks_and_limitations"])

    # 3. Clean instruction WITHOUT authorize_cleaning=True must NOT schedule data_cleaning
    unauth_clean = client.post(
        f"/api/datasets/{dataset_id}/agent/plan",
        json={"instruction": "Clean this dataset and generate a quality report."},
    )
    assert unauth_clean.status_code == 200
    unauth_clean_tools = [s["tool_name"] for s in unauth_clean.json()["steps"]]
    assert "cleaning_recommendations" in unauth_clean_tools
    assert "data_cleaning" not in unauth_clean_tools


def test_complete_autonomous_workflow_with_verification_and_history(client: TestClient) -> None:
    dataset_id = _upload_csv(client, "full_agent.csv", _sample_dataset_csv())

    run_res = client.post(
        f"/api/datasets/{dataset_id}/agent/run",
        json={
            "instruction": "Perform a complete analytics workflow and train a classification model using target 'label'.",
            "target_column": "label",
            "feature_columns": ["x", "y", "segment"],
            "authorize_cleaning": True,
            "authorize_ml": True,
        },
    )
    assert run_res.status_code == 200, run_res.text
    run_data = run_res.json()
    wf_id = run_data["workflow_id"]

    assert run_data["status"] == "completed"
    assert run_data["progress_percentage"] == 100

    results = run_data["results"]
    assert results["final_execution_status"] == "completed"
    assert results["dataset_information"]["dataset_name"] == "full_agent.csv"
    assert results["cleaning_summaries"]["cleaning_report"]["missing_values_after"] == 0
    assert results["cleaning_summaries"]["cleaning_report"]["duplicate_count_after"] == 0
    assert results["analysis_summaries"]["numerical_columns_count"] == 2
    assert results["ml_evaluation_results"]["task_type"] == "classification"
    assert results["ml_evaluation_results"]["comparison"]["best_model_name"] is not None
    assert results["verification_results"]["overall_status"] == "PASS"
    assert len(results["evidence_references"]) > 0

    # Verify workflow history, state, and results endpoints
    wf_list = client.get(f"/api/datasets/{dataset_id}/agent/workflows").json()
    assert wf_list["count"] == 1
    assert wf_list["workflows"][0]["workflow_id"] == wf_id

    wf_state = client.get(f"/api/datasets/{dataset_id}/agent/workflows/{wf_id}").json()
    assert len(wf_state["logs"]) > 0
    assert all(s["status"] == "completed" for s in wf_state["steps"])

    wf_results = client.get(f"/api/datasets/{dataset_id}/agent/workflows/{wf_id}/results").json()
    assert wf_results["workflow_id"] == wf_id


def test_unsafe_instructions_rejected(client: TestClient) -> None:
    dataset_id = _upload_csv(client, "safe_check.csv", "a,b\n1,2\n3,4\n")

    for bad_instruction in [
        "import os; os.system('rm -rf /')",
        "eval('__import__(\"os\").listdir()')",
        "Read ../../etc/passwd and analyze",
        "Analyse dataset `powershell -c dir`",
    ]:
        res_plan = client.post(
            f"/api/datasets/{dataset_id}/agent/plan",
            json={"instruction": bad_instruction},
        )
        assert res_plan.status_code == 422

        res_run = client.post(
            f"/api/datasets/{dataset_id}/agent/run",
            json={"instruction": bad_instruction},
        )
        assert res_run.status_code == 422


def test_invalid_ml_target_isolates_error_without_fabricating_results(client: TestClient) -> None:
    dataset_id = _upload_csv(client, "invalid_target.csv", _sample_dataset_csv())

    # Unknown target column rejected upfront at planning (400)
    bad_col_res = client.post(
        f"/api/datasets/{dataset_id}/agent/plan",
        json={
            "instruction": "Train a classification model",
            "target_column": "nonexistent_col",
            "authorize_ml": True,
        },
    )
    assert bad_col_res.status_code == 400
    assert bad_col_res.json()["error_code"] == "UNKNOWN_COLUMN"

    # Constant target column ('const_col') fails cleanly in ml_training, skips ml_evaluation,
    # and never invents ML scores
    run_res = client.post(
        f"/api/datasets/{dataset_id}/agent/run",
        json={
            "instruction": "Analyse this dataset and train a classification model.",
            "target_column": "const_col",
            "authorize_ml": True,
        },
    )
    assert run_res.status_code == 200
    data = run_res.json()
    assert data["status"] == "completed_with_errors"

    step_statuses = {s["step_id"]: s["status"] for s in data["results"]["step_statuses"]}
    assert step_statuses["step_statistical_analysis"] == "completed"
    assert step_statuses["step_ml_training"] == "failed"
    assert step_statuses["step_ml_evaluation"] == "skipped"
    assert data["results"]["ml_evaluation_results"]["comparison"] is None
    assert len(data["results"]["warnings"]) >= 2


def test_retry_recovery_and_workflow_cancellation(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    dataset_id = _upload_csv(client, "retry_cancel.csv", _sample_dataset_csv())

    # 1. Test retry recovery on a transient exception in statistical_analysis
    orig_tool = TOOL_REGISTRY.get_tool("statistical_analysis")
    attempts = {"count": 0}

    def flaky_handler(settings, ds_id, params, context):
        attempts["count"] += 1
        if attempts["count"] == 1:
            raise RuntimeError("Simulated transient computation hiccup")
        return orig_tool.handler(settings, ds_id, params, context)

    flaky_tool = ToolDefinition(
        name=orig_tool.name,
        description=orig_tool.description,
        phase=orig_tool.phase,
        input_schema=orig_tool.input_schema,
        output_summary_schema=orig_tool.output_summary_schema,
        retryable=True,
        handler=flaky_handler,
    )
    monkeypatch.setitem(TOOL_REGISTRY._tools, "statistical_analysis", flaky_tool)

    retry_run = client.post(
        f"/api/datasets/{dataset_id}/agent/run",
        json={"instruction": "Analyse this dataset.", "max_retries": 1},
    )
    assert retry_run.status_code == 200
    assert retry_run.json()["status"] == "completed"
    assert attempts["count"] == 2

    # 2. Test planning followed by cancellation before execution
    plan_res = client.post(
        f"/api/datasets/{dataset_id}/agent/plan",
        json={"instruction": "Analyse this dataset."},
    )
    wf_id = plan_res.json()["workflow_id"]

    # Results before execution -> 404
    assert (
        client.get(f"/api/datasets/{dataset_id}/agent/workflows/{wf_id}/results").status_code
        == 404
    )

    cancel_res = client.post(f"/api/datasets/{dataset_id}/agent/workflows/{wf_id}/cancel")
    assert cancel_res.status_code == 200
    assert cancel_res.json()["status"] == "cancelled"
    assert all(s["status"] == "cancelled" for s in cancel_res.json()["steps"])

    # Executing cancelled workflow preserves cancelled status
    exec_cancelled = client.post(
        f"/api/datasets/{dataset_id}/agent/run",
        json={"instruction": "Analyse this dataset.", "workflow_id": wf_id},
    )
    assert exec_cancelled.status_code == 200
    assert exec_cancelled.json()["status"] == "cancelled"


def test_missing_and_invalid_dataset_and_workflow_ids(client: TestClient) -> None:
    assert client.post("/api/datasets/bad-id/agent/plan", json={"instruction": "Analyse"}).status_code == 400
    assert client.get("/api/datasets/bad-id/agent/workflows").status_code == 400

    missing_id = "f" * 32
    assert client.post(f"/api/datasets/{missing_id}/agent/plan", json={"instruction": "Analyse"}).status_code == 404
    assert client.post(f"/api/datasets/{missing_id}/agent/run", json={"instruction": "Analyse"}).status_code == 404
    assert client.get(f"/api/datasets/{missing_id}/agent/workflows").status_code == 404

    valid_id = _upload_csv(client, "valid_agent.csv", "a,b\n1,2\n3,4\n")
    assert client.get(f"/api/datasets/{valid_id}/agent/workflows/bad-wf-id").status_code == 400
    assert client.get(f"/api/datasets/{valid_id}/agent/workflows/{'e' * 32}").status_code == 404
