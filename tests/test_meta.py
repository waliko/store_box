"""Dashboard summary and public upload configuration."""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.helpers import create_box, create_category, upload_photo


def test_empty_stats(client: TestClient) -> None:
    stats = client.get("/api/v1/stats")
    assert stats.status_code == 200
    assert stats.json() == {
        "boxes_total": 0,
        "categories_total": 0,
        "contents_total": 0,
        "photos_total": 0,
    }


def test_stats_reflect_data_changes(client: TestClient) -> None:
    category = create_category(client)
    first = create_box(
        client,
        category["id"],
        contents=[
            {"name": "Кабель USB-C"},
            {"name": "Блок питания", "quantity": 2},
            {"name": "Инструкция"},
        ],
    )
    create_box(client, category["id"])
    upload_photo(client, first["id"])
    upload_photo(client, first["id"])

    stats = client.get("/api/v1/stats").json()
    assert stats == {
        "boxes_total": 2,
        "categories_total": 1,
        "contents_total": 3,
        "photos_total": 2,
    }

    client.delete(f"/api/v1/boxes/{first['id']}")
    stats = client.get("/api/v1/stats").json()
    assert stats == {
        "boxes_total": 1,
        "categories_total": 1,
        "contents_total": 0,
        "photos_total": 0,
    }


def test_public_photo_config_uses_application_settings(client: TestClient) -> None:
    response = client.get("/api/v1/config")
    assert response.status_code == 200
    assert response.json() == {
        "max_photo_bytes": 200_000,
        "max_photo_pixels": 2_000_000,
        "max_photo_side": 128,
        "accepted_photo_types": ["image/jpeg", "image/png", "image/webp"],
    }
