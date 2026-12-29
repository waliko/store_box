"""Service endpoints, OpenAPI and configuration."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app import __version__
from app.config import Settings


def test_health(client: TestClient) -> None:
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json() == {"status": "ok", "version": __version__}


def test_web_shell_is_served_for_all_client_routes(client: TestClient) -> None:
    for path in ("/", "/boxes", "/boxes/new", "/boxes/1", "/categories", "/search"):
        response = client.get(path)
        assert response.status_code == 200, path
        assert response.headers["content-type"].startswith("text/html"), path
        assert response.headers["cache-control"] == "no-cache", path
        assert '<main class="main" id="main"' in response.text, path
        assert "Box Storage" in response.text, path

    assert client.get("/static/css/app.css").status_code == 200
    assert client.get("/static/js/app.js").status_code == 200
    assert client.get("/static/favicon.svg").status_code == 200
    assert client.get("/boxes/abc").status_code == 404
    assert client.get("/api/v1/unknown").status_code == 404


def test_docs_openapi_and_all_routes_are_available(client: TestClient) -> None:
    assert client.get("/docs").status_code == 200
    assert client.get("/redoc").status_code == 200

    schema_response = client.get("/openapi.json")
    assert schema_response.status_code == 200
    schema = schema_response.json()
    expected_paths = {
        "/health",
        "/api/v1/categories",
        "/api/v1/categories/{category_id}",
        "/api/v1/boxes",
        "/api/v1/boxes/{box_id}",
        "/api/v1/boxes/by-code/{code}",
        "/api/v1/boxes/{box_id}/contents",
        "/api/v1/boxes/{box_id}/photos",
        "/api/v1/photos/{photo_id}",
        "/api/v1/photos/{photo_id}/file",
        "/api/v1/photos/{photo_id}/primary",
        "/api/v1/search",
        "/api/v1/stats",
        "/api/v1/config",
    }
    assert set(schema["paths"]) == expected_paths
    assert schema["info"]["version"] == __version__


def test_settings_from_environment(monkeypatch, test_dir) -> None:
    db_path = test_dir / "custom" / "db.sqlite"
    upload_dir = test_dir / "files"
    monkeypatch.setenv("STOREBOX_DATABASE_PATH", str(db_path))
    monkeypatch.setenv("STOREBOX_UPLOAD_DIR", str(upload_dir))
    monkeypatch.setenv("STOREBOX_MAX_PHOTO_BYTES", "12345")
    monkeypatch.setenv("STOREBOX_MAX_PHOTO_PIXELS", "500000")
    monkeypatch.setenv("STOREBOX_MAX_PHOTO_SIDE", "800")

    settings = Settings.from_env()

    assert settings.database_path == db_path.resolve()
    assert settings.upload_dir == upload_dir.resolve()
    assert settings.max_photo_bytes == 12345
    assert settings.max_photo_pixels == 500000
    assert settings.max_photo_side == 800


def test_settings_use_defaults_when_environment_is_empty(monkeypatch) -> None:
    for name in (
        "STOREBOX_DATABASE_PATH",
        "STOREBOX_UPLOAD_DIR",
        "STOREBOX_MAX_PHOTO_BYTES",
        "STOREBOX_MAX_PHOTO_PIXELS",
        "STOREBOX_MAX_PHOTO_SIDE",
    ):
        monkeypatch.delenv(name, raising=False)

    assert Settings.from_env() == Settings()
