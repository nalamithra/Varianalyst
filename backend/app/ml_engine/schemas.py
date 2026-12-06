"""Pydantic schemas for Phase 5 Machine Learning configuration and validation."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, model_validator

CLASSIFICATION_MODEL_NAMES = (
    "dummy_classifier",
    "logistic_regression",
    "decision_tree_classifier",
    "random_forest_classifier",
)

REGRESSION_MODEL_NAMES = (
    "dummy_regressor",
    "linear_regression",
    "decision_tree_regressor",
    "random_forest_regressor",
)


class MLTrainRequest(BaseModel):
    """Validated training request for Phase 5 supervised baseline modeling."""

    target_column: str = Field(..., min_length=1)
    feature_columns: list[str] | None = None
    task_type: Literal["auto", "classification", "regression"] = "auto"
    models: list[str] | None = None
    test_size: float = Field(default=0.2, ge=0.1, le=0.5)
    random_state: int = Field(default=42, ge=0, le=999999)
    numeric_imputation: Literal["mean", "median"] = "median"
    categorical_imputation: Literal["most_frequent", "constant"] = "most_frequent"
    scaling_strategy: Literal["standard", "minmax", "robust", "none"] = "standard"
    enable_cv: bool = True
    cv_folds: int = Field(default=5, ge=2, le=10)

    @model_validator(mode="after")
    def validate_feature_target_separation(self) -> MLTrainRequest:
        if self.feature_columns is not None:
            deduped = list(dict.fromkeys(self.feature_columns))
            if not deduped:
                raise ValueError("feature_columns cannot be empty when explicitly specified.")
            if self.target_column in deduped:
                raise ValueError(
                    f"target_column '{self.target_column}' cannot also be included in feature_columns."
                )
            self.feature_columns = deduped
        return self
