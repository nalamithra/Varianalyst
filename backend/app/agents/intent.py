"""Natural-language intent interpreter for Varianalyst Phase 7."""

from __future__ import annotations

import re
from typing import Any

TARGET_QUOTED_PATTERN = re.compile(
    r"(?:target(?:\s+column)?(?:\s+is|\s*=|\s+as|\s*:)?\s+|predict(?:ing)?\s+)['\"]([A-Za-z0-9_ .-]+)['\"]",
    re.IGNORECASE,
)
TARGET_UNQUOTED_PATTERN = re.compile(
    r"(?:target(?:\s+column)?\s*(?:is|=|:)\s*|predict(?:ing)?\s+)([A-Za-z0-9_]+)",
    re.IGNORECASE,
)


def interpret_instruction(
    instruction: str,
    *,
    available_columns: list[str],
    explicit_target: str | None = None,
) -> dict[str, Any]:
    """Deterministically parse natural-language instruction into structured analytics intents."""
    text = instruction.lower()
    intents: list[str] = []

    is_full = any(
        kw in text
        for kw in (
            "complete analytics workflow",
            "complete workflow",
            "full analytics",
            "full workflow",
            "end-to-end",
            "end to end",
            "everything",
        )
    )

    if is_full:
        intents = [
            "profiling",
            "cleaning_recommendations",
            "cleaning",
            "statistical_analysis",
            "correlations",
            "outliers",
            "ml_recommendations",
            "verification",
        ]
        if any(
            kw in text
            for kw in (
                "classification",
                "regression",
                "train",
                "machine learning",
                "predict",
                "compare models",
                "compare regression",
                "compare classification",
                "baseline model",
            )
        ):
            intents.append("ml_modeling")
    else:
        if any(kw in text for kw in ("profile", "profil", "overview", "schema", "inspect")):
            intents.append("profiling")

        if any(
            kw in text
            for kw in (
                "missing value",
                "missing values",
                "recommend cleaning",
                "cleaning recommendation",
                "data quality",
                "quality report",
                "duplicates",
            )
        ):
            intents.append("cleaning_recommendations")

        if any(kw in text for kw in ("clean this dataset", "clean dataset", "clean the dataset", "prepare dataset", "standardise", "standardize", "impute")):
            if "cleaning_recommendations" not in intents:
                intents.append("cleaning_recommendations")
            intents.append("cleaning")

        if any(kw in text for kw in ("correlat", "relationship", "pearson", "spearman")):
            intents.append("correlations")

        if any(kw in text for kw in ("outlier", "anomal", "iqr")):
            intents.append("outliers")

        if any(kw in text for kw in ("analy", "summari", "statistic", "distribution", "insight", "date")):
            intents.append("statistical_analysis")

        if any(
            kw in text
            for kw in (
                "classification",
                "regression",
                "train",
                "machine learning",
                "predict",
                "compare models",
                "compare regression",
                "compare classification",
                "baseline model",
            )
        ):
            intents.append("ml_recommendations")
            intents.append("ml_modeling")

        if any(kw in text for kw in ("verif", "audit", "evidence", "check integrity", "recompute")):
            intents.append("verification")

    # Default analytical workflow if general instruction matched nothing specific
    if not intents:
        intents = ["profiling", "statistical_analysis", "verification"]

    # Detect requested ML task hint
    requested_ml_task = "auto"
    if "classification" in text or "classify" in text or "classifier" in text:
        requested_ml_task = "classification"
    elif "regression" in text or "regressor" in text:
        requested_ml_task = "regression"

    # Resolve target column from explicit argument or natural-language phrasing
    inferred_target = explicit_target
    if not inferred_target:
        m_quoted = TARGET_QUOTED_PATTERN.search(instruction)
        if m_quoted:
            candidate = m_quoted.group(1).strip()
            if candidate in available_columns:
                inferred_target = candidate
        else:
            m_unquoted = TARGET_UNQUOTED_PATTERN.search(instruction)
            if m_unquoted:
                candidate = m_unquoted.group(1).strip()
                if candidate in available_columns:
                    inferred_target = candidate

    return {
        "intents": list(dict.fromkeys(intents)),
        "requested_ml_task": requested_ml_task,
        "inferred_target_column": inferred_target,
    }
