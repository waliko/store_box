"""Application settings loaded from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_MAX_PHOTO_BYTES = 10 * 1024 * 1024
DEFAULT_MAX_PHOTO_PIXELS = 50_000_000
DEFAULT_MAX_PHOTO_SIDE = 2560


def _env_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        value = int(raw)
    except ValueError as exc:
        raise ValueError(f"Переменная окружения {name} должна быть целым числом.") from exc
    if value <= 0:
        raise ValueError(f"Переменная окружения {name} должна быть больше нуля.")
    return value


def _env_path(name: str, default: Path) -> Path:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    return Path(raw).expanduser().resolve()


@dataclass(frozen=True, slots=True)
class Settings:
    """Runtime configuration.

    Explicit values make the application easy to configure in tests:
    ``Settings(database_path=..., upload_dir=...)``.
    """

    database_path: Path = PROJECT_ROOT / "data" / "storage.db"
    upload_dir: Path = PROJECT_ROOT / "data" / "uploads"
    max_photo_bytes: int = DEFAULT_MAX_PHOTO_BYTES
    max_photo_pixels: int = DEFAULT_MAX_PHOTO_PIXELS
    max_photo_side: int = DEFAULT_MAX_PHOTO_SIDE

    @classmethod
    def from_env(cls) -> "Settings":
        defaults = cls()
        return cls(
            database_path=_env_path("STOREBOX_DATABASE_PATH", defaults.database_path),
            upload_dir=_env_path("STOREBOX_UPLOAD_DIR", defaults.upload_dir),
            max_photo_bytes=_env_int(
                "STOREBOX_MAX_PHOTO_BYTES", defaults.max_photo_bytes
            ),
            max_photo_pixels=_env_int(
                "STOREBOX_MAX_PHOTO_PIXELS", defaults.max_photo_pixels
            ),
            max_photo_side=_env_int("STOREBOX_MAX_PHOTO_SIDE", defaults.max_photo_side),
        )
