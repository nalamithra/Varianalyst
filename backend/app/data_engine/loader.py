"""Safe dataset loading for CSV and Excel (.xlsx) files."""

from __future__ import annotations

import io
import zipfile
from pathlib import Path

import openpyxl
import pandas as pd
from openpyxl.utils.exceptions import InvalidFileException

from app.data_engine.validation import DatasetValidationError

CSV_ENCODINGS = ("utf-8-sig", "utf-8", "cp1252", "latin-1")


def load_dataframe_from_bytes(content: bytes, extension: str) -> pd.DataFrame:
    """Safely parse raw CSV or Excel bytes into a Pandas DataFrame without code execution."""
    ext = extension.lower()
    if ext == ".csv":
        df = _load_csv_bytes(content)
    elif ext == ".xlsx":
        df = _load_xlsx_bytes(content)
    else:
        raise DatasetValidationError(
            status_code=415,
            message=f"Unsupported file format '{ext}'.",
            error_code="UNSUPPORTED_FILE_TYPE",
        )

    if df.shape[1] == 0:
        raise DatasetValidationError(
            status_code=400,
            message="The uploaded dataset contains no columns.",
            error_code="EMPTY_DATASET",
        )

    if df.shape[0] == 0:
        raise DatasetValidationError(
            status_code=400,
            message="The uploaded dataset contains headers but no data rows.",
            error_code="EMPTY_DATASET",
        )

    df.columns = [str(col) for col in df.columns]
    return df


def load_dataframe_from_path(file_path: Path, extension: str) -> pd.DataFrame:
    """Load an already-validated dataset file from server storage."""
    if not file_path.exists():
        raise DatasetValidationError(
            status_code=404,
            message="Dataset file could not be found.",
            error_code="DATASET_NOT_FOUND",
        )
    content = file_path.read_bytes()
    return load_dataframe_from_bytes(content, extension)


def _load_csv_bytes(content: bytes) -> pd.DataFrame:
    last_error: Exception | None = None
    for encoding in CSV_ENCODINGS:
        try:
            text = content.decode(encoding)
        except UnicodeDecodeError as exc:
            last_error = exc
            continue

        try:
            df = pd.read_csv(io.StringIO(text))
            return df
        except pd.errors.EmptyDataError as exc:
            raise DatasetValidationError(
                status_code=400,
                message="The uploaded CSV file has no parseable columns or data.",
                error_code="EMPTY_DATASET",
            ) from exc
        except (pd.errors.ParserError, ValueError) as exc:
            raise DatasetValidationError(
                status_code=400,
                message=f"The CSV file could not be parsed cleanly: {exc}",
                error_code="CORRUPTED_FILE",
            ) from exc

    raise DatasetValidationError(
        status_code=400,
        message="Unable to decode the CSV file using supported text encodings.",
        error_code="CORRUPTED_FILE",
    ) from last_error


def _load_xlsx_bytes(content: bytes) -> pd.DataFrame:
    workbook = None
    try:
        # read_only=True and data_only=True ensure macros/formulas are never evaluated.
        workbook = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
        if not workbook.sheetnames:
            raise DatasetValidationError(
                status_code=400,
                message="The Excel workbook does not contain any worksheets.",
                error_code="EMPTY_DATASET",
            )
    except DatasetValidationError:
        raise
    except (zipfile.BadZipFile, InvalidFileException, KeyError, ValueError, EOFError, OSError) as exc:
        raise DatasetValidationError(
            status_code=400,
            message="The uploaded .xlsx file is corrupted or unreadable.",
            error_code="CORRUPTED_FILE",
        ) from exc
    finally:
        if workbook is not None:
            workbook.close()

    try:
        df = pd.read_excel(io.BytesIO(content), engine="openpyxl")
        return df
    except (zipfile.BadZipFile, InvalidFileException, ValueError, KeyError, EOFError, OSError) as exc:
        raise DatasetValidationError(
            status_code=400,
            message="The uploaded .xlsx file is corrupted or cannot be parsed.",
            error_code="CORRUPTED_FILE",
        ) from exc
