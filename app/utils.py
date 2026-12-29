"""Small helpers shared by services and routers."""

from __future__ import annotations

import unicodedata
from datetime import UTC, datetime


def utc_now() -> str:
    """Return the current UTC timestamp in an ISO 8601 format."""

    return datetime.now(UTC).isoformat(timespec="microseconds").replace("+00:00", "Z")


def normalize_for_search(value: str) -> str:
    """Normalize text for case-insensitive Cyrillic/Latin substring search.

    NFKC unifies visually identical characters, casefold handles case, and
    replacing ``ё`` with ``е`` makes both spellings equivalent.
    """

    normalized = unicodedata.normalize("NFKC", value).casefold().replace("ё", "е")
    return normalized.strip()


def sanitize_filename(value: str | None) -> str | None:
    """Keep only a display-safe base name for the original upload metadata."""

    if not value:
        return None
    name = value.replace("\\", "/").rsplit("/", 1)[-1]
    name = "".join(char for char in name if char.isprintable()).strip()
    return name[:255] or None

