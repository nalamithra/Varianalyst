"""Pydantic schemas and security guards for Phase 7 autonomous agent orchestration."""

from __future__ import annotations

import re
from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator

from app.cleaning_engine.schemas import CleaningPipelineRequest

UNSAFE_INSTRUCTION_PATTERNS = (
    re.compile(r"\b(__import__|eval|exec|compile|subprocess|os\.system|popen)\b", re.IGNORECASE),
    re.compile(r"\b(import\s+os|import\s+sys|import\s+subprocess|from\s+os\s+import)\b", re.IGNORECASE),
    re.compile(r"\b(rm\s+-rf|del\s+/f|powershell|cmd\.exe|bash\s+-c|sh\s+-c)\b", re.IGNORECASE),
    re.compile(r"(;|&&|\|\|)\s*(rm|del|curl|wget|python|bash|powershell)\b", re.IGNORECASE),
    re.compile(r"(\.\./|\.\.\\|/etc/passwd|c:\\windows)", re.IGNORECASE),
    re.compile(r"`[^`]+`"),
)


def validate_safe_instruction(instruction: str) -> str:
    """Reject instructions attempting arbitrary code execution, shell commands, or path traversal."""
    cleaned = instruction.strip()
    if len(cleaned) < 2:
        raise ValueError("Instruction must be at least 2 characters long.")
    for pattern in UNSAFE_INSTRUCTION_PATTERNS:
        if pattern.search(cleaned):
            raise ValueError(
                "Instruction rejected: arbitrary code execution, shell commands, and path traversal are not permitted."
            )
    return cleaned


class AgentPlanRequest(BaseModel):
    """User request to plan an autonomous analytics workflow."""

    instruction: str = Field(..., min_length=2, max_length=1000)
    target_column: str | None = None
    feature_columns: list[str] | None = None
    task_type: Literal["auto", "classification", "regression"] = "auto"
    authorize_ml: bool = False
    authorize_cleaning: bool = False
    cleaning_operations: CleaningPipelineRequest | None = None
    ml_models: list[str] | None = None
    max_retries: int = Field(default=1, ge=0, le=3)

    @model_validator(mode="after")
    def validate_instruction_safety(self) -> AgentPlanRequest:
        self.instruction = validate_safe_instruction(self.instruction)
        return self


class AgentRunRequest(AgentPlanRequest):
    """User request to plan and execute (or execute an existing) workflow."""

    workflow_id: str | None = None


class PlannedStep(BaseModel):
    """Single validated step in an execution plan."""

    step_id: str = Field(..., min_length=1)
    tool_name: str = Field(..., min_length=1)
    description: str = Field(..., min_length=1)
    depends_on: list[str] = Field(default_factory=list)
    parameters: dict[str, Any] = Field(default_factory=dict)
    expected_output: str = Field(..., min_length=1)
    retryable: bool = True


class WorkflowPlan(BaseModel):
    """Validated dependency-ordered workflow plan."""

    workflow_id: str = Field(..., min_length=32, max_length=32)
    dataset_id: str = Field(..., min_length=32, max_length=32)
    user_instruction: str
    planning_mode: Literal["deterministic_rule_based"] = "deterministic_rule_based"
    detected_intents: list[str]
    steps: list[PlannedStep] = Field(..., min_length=1)
    risks_and_limitations: list[str] = Field(default_factory=list)
    created_at: str

    @model_validator(mode="after")
    def validate_acyclic_dependencies(self) -> WorkflowPlan:
        seen_ids: set[str] = set()
        for step in self.steps:
            if step.step_id in seen_ids:
                raise ValueError(f"Duplicate step_id '{step.step_id}' in workflow plan.")
            for dep in step.depends_on:
                if dep not in seen_ids:
                    raise ValueError(
                        f"Step '{step.step_id}' depends on '{dep}', which does not precede it."
                    )
            seen_ids.add(step.step_id)
        return self
