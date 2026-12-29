"""Pytest configuration and shared fixtures."""

from __future__ import annotations

import shutil
from collections.abc import Iterator
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from tests.helpers import create_category

PROJECT_ROOT = Path(__file__).resolve().parent.parent


@pytest.fixture
def test_dir() -> Iterator[Path]:
    """Per-test directory created with default permissions.

    ``pytest``'s built-in ``tmp_path`` uses ``tempfile.mkdtemp``, which creates
    a directory with mode 0700. In the Windows AppContainer environment this
    project is developed in, such a directory is not listable by the sandboxed
    process, so tests use a plain directory under the project instead.
    """

    base = PROJECT_ROOT / ".test-runs"
    base.mkdir(exist_ok=True)
    directory = base / f"test-{uuid4().hex}"
    directory.mkdir()
    try:
        yield directory
    finally:
        shutil.rmtree(directory, ignore_errors=True)


@pytest.fixture
def settings(test_dir: Path) -> Settings:
    return Settings(
        database_path=test_dir / "storage.db",
        upload_dir=test_dir / "uploads",
        max_photo_bytes=200_000,
        max_photo_pixels=2_000_000,
        max_photo_side=128,
    )


@pytest.fixture
def client(settings: Settings) -> Iterator[TestClient]:
    app = create_app(settings)
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def category(client: TestClient) -> dict:
    return create_category(client)
