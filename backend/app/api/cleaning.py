"""API routes for Phase 4 data cleaning recommendations, pipeline execution, and prepared exports."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends, Query
from fastapi.responses import FileResponse

from app.cleaning_engine.pipeline import execute_cleaning_pipeline
from app.cleaning_engine.recommendations import generate_cleaning_recommendations
from app.cleaning_engine.schemas import CleaningPipelineRequest
from app.cleaning_engine.storage import (
    get_prepared_dataset_path,
    load_prepared_dataframe,
    resolve_cleaning_report,
    save_prepared_dataset_and_report,
)
from app.config import Settings, get_settings
from app.data_engine.loader import load_dataframe_from_path
from app.data_engine.preview import build_dataset_preview
from app.data_engine.profiler import profile_dataframe
from app.data_engine.storage import get_dataset_file_path, load_dataset_record

router = APIRouter(prefix="/api/datasets", tags=["cleaning"])


@router.get("/{dataset_id}/cleaning/recommendations")
def get_cleaning_recommendations(
    dataset_id: str,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Inspect an uploaded dataset and return actionable cleaning recommendations."""
    record = load_dataset_record(settings, dataset_id)
    profile = record["profile"]
    file_path = get_dataset_file_path(settings, dataset_id, profile["file_type"])
    df = load_dataframe_from_path(file_path, f".{profile['file_type']}")

    return generate_cleaning_recommendations(
        df,
        dataset_id=dataset_id,
        profile=profile,
    )


@router.post("/{dataset_id}/cleaning/run")
def run_cleaning_pipeline(
    dataset_id: str,
    payload: CleaningPipelineRequest,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Execute user-selected cleaning operations on a copy of the dataset and save the result."""
    record = load_dataset_record(settings, dataset_id)
    profile = record["profile"]
    file_path = get_dataset_file_path(settings, dataset_id, profile["file_type"])
    source_df = load_dataframe_from_path(file_path, f".{profile['file_type']}")

    prepared_dataset_id = uuid.uuid4().hex
    output_format = payload.output_format or profile["file_type"]

    prepared_df, report = execute_cleaning_pipeline(
        source_df,
        payload,
        original_dataset_id=dataset_id,
        prepared_dataset_id=prepared_dataset_id,
        original_dataset_name=profile["dataset_name"],
        output_format=output_format,
    )

    save_prepared_dataset_and_report(
        settings,
        prepared_df=prepared_df,
        report=report,
    )
    return report


@router.get("/{dataset_id}/cleaning/report")
def get_cleaning_report(
    dataset_id: str,
    prepared_id: str | None = Query(default=None, description="Specific prepared dataset ID."),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Retrieve the cleaning report by original dataset ID (latest) or prepared dataset ID."""
    return resolve_cleaning_report(settings, dataset_id, prepared_id=prepared_id)


@router.get("/{dataset_id}/cleaning/preview")
def get_prepared_dataset_preview(
    dataset_id: str,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=15, ge=1, le=100),
    prepared_id: str | None = Query(default=None, description="Specific prepared dataset ID."),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Return paginated preview rows and summary metadata for a prepared dataset."""
    report = resolve_cleaning_report(settings, dataset_id, prepared_id=prepared_id)
    prepared_path = get_prepared_dataset_path(settings, report)
    prepared_df = load_prepared_dataframe(settings, report)
    capped_size = min(page_size, settings.max_preview_size)

    prepared_profile = profile_dataframe(
        prepared_df,
        dataset_id=report["prepared_dataset_id"],
        dataset_name=report["prepared_dataset_name"],
        file_type=report["output_format"],
        file_size_bytes=prepared_path.stat().st_size,
        uploaded_at=report["generated_at"],
    )
    preview = build_dataset_preview(
        prepared_df,
        prepared_profile,
        page=page,
        page_size=capped_size,
    )
    preview["original_dataset_id"] = report["original_dataset_id"]
    preview["prepared_dataset_id"] = report["prepared_dataset_id"]
    return preview


@router.get("/{dataset_id}/cleaning/download")
def download_prepared_dataset(
    dataset_id: str,
    prepared_id: str | None = Query(default=None, description="Specific prepared dataset ID."),
    settings: Settings = Depends(get_settings),
) -> FileResponse:
    """Download the prepared CSV or Excel dataset as an attachment."""
    report = resolve_cleaning_report(settings, dataset_id, prepared_id=prepared_id)
    prepared_path = get_prepared_dataset_path(settings, report)

    media_type = (
        "text/csv"
        if report["output_format"] == "csv"
        else "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    return FileResponse(
        path=prepared_path,
        media_type=media_type,
        filename=report["prepared_dataset_name"],
    )
