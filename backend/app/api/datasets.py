"""API routes for dataset upload, inspection, preview, profiling, and quality analysis."""

from __future__ import annotations

import datetime as dt
import uuid
from typing import Any

from fastapi import APIRouter, Depends, File, Query, UploadFile, status

from app.config import Settings, get_settings
from app.data_engine.loader import load_dataframe_from_bytes, load_dataframe_from_path
from app.data_engine.preview import build_dataset_preview
from app.data_engine.profiler import profile_dataframe
from app.data_engine.quality import analyze_data_quality
from app.data_engine.storage import (
    get_dataset_file_path,
    list_dataset_summaries,
    load_dataset_record,
    save_dataset_artifacts,
)
from app.data_engine.validation import DatasetValidationError, validate_upload
from app.verification.hashing import compute_bytes_sha256

router = APIRouter(prefix="/api/datasets", tags=["datasets"])

UPLOAD_CHUNK_SIZE = 1024 * 1024  # 1 MB chunks


async def _read_upload_with_limit(file: UploadFile, max_upload_bytes: int) -> bytes:
    """Read an uploaded file in bounded chunks to reject oversized payloads early."""
    chunks: list[bytes] = []
    total_read = 0
    while True:
        chunk = await file.read(UPLOAD_CHUNK_SIZE)
        if not chunk:
            break
        total_read += len(chunk)
        if total_read > max_upload_bytes:
            limit_mb = round(max_upload_bytes / (1024 * 1024), 2)
            raise DatasetValidationError(
                status_code=413,
                message=f"File exceeds the maximum allowed size of {limit_mb} MB.",
                error_code="FILE_TOO_LARGE",
            )
        chunks.append(chunk)
    return b"".join(chunks)


@router.get("")
def list_datasets(settings: Settings = Depends(get_settings)) -> dict[str, Any]:
    """List recent uploaded datasets and upload configuration limits."""
    return {
        "datasets": list_dataset_summaries(settings),
        "supported_formats": [".csv", ".xlsx"],
        "max_upload_mb": settings.max_upload_mb,
    }


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_dataset(
    file: UploadFile = File(...),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Validate, ingest, profile, and analyze an uploaded CSV or Excel dataset."""
    raw_bytes = await _read_upload_with_limit(file, settings.max_upload_bytes)
    display_name, extension = validate_upload(
        file.filename,
        raw_bytes,
        settings.max_upload_bytes,
    )

    df = load_dataframe_from_bytes(raw_bytes, extension)

    dataset_id = uuid.uuid4().hex
    uploaded_at = dt.datetime.now(dt.timezone.utc).isoformat()
    file_type = extension.lstrip(".")

    profile = profile_dataframe(
        df,
        dataset_id=dataset_id,
        dataset_name=display_name,
        file_type=file_type,
        file_size_bytes=len(raw_bytes),
        uploaded_at=uploaded_at,
    )
    quality = analyze_data_quality(
        df,
        profile,
        high_missing_threshold_pct=settings.high_missing_threshold_pct,
        critical_missing_threshold_pct=settings.critical_missing_threshold_pct,
    )

    dataset_sha256 = compute_bytes_sha256(raw_bytes)

    save_dataset_artifacts(
        settings,
        dataset_id=dataset_id,
        extension=extension,
        raw_bytes=raw_bytes,
        metadata_record={
            "profile": profile,
            "quality": quality,
            "integrity": {
                "sha256": dataset_sha256,
            },
        },
    )

    return {
        "message": "Dataset uploaded and processed successfully.",
        "dataset_id": dataset_id,
        "dataset_name": display_name,
        "file_type": file_type,
        "file_size_bytes": len(raw_bytes),
        "uploaded_at": uploaded_at,
        "summary": {
            "row_count": profile["row_count"],
            "column_count": profile["column_count"],
            "total_missing_values": profile["total_missing_values"],
            "total_missing_percentage": profile["total_missing_percentage"],
            "duplicate_row_count": profile["duplicate_row_count"],
            "duplicate_row_percentage": profile["duplicate_row_percentage"],
            "memory_usage_bytes": profile["memory_usage_bytes"],
        },
        "quality_summary": quality["summary"],
    }


@router.get("/{dataset_id}")
def get_dataset_overview(
    dataset_id: str,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Return high-level metadata, summary metrics, and quality overview for a dataset."""
    record = load_dataset_record(settings, dataset_id)
    profile = record["profile"]
    quality = record["quality"]

    return {
        "dataset_id": profile["dataset_id"],
        "dataset_name": profile["dataset_name"],
        "file_type": profile["file_type"],
        "file_size_bytes": profile["file_size_bytes"],
        "uploaded_at": profile["uploaded_at"],
        "row_count": profile["row_count"],
        "column_count": profile["column_count"],
        "column_names": profile["column_names"],
        "total_cells": profile["total_cells"],
        "total_missing_values": profile["total_missing_values"],
        "total_missing_percentage": profile["total_missing_percentage"],
        "duplicate_row_count": profile["duplicate_row_count"],
        "duplicate_row_percentage": profile["duplicate_row_percentage"],
        "memory_usage_bytes": profile["memory_usage_bytes"],
        "quality_summary": quality["summary"],
    }


@router.get("/{dataset_id}/preview")
def get_dataset_preview(
    dataset_id: str,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=15, ge=1, le=100),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Return paginated rows, column descriptors, and dataset summary."""
    record = load_dataset_record(settings, dataset_id)
    profile = record["profile"]

    capped_size = min(page_size, settings.max_preview_size)
    file_path = get_dataset_file_path(settings, dataset_id, profile["file_type"])
    df = load_dataframe_from_path(file_path, f".{profile['file_type']}")

    return build_dataset_preview(df, profile, page=page, page_size=capped_size)


@router.get("/{dataset_id}/profile")
def get_dataset_profile(
    dataset_id: str,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Return complete dataset and per-column statistical profiling metrics."""
    record = load_dataset_record(settings, dataset_id)
    return record["profile"]


@router.get("/{dataset_id}/quality")
def get_dataset_quality(
    dataset_id: str,
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Return verified data-quality findings and advisory recommendations."""
    record = load_dataset_record(settings, dataset_id)
    return record["quality"]
