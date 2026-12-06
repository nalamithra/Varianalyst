"""Validation and security helpers for dataset uploads and identifiers."""

from __future__ import annotations

import io
import os
import re
import zipfile
from pathlib import Path

ALLOWED_EXTENSIONS = {".csv", ".xlsx"}
DATASET_ID_PATTERN = re.compile(r"^[a-f0-9]{32}$")
CONTROL_CHARS_PATTERN = re.compile(r"[\x00-\x1f\x7f]")

BINARY_SIGNATURES = (
    b"PK\x03\x04",
    b"PK\x05\x06",
    b"%PDF-",
    b"MZ",
    b"\x7fELF",
    b"\x89PNG",
    b"\xff\xd8\xff",
    b"GIF8",
)


class DatasetValidationError(Exception):
    """Raised when an uploaded file or dataset request fails validation."""

    def __init__(self, status_code: int, message: str, error_code: str = "VALIDATION_ERROR") -> None:
        super().__init__(message)
        self.status_code = status_code
        self.message = message
        self.error_code = error_code


def sanitize_display_filename(filename: str | None) -> str:
    """Extract a safe display name from an uploaded filename without trusting path segments."""
    if not filename:
        return "untitled_dataset"
    normalized = filename.replace("\\", "/")
    base = os.path.basename(normalized).strip()
    cleaned = CONTROL_CHARS_PATTERN.sub("", base).lstrip(".")
    if not cleaned:
        return "untitled_dataset"
    return cleaned[:160]


def extract_extension(filename: str | None) -> str:
    """Return lowercased file extension from the sanitized filename."""
    if not filename:
        return ""
    safe_name = sanitize_display_filename(filename)
    return Path(safe_name).suffix.lower()


def validate_dataset_id(dataset_id: str) -> str:
    """Validate dataset ID format to prevent path traversal or injection."""
    if not DATASET_ID_PATTERN.match(dataset_id or ""):
        raise DatasetValidationError(
            status_code=400,
            message="Invalid dataset ID format.",
            error_code="INVALID_DATASET_ID",
        )
    return dataset_id


def validate_upload(
    filename: str | None,
    content: bytes,
    max_upload_bytes: int,
) -> tuple[str, str]:
    """Validate uploaded filename extension, size limits, and binary/text integrity.

    Returns:
        Tuple of (sanitized_display_name, extension).
    """
    display_name = sanitize_display_filename(filename)
    extension = extract_extension(filename)

    if extension not in ALLOWED_EXTENSIONS:
        ext_label = extension if extension else "unknown"
        raise DatasetValidationError(
            status_code=415,
            message=f"Unsupported file format '{ext_label}'. Only .csv and .xlsx files are supported.",
            error_code="UNSUPPORTED_FILE_TYPE",
        )

    if len(content) == 0:
        raise DatasetValidationError(
            status_code=400,
            message="Uploaded file is empty (0 bytes).",
            error_code="EMPTY_FILE",
        )

    if len(content) > max_upload_bytes:
        limit_mb = round(max_upload_bytes / (1024 * 1024), 2)
        raise DatasetValidationError(
            status_code=413,
            message=f"File exceeds the maximum allowed size of {limit_mb} MB.",
            error_code="FILE_TOO_LARGE",
        )

    if extension == ".xlsx":
        _validate_xlsx_bytes(content)
    elif extension == ".csv":
        _validate_csv_bytes(content)

    return display_name, extension


def _validate_xlsx_bytes(content: bytes) -> None:
    if not content.startswith((b"PK\x03\x04", b"PK\x05\x06")):
        raise DatasetValidationError(
            status_code=400,
            message="The .xlsx file does not have a valid Excel archive signature or is corrupted.",
            error_code="CORRUPTED_FILE",
        )
    try:
        with zipfile.ZipFile(io.BytesIO(content), "r") as archive:
            names = archive.namelist()
            if "[Content_Types].xml" not in names and not any(
                name.startswith("xl/") for name in names
            ):
                raise DatasetValidationError(
                    status_code=400,
                    message="The archive does not appear to be a valid .xlsx workbook.",
                    error_code="CORRUPTED_FILE",
                )
    except zipfile.BadZipFile as exc:
        raise DatasetValidationError(
            status_code=400,
            message="The uploaded .xlsx file is corrupted and cannot be read.",
            error_code="CORRUPTED_FILE",
        ) from exc


def _validate_csv_bytes(content: bytes) -> None:
    sample = content[:8192]
    if b"\x00" in sample:
        raise DatasetValidationError(
            status_code=400,
            message="The uploaded .csv file appears to contain binary data.",
            error_code="CORRUPTED_FILE",
        )
    for signature in BINARY_SIGNATURES:
        if content.startswith(signature):
            raise DatasetValidationError(
                status_code=400,
                message="The uploaded .csv file contains an unexpected binary header.",
                error_code="CORRUPTED_FILE",
            )
    disallowed_ctrl = sum(
        1 for byte in sample if byte < 32 and byte not in (9, 10, 13)
    )
    if disallowed_ctrl > 0:
        raise DatasetValidationError(
            status_code=400,
            message="The uploaded .csv file contains invalid binary control bytes.",
            error_code="CORRUPTED_FILE",
        )
    if not content.strip():
        raise DatasetValidationError(
            status_code=400,
            message="Uploaded CSV file contains only whitespace.",
            error_code="EMPTY_FILE",
        )
