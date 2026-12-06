"""Paginated dataset preview builder."""

from __future__ import annotations

import math
from typing import Any

import pandas as pd

from app.data_engine.serialization import to_json_scalar


def build_dataset_preview(
    df: pd.DataFrame,
    profile: dict[str, Any],
    *,
    page: int = 1,
    page_size: int = 15,
) -> dict[str, Any]:
    """Return a paginated slice of rows along with column metadata and summary."""
    total_rows = int(df.shape[0])
    total_pages = max(1, math.ceil(total_rows / page_size)) if total_rows > 0 else 1
    current_page = min(max(1, page), total_pages)

    start_idx = (current_page - 1) * page_size
    end_idx = min(start_idx + page_size, total_rows)
    sliced = df.iloc[start_idx:end_idx]

    col_names = [str(c) for c in df.columns]
    rows: list[dict[str, Any]] = []
    for offset, (_, row) in enumerate(sliced.iterrows()):
        row_dict = {col: to_json_scalar(row[col]) for col in col_names}
        rows.append(
            {
                "row_number": start_idx + offset + 1,
                "values": row_dict,
            }
        )

    columns_info = [
        {
            "name": col["name"],
            "dtype": col["dtype"],
            "inferred_kind": col["inferred_kind"],
            "missing_count": col["missing_count"],
            "missing_percentage": col["missing_percentage"],
            "unique_count": col["unique_count"],
        }
        for col in profile["columns"]
    ]

    return {
        "dataset_id": profile["dataset_id"],
        "dataset_name": profile["dataset_name"],
        "columns": columns_info,
        "rows": rows,
        "pagination": {
            "page": current_page,
            "page_size": page_size,
            "total_rows": total_rows,
            "total_pages": total_pages,
            "start_row": start_idx + 1 if total_rows > 0 else 0,
            "end_row": end_idx,
            "has_next": current_page < total_pages,
            "has_previous": current_page > 1,
        },
        "summary": {
            "dataset_id": profile["dataset_id"],
            "dataset_name": profile["dataset_name"],
            "file_type": profile["file_type"],
            "file_size_bytes": profile["file_size_bytes"],
            "uploaded_at": profile["uploaded_at"],
            "row_count": profile["row_count"],
            "column_count": profile["column_count"],
            "total_missing_values": profile["total_missing_values"],
            "total_missing_percentage": profile["total_missing_percentage"],
            "duplicate_row_count": profile["duplicate_row_count"],
            "duplicate_row_percentage": profile["duplicate_row_percentage"],
            "memory_usage_bytes": profile["memory_usage_bytes"],
        },
    }
