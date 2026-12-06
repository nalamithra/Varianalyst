"""Cryptographic SHA-256 fingerprinting helpers for dataset and model artifact integrity."""

from __future__ import annotations

import hashlib
from pathlib import Path

HASH_CHUNK_SIZE = 65536


def compute_bytes_sha256(content: bytes) -> str:
    """Return lowercase hexadecimal SHA-256 digest for in-memory bytes."""
    return hashlib.sha256(content).hexdigest()


def compute_file_sha256(path: Path) -> str:
    """Return lowercase hexadecimal SHA-256 digest for a file on disk."""
    hasher = hashlib.sha256()
    with path.open("rb") as handle:
        while True:
            chunk = handle.read(HASH_CHUNK_SIZE)
            if not chunk:
                break
            hasher.update(chunk)
    return hasher.hexdigest()
