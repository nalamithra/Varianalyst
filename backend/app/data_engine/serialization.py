"""JSON-safe value serialization helpers for Pandas and NumPy objects."""

from __future__ import annotations

import datetime as dt
import math
from typing import Any

import numpy as np
import pandas as pd


def to_json_scalar(value: Any) -> Any:
    """Convert a scalar Pandas/NumPy/Python value into a JSON-serializable primitive."""
    if value is None:
        return None

    # Check pandas NA/NaN/NaT safely for scalar values
    try:
        if pd.isna(value):
            return None
    except (TypeError, ValueError):
        pass

    if isinstance(value, (bool, np.bool_)):
        return bool(value)

    if isinstance(value, (int, np.integer)):
        return int(value)

    if isinstance(value, (float, np.floating)):
        float_val = float(value)
        if math.isnan(float_val) or math.isinf(float_val):
            return None
        return float_val

    if isinstance(value, (pd.Timestamp, dt.datetime, dt.date)):
        return value.isoformat()

    if isinstance(value, (pd.Timedelta, dt.timedelta)):
        return str(value)

    if isinstance(value, bytes):
        return value.decode("utf-8", errors="replace")

    if isinstance(value, str):
        return value

    return str(value)


def round_or_none(value: Any, decimals: int = 4) -> float | None:
    """Convert numeric scalar to rounded float, returning None for NaN/Inf/None."""
    scalar = to_json_scalar(value)
    if scalar is None:
        return None
    try:
        return round(float(scalar), decimals)
    except (TypeError, ValueError):
        return None
