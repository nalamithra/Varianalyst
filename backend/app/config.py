"""Application configuration for Varianalyst backend."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

BACKEND_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_ROOT / ".env")


def _parse_cors_origins(raw: str | None) -> list[str]:
    if not raw:
        return [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:5174",
            "http://127.0.0.1:5174",
            "http://localhost:4173",
            "http://127.0.0.1:4173",
        ]
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


@dataclass(frozen=True)
class Settings:
    """Runtime settings for dataset storage, validation, and API behavior."""

    app_name: str = "Varianalyst"
    app_tagline: str = "From raw data to verified insights."
    app_version: str = "0.7.0"
    max_upload_mb: float = float(os.getenv("VARIANALYST_MAX_UPLOAD_MB", "25"))
    upload_dir: Path = Path(
        os.getenv("VARIANALYST_UPLOAD_DIR", str(BACKEND_ROOT / "storage" / "datasets"))
    ).resolve()
    metadata_dir: Path = Path(
        os.getenv("VARIANALYST_METADATA_DIR", str(BACKEND_ROOT / "storage" / "metadata"))
    ).resolve()
    analysis_dir: Path = Path(
        os.getenv("VARIANALYST_ANALYSIS_DIR", str(BACKEND_ROOT / "storage" / "analysis"))
    ).resolve()
    prepared_dir: Path = Path(
        os.getenv("VARIANALYST_PREPARED_DIR", str(BACKEND_ROOT / "storage" / "prepared"))
    ).resolve()
    cleaning_dir: Path = Path(
        os.getenv("VARIANALYST_CLEANING_DIR", str(BACKEND_ROOT / "storage" / "cleaning"))
    ).resolve()
    ml_dir: Path = Path(
        os.getenv("VARIANALYST_ML_DIR", str(BACKEND_ROOT / "storage" / "ml"))
    ).resolve()
    verification_dir: Path = Path(
        os.getenv("VARIANALYST_VERIFICATION_DIR", str(BACKEND_ROOT / "storage" / "verification"))
    ).resolve()
    agent_dir: Path = Path(
        os.getenv("VARIANALYST_AGENT_DIR", str(BACKEND_ROOT / "storage" / "agents"))
    ).resolve()
    cors_origins: tuple[str, ...] = tuple(_parse_cors_origins(os.getenv("VARIANALYST_CORS_ORIGINS")))
    default_preview_size: int = int(os.getenv("VARIANALYST_DEFAULT_PREVIEW_SIZE", "15"))
    max_preview_size: int = int(os.getenv("VARIANALYST_MAX_PREVIEW_SIZE", "100"))
    high_missing_threshold_pct: float = float(
        os.getenv("VARIANALYST_HIGH_MISSING_THRESHOLD_PCT", "20.0")
    )
    critical_missing_threshold_pct: float = float(
        os.getenv("VARIANALYST_CRITICAL_MISSING_THRESHOLD_PCT", "50.0")
    )
    recent_datasets_limit: int = int(os.getenv("VARIANALYST_RECENT_DATASETS_LIMIT", "25"))

    @property
    def max_upload_bytes(self) -> int:
        return max(1, int(self.max_upload_mb * 1024 * 1024))


def get_settings() -> Settings:
    """Return current settings instance (re-evaluates env vars when needed)."""
    return Settings(
        max_upload_mb=float(os.getenv("VARIANALYST_MAX_UPLOAD_MB", "25")),
        upload_dir=Path(
            os.getenv("VARIANALYST_UPLOAD_DIR", str(BACKEND_ROOT / "storage" / "datasets"))
        ).resolve(),
        metadata_dir=Path(
            os.getenv("VARIANALYST_METADATA_DIR", str(BACKEND_ROOT / "storage" / "metadata"))
        ).resolve(),
        analysis_dir=Path(
            os.getenv("VARIANALYST_ANALYSIS_DIR", str(BACKEND_ROOT / "storage" / "analysis"))
        ).resolve(),
        prepared_dir=Path(
            os.getenv("VARIANALYST_PREPARED_DIR", str(BACKEND_ROOT / "storage" / "prepared"))
        ).resolve(),
        cleaning_dir=Path(
            os.getenv("VARIANALYST_CLEANING_DIR", str(BACKEND_ROOT / "storage" / "cleaning"))
        ).resolve(),
        ml_dir=Path(
            os.getenv("VARIANALYST_ML_DIR", str(BACKEND_ROOT / "storage" / "ml"))
        ).resolve(),
        verification_dir=Path(
            os.getenv("VARIANALYST_VERIFICATION_DIR", str(BACKEND_ROOT / "storage" / "verification"))
        ).resolve(),
        agent_dir=Path(
            os.getenv("VARIANALYST_AGENT_DIR", str(BACKEND_ROOT / "storage" / "agents"))
        ).resolve(),
        cors_origins=tuple(_parse_cors_origins(os.getenv("VARIANALYST_CORS_ORIGINS"))),
        default_preview_size=int(os.getenv("VARIANALYST_DEFAULT_PREVIEW_SIZE", "15")),
        max_preview_size=int(os.getenv("VARIANALYST_MAX_PREVIEW_SIZE", "100")),
        high_missing_threshold_pct=float(
            os.getenv("VARIANALYST_HIGH_MISSING_THRESHOLD_PCT", "20.0")
        ),
        critical_missing_threshold_pct=float(
            os.getenv("VARIANALYST_CRITICAL_MISSING_THRESHOLD_PCT", "50.0")
        ),
        recent_datasets_limit=int(os.getenv("VARIANALYST_RECENT_DATASETS_LIMIT", "25")),
    )
