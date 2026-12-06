"""Evidence-verified automated insights and limitations generator."""

from __future__ import annotations

from typing import Any

import pandas as pd

CATEGORY_DOMINANCE_THRESHOLD_PCT = 60.0
HIGH_SKEW_THRESHOLD = 1.0


def generate_automated_insights(
    df: pd.DataFrame,
    *,
    dataset_overview: dict[str, Any],
    numerical_analysis: dict[str, Any],
    categorical_analysis: dict[str, Any],
    correlation_analysis: dict[str, Any],
    outlier_analysis: dict[str, Any],
    date_analysis: dict[str, Any],
    high_missing_threshold_pct: float = 20.0,
) -> tuple[list[dict[str, Any]], list[str]]:
    """Generate evidence-backed insights and explicit analytical warnings/limitations."""
    insights: list[dict[str, Any]] = []
    warnings: list[str] = []

    row_count = int(dataset_overview["row_count"])

    # 1. Missing-value insights across all columns
    for col in df.columns:
        col_name = str(col)
        missing_count = int(df[col].isna().sum())
        missing_pct = round((missing_count / row_count) * 100, 2) if row_count > 0 else 0.0
        if missing_pct >= high_missing_threshold_pct and missing_count > 0:
            insights.append(
                {
                    "id": f"insight_{len(insights) + 1}",
                    "category": "missing_values",
                    "importance": "high" if missing_pct >= 50.0 else "medium",
                    "description": (
                        f"Column '{col_name}' contains a high percentage of missing values "
                        f"({missing_pct}%, {missing_count} of {row_count} rows)."
                    ),
                    "columns": [col_name],
                    "calculated_values": {
                        "missing_count": missing_count,
                        "missing_percentage": missing_pct,
                        "total_rows": row_count,
                    },
                    "method": "null_cell_proportion",
                    "supporting_evidence": (
                        f"{missing_count} null/NaN entries out of {row_count} rows ({missing_pct}%)."
                    ),
                }
            )

    # 2. Correlation insights (strong positive and negative pairs, never claiming causation)
    for pair in correlation_analysis.get("strong_positive_relationships", []):
        col_a = pair["column_a"]
        col_b = pair["column_b"]
        pearson_r = pair["pearson_r"]
        spearman_rho = pair["spearman_rho"]
        overlap = pair["overlapping_rows"]
        method_used = pair["recommended_method"]
        coef = spearman_rho if method_used == "spearman" else pearson_r

        insights.append(
            {
                "id": f"insight_{len(insights) + 1}",
                "category": "correlation",
                "importance": "high",
                "description": (
                    f"'{col_a}' has a strong positive statistical association with '{col_b}' "
                    f"({method_used} = {coef}). This reflects co-variation only and does not imply causation."
                ),
                "columns": [col_a, col_b],
                "calculated_values": {
                    "pearson_r": pearson_r,
                    "pearson_p_value": pair["pearson_p_value"],
                    "spearman_rho": spearman_rho,
                    "spearman_p_value": pair["spearman_p_value"],
                    "overlapping_rows": overlap,
                },
                "method": f"scipy_{method_used}r",
                "supporting_evidence": (
                    f"Pearson r={pearson_r} (p={pair['pearson_p_value']}), "
                    f"Spearman rho={spearman_rho} (p={pair['spearman_p_value']}) across n={overlap} paired rows."
                ),
            }
        )

    for pair in correlation_analysis.get("strong_negative_relationships", []):
        col_a = pair["column_a"]
        col_b = pair["column_b"]
        pearson_r = pair["pearson_r"]
        spearman_rho = pair["spearman_rho"]
        overlap = pair["overlapping_rows"]
        method_used = pair["recommended_method"]
        coef = spearman_rho if method_used == "spearman" else pearson_r

        insights.append(
            {
                "id": f"insight_{len(insights) + 1}",
                "category": "correlation",
                "importance": "high",
                "description": (
                    f"'{col_a}' has a strong negative statistical association with '{col_b}' "
                    f"({method_used} = {coef}). This reflects inverse co-variation only and does not imply causation."
                ),
                "columns": [col_a, col_b],
                "calculated_values": {
                    "pearson_r": pearson_r,
                    "pearson_p_value": pair["pearson_p_value"],
                    "spearman_rho": spearman_rho,
                    "spearman_p_value": pair["spearman_p_value"],
                    "overlapping_rows": overlap,
                },
                "method": f"scipy_{method_used}r",
                "supporting_evidence": (
                    f"Pearson r={pearson_r} (p={pair['pearson_p_value']}), "
                    f"Spearman rho={spearman_rho} (p={pair['spearman_p_value']}) across n={overlap} paired rows."
                ),
            }
        )

    # 3. Outlier insights
    for col_out in outlier_analysis.get("columns", []):
        if col_out.get("outlier_count", 0) > 0:
            col_name = col_out["column"]
            out_cnt = col_out["outlier_count"]
            out_pct = col_out["outlier_percentage"]
            insights.append(
                {
                    "id": f"insight_{len(insights) + 1}",
                    "category": "outliers",
                    "importance": "medium" if out_pct >= 5.0 else "info",
                    "description": (
                        f"Numerical column '{col_name}' contains {out_cnt} potential statistical "
                        f"outlier(s) ({out_pct}% of {col_out['non_null_count']} non-null values) "
                        "using the 1.5×IQR fence rule."
                    ),
                    "columns": [col_name],
                    "calculated_values": {
                        "outlier_count": out_cnt,
                        "outlier_percentage": out_pct,
                        "lower_fence": col_out["lower_fence"],
                        "upper_fence": col_out["upper_fence"],
                        "q1": col_out["q1"],
                        "q3": col_out["q3"],
                        "iqr": col_out["iqr"],
                    },
                    "method": "tukey_iqr_1.5",
                    "supporting_evidence": (
                        f"Values outside [{col_out['lower_fence']}, {col_out['upper_fence']}]; "
                        f"sample outliers: {col_out['sample_outliers'][:5]}."
                    ),
                }
            )

    # 4. Categorical dominance & constant categorical columns
    for cat_col in categorical_analysis.get("columns", []):
        col_name = cat_col["column"]
        most_freq = cat_col.get("most_frequent")
        if cat_col["is_constant"] and cat_col["count"] > 0 and most_freq is not None:
            insights.append(
                {
                    "id": f"insight_{len(insights) + 1}",
                    "category": "constant_column",
                    "importance": "medium",
                    "description": (
                        f"Categorical column '{col_name}' is constant with only a single distinct "
                        f"value ('{most_freq['value']}') across {cat_col['count']} non-null rows."
                    ),
                    "columns": [col_name],
                    "calculated_values": {
                        "unique_count": cat_col["unique_count"],
                        "count": cat_col["count"],
                    },
                    "method": "pandas_value_counts_proportions",
                    "supporting_evidence": (
                        f"1 unique category '{most_freq['value']}' accounts for 100.0% of non-null rows."
                    ),
                }
            )
        elif (
            most_freq is not None
            and cat_col["unique_count"] >= 2
            and most_freq["percentage"] >= CATEGORY_DOMINANCE_THRESHOLD_PCT
        ):
            insights.append(
                {
                    "id": f"insight_{len(insights) + 1}",
                    "category": "categorical_dominance",
                    "importance": "info",
                    "description": (
                        f"Category '{most_freq['value']}' represents a large proportion "
                        f"({most_freq['percentage']}%) of non-null values in '{col_name}'."
                    ),
                    "columns": [col_name],
                    "calculated_values": {
                        "top_category": most_freq["value"],
                        "count": most_freq["count"],
                        "proportion": most_freq["proportion"],
                        "percentage": most_freq["percentage"],
                        "unique_count": cat_col["unique_count"],
                    },
                    "method": "pandas_value_counts_proportions",
                    "supporting_evidence": (
                        f"{most_freq['count']} of {cat_col['count']} non-null rows "
                        f"(proportion={most_freq['proportion']}) across {cat_col['unique_count']} categories."
                    ),
                }
            )

    # 5. Skewness & constant numerical columns
    for num_col in numerical_analysis.get("columns", []):
        col_name = num_col["column"]
        skew = num_col.get("skewness")
        if num_col["is_constant"] and num_col["count"] > 0:
            insights.append(
                {
                    "id": f"insight_{len(insights) + 1}",
                    "category": "constant_column",
                    "importance": "medium",
                    "description": (
                        f"Numerical column '{col_name}' has zero variance (constant value "
                        f"{num_col['mean']}) across {num_col['count']} non-null rows."
                    ),
                    "columns": [col_name],
                    "calculated_values": {
                        "unique_count": num_col["unique_count"],
                        "constant_value": num_col["mean"],
                        "std": num_col["std"],
                    },
                    "method": "pandas_numpy_scipy_descriptive_stats",
                    "supporting_evidence": f"min={num_col['min']}, max={num_col['max']}, std={num_col['std']}.",
                }
            )
        elif skew is not None and abs(skew) >= HIGH_SKEW_THRESHOLD:
            direction = "right-skewed (positive tail)" if skew > 0 else "left-skewed (negative tail)"
            insights.append(
                {
                    "id": f"insight_{len(insights) + 1}",
                    "category": "distribution_skewness",
                    "importance": "info",
                    "description": (
                        f"Numerical column '{col_name}' exhibits a strongly {direction} distribution "
                        f"(skewness = {skew})."
                    ),
                    "columns": [col_name],
                    "calculated_values": {
                        "skewness": skew,
                        "mean": num_col["mean"],
                        "median": num_col["median"],
                    },
                    "method": "scipy_sample_skewness",
                    "supporting_evidence": (
                        f"skewness={skew}; mean={num_col['mean']} vs median={num_col['median']}."
                    ),
                }
            )

    # 6. Date range insights
    for date_col in date_analysis.get("columns", []):
        col_name = date_col["column"]
        insights.append(
            {
                "id": f"insight_{len(insights) + 1}",
                "category": "temporal_range",
                "importance": "info",
                "description": (
                    f"Date column '{col_name}' spans {date_col['range_summary']} "
                    f"across {date_col['valid_date_count']} valid timestamp(s)."
                ),
                "columns": [col_name],
                "calculated_values": {
                    "min_date": date_col["min_date"],
                    "max_date": date_col["max_date"],
                    "range_days": date_col["range_days"],
                    "valid_date_count": date_col["valid_date_count"],
                    "invalid_date_count": date_col["invalid_date_count"],
                },
                "method": "pandas_datetime_range",
                "supporting_evidence": (
                    f"Detected via {date_col['detection_method']}; "
                    f"ordering={date_col['monotonic_order']}."
                ),
            }
        )

    # Consolidate warnings and analytical limitations
    if row_count < 10:
        warnings.append(
            f"Small sample size ({row_count} rows): statistical estimates such as skewness, "
            "quartiles, IQR fences, and correlation p-values have high sampling variability."
        )
    elif row_count < 30:
        warnings.append(
            f"Modest sample size ({row_count} rows): interpret distribution shape and "
            "correlation significance cautiously."
        )

    if correlation_analysis.get("pairs"):
        warnings.append(
            "Correlation coefficients measure pairwise linear (Pearson) or monotonic (Spearman) "
            "association and do not establish causal relationships."
        )

    for section in (
        numerical_analysis,
        categorical_analysis,
        correlation_analysis,
        outlier_analysis,
        date_analysis,
    ):
        for w in section.get("warnings", []):
            if w not in warnings:
                warnings.append(w)

    return insights, warnings
