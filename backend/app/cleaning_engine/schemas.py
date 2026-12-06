"""Validated Pydantic request models for Phase 4 cleaning operations."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, model_validator


class DropMissingConfig(BaseModel):
    """Explicit missing-row or missing-column drop options."""

    drop_columns: list[str] = Field(default_factory=list)
    drop_rows_any_missing: bool = False
    drop_rows_subset: list[str] = Field(default_factory=list)


class ImputationRule(BaseModel):
    """Per-column missing-value imputation configuration."""

    column: str = Field(..., min_length=1)
    strategy: Literal["mean", "median", "mode", "constant"]
    fill_value: str | int | float | bool | None = None

    @model_validator(mode="after")
    def validate_constant_fill(self) -> ImputationRule:
        if self.strategy == "constant" and self.fill_value is None:
            raise ValueError(
                f"fill_value must be provided when strategy='constant' for column '{self.column}'."
            )
        return self


class DuplicateConfig(BaseModel):
    """Explicit duplicate row removal configuration."""

    remove_duplicates: bool = False
    subset: list[str] | None = None
    keep: Literal["first", "last"] = "first"


class TypeConversionRule(BaseModel):
    """Safe explicit data-type conversion rule for a column."""

    column: str = Field(..., min_length=1)
    target_type: Literal["int", "float", "numeric", "string", "boolean", "datetime"]


class CategoricalStandardisationRule(BaseModel):
    """Configurable text standardisation rule for categorical columns."""

    column: str = Field(..., min_length=1)
    strip_whitespace: bool = True
    normalize_whitespace: bool = True
    case: Literal["none", "lower", "upper", "title"] = "none"
    normalize_missing_tokens: bool = False


class OutlierTreatmentRule(BaseModel):
    """Optional Tukey IQR capping rule for numerical columns."""

    column: str = Field(..., min_length=1)
    method: Literal["iqr_cap"] = "iqr_cap"
    iqr_multiplier: float = Field(default=1.5, gt=0.0, le=10.0)


class ScalingRule(BaseModel):
    """Optional scikit-learn numerical scaling rule."""

    column: str = Field(..., min_length=1)
    method: Literal["minmax", "standard", "robust"]
    feature_range: tuple[float, float] = (0.0, 1.0)

    @model_validator(mode="after")
    def validate_feature_range(self) -> ScalingRule:
        if self.method == "minmax" and self.feature_range[0] >= self.feature_range[1]:
            raise ValueError(
                f"MinMax feature_range min must be less than max for column '{self.column}'."
            )
        return self


class CleaningPipelineRequest(BaseModel):
    """Complete request payload for running the reproducible Phase 4 cleaning pipeline."""

    drop_missing: DropMissingConfig = Field(default_factory=DropMissingConfig)
    imputations: list[ImputationRule] = Field(default_factory=list)
    duplicates: DuplicateConfig = Field(default_factory=DuplicateConfig)
    type_conversions: list[TypeConversionRule] = Field(default_factory=list)
    categorical_standardisation: list[CategoricalStandardisationRule] = Field(default_factory=list)
    outlier_treatments: list[OutlierTreatmentRule] = Field(default_factory=list)
    numerical_scaling: list[ScalingRule] = Field(default_factory=list)
    output_format: Literal["csv", "xlsx"] | None = None
