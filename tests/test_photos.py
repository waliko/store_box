"""Photo upload, validation, serving, primary selection and cleanup."""

from __future__ import annotations

import io
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.database import Database
from app.services.photos import upload_photo as upload_photo_service
from tests.helpers import (
    create_box,
    create_category,
    image_bytes,
    upload_photo,
)


def test_upload_first_photo_is_primary_and_file_is_served(
    client: TestClient, settings
) -> None:
    category = create_category(client)
    box = create_box(client, category["id"])
    source = image_bytes(200, 100, "PNG")

    response = upload_photo(
        client,
        box["id"],
        data=source,
        filename="contents.png",
        content_type="image/png",
    )

    assert response.status_code == 201
    photo = response.json()
    assert photo["box_id"] == box["id"]
    assert photo["url"] == f"/api/v1/photos/{photo['id']}/file"
    assert photo["original_filename"] == "contents.png"
    assert photo["content_type"] == "image/png"
    assert photo["width"] == 128
    assert photo["height"] == 64
    assert photo["size_bytes"] > 0
    assert photo["is_primary"] is True
    assert photo["created_at"].endswith("Z")

    metadata = client.get(f"/api/v1/photos/{photo['id']}")
    assert metadata.status_code == 200
    assert metadata.json() == photo

    file_response = client.get(photo["url"])
    assert file_response.status_code == 200
    assert file_response.headers["content-type"] == "image/png"
    assert file_response.headers["cache-control"] == "private, no-cache"
    with Image.open(io.BytesIO(file_response.content)) as saved:
        assert saved.format == "PNG"
        assert saved.size == (128, 64)
        assert saved.convert("RGB").getpixel((0, 0)) == (30, 120, 200)
    assert photo["size_bytes"] == len(file_response.content)

    stored_files = list(settings.upload_dir.iterdir())
    assert len(stored_files) == 1
    assert stored_files[0].suffix == ".png"
    assert not list(settings.upload_dir.glob(".*.tmp"))

    box_response = client.get(f"/api/v1/boxes/{box['id']}")
    assert box_response.json()["photos"] == [photo]
    summary = client.get("/api/v1/boxes").json()["items"][0]
    assert summary["photos_count"] == 1
    assert summary["primary_photo_url"] == photo["url"]


@pytest.mark.parametrize(
    ("image_format", "expected_mime", "extension"),
    [("JPEG", "image/jpeg", ".jpg"), ("WEBP", "image/webp", ".webp")],
)
def test_supported_formats_are_detected_from_file_content(
    client: TestClient,
    settings,
    image_format: str,
    expected_mime: str,
    extension: str,
) -> None:
    category = create_category(client)
    box = create_box(client, category["id"])
    # Deliberately pass a misleading filename and MIME type: the file header wins.
    response = upload_photo(
        client,
        box["id"],
        data=image_bytes(80, 40, image_format),
        filename="wrong.png",
        content_type="image/png",
    )

    assert response.status_code == 201
    photo = response.json()
    assert photo["content_type"] == expected_mime
    assert photo["width"] == 80
    assert photo["height"] == 40
    file_response = client.get(photo["url"])
    assert file_response.status_code == 200
    assert file_response.headers["content-type"] == expected_mime
    with Image.open(io.BytesIO(file_response.content)) as saved:
        assert saved.format == image_format
    files = list(settings.upload_dir.iterdir())
    assert len(files) == 1
    assert files[0].suffix == extension


def test_jpeg_exif_orientation_is_applied_and_metadata_is_not_copied(
    client: TestClient,
) -> None:
    category = create_category(client)
    box = create_box(client, category["id"])
    exif = Image.Exif()
    exif[274] = 6  # Rotate 90 degrees clockwise when displayed.
    source = image_bytes(200, 100, "JPEG", exif=exif)

    response = upload_photo(
        client,
        box["id"],
        data=source,
        filename="phone.jpg",
        content_type="image/jpeg",
    )

    assert response.status_code == 201
    photo = response.json()
    # 200x100 rotated becomes 100x200, then fits into the 128 px test limit.
    assert (photo["width"], photo["height"]) == (64, 128)
    saved = client.get(photo["url"]).content
    with Image.open(io.BytesIO(saved)) as image:
        assert image.size == (64, 128)
        assert image.getexif().get(274) is None


def test_additional_photos_and_primary_switching(client: TestClient) -> None:
    category = create_category(client)
    box = create_box(client, category["id"])
    first = upload_photo(client, box["id"], data=image_bytes(64, 64, "PNG")).json()
    second = upload_photo(
        client,
        box["id"],
        data=image_bytes(64, 64, "JPEG"),
        filename="second.jpg",
        content_type="image/jpeg",
    ).json()
    assert first["is_primary"] is True
    assert second["is_primary"] is False

    third_response = upload_photo(
        client,
        box["id"],
        data=image_bytes(64, 64, "PNG"),
        is_primary=True,
    )
    assert third_response.status_code == 201
    third = third_response.json()
    assert third["is_primary"] is True
    assert client.get(f"/api/v1/photos/{first['id']}").json()["is_primary"] is False
    assert client.get(f"/api/v1/photos/{second['id']}").json()["is_primary"] is False

    detail = client.get(f"/api/v1/boxes/{box['id']}").json()
    assert [photo["id"] for photo in detail["photos"]] == [
        third["id"],
        first["id"],
        second["id"],
    ]
    assert sum(photo["is_primary"] for photo in detail["photos"]) == 1

    promoted = client.post(f"/api/v1/photos/{first['id']}/primary")
    assert promoted.status_code == 200
    assert promoted.json()["is_primary"] is True
    assert client.get(f"/api/v1/photos/{third['id']}").json()["is_primary"] is False
    detail = client.get(f"/api/v1/boxes/{box['id']}").json()
    assert [photo["id"] for photo in detail["photos"]] == [
        first["id"],
        second["id"],
        third["id"],
    ]
    assert sum(photo["is_primary"] for photo in detail["photos"]) == 1


def test_delete_primary_photo_promotes_earliest_remaining_and_removes_file(
    client: TestClient, settings
) -> None:
    category = create_category(client)
    box = create_box(client, category["id"])
    first = upload_photo(client, box["id"]).json()
    second = upload_photo(client, box["id"]).json()
    third = upload_photo(client, box["id"]).json()
    assert [photo["is_primary"] for photo in (first, second, third)] == [
        True,
        False,
        False,
    ]
    stored_files = {path.stem for path in settings.upload_dir.iterdir()}
    assert len(stored_files) == 3

    deleted = client.delete(f"/api/v1/photos/{first['id']}")
    assert deleted.status_code == 204
    assert deleted.content == b""
    assert client.get(f"/api/v1/photos/{first['id']}").status_code == 404
    assert client.get(first["url"]).status_code == 404
    assert len(list(settings.upload_dir.iterdir())) == 2

    remaining = client.get(f"/api/v1/boxes/{box['id']}").json()["photos"]
    assert [photo["id"] for photo in remaining] == [second["id"], third["id"]]
    assert [photo["is_primary"] for photo in remaining] == [True, False]

    assert client.delete(f"/api/v1/photos/{third['id']}").status_code == 204
    remaining = client.get(f"/api/v1/boxes/{box['id']}").json()["photos"]
    assert [(photo["id"], photo["is_primary"]) for photo in remaining] == [
        (second["id"], True)
    ]

    assert client.delete(f"/api/v1/photos/{second['id']}").status_code == 204
    detail = client.get(f"/api/v1/boxes/{box['id']}").json()
    assert detail["photos"] == []
    assert list(settings.upload_dir.iterdir()) == []
    summary = client.get("/api/v1/boxes").json()["items"][0]
    assert summary["photos_count"] == 0
    assert summary["primary_photo_url"] is None


def test_delete_box_removes_photo_files_and_metadata(
    client: TestClient, settings
) -> None:
    category = create_category(client)
    box = create_box(client, category["id"])
    photos = [upload_photo(client, box["id"]).json() for _ in range(2)]
    assert len(list(settings.upload_dir.iterdir())) == 2

    assert client.delete(f"/api/v1/boxes/{box['id']}").status_code == 204

    assert list(settings.upload_dir.iterdir()) == []
    for photo in photos:
        assert client.get(f"/api/v1/photos/{photo['id']}").status_code == 404
        assert client.get(photo["url"]).status_code == 404
        assert client.delete(f"/api/v1/photos/{photo['id']}").status_code == 404
        assert client.post(f"/api/v1/photos/{photo['id']}/primary").status_code == 404


def test_upload_to_unknown_box_returns_404(client: TestClient) -> None:
    response = upload_photo(client, 999)
    assert response.status_code == 404
    assert response.json()["detail"] == "Ящик не найден."


@pytest.mark.parametrize(
    ("data", "filename", "content_type"),
    [
        (b"plain text, not an image", "note.txt", "text/plain"),
        (b"not an image at all", "fake.png", "image/png"),
        (b"", "empty.png", "image/png"),
        (image_bytes(32, 32, "BMP"), "bitmap.bmp", "image/bmp"),
    ],
)
def test_upload_rejects_non_supported_content(
    client: TestClient, settings, data: bytes, filename: str, content_type: str
) -> None:
    category = create_category(client)
    box = create_box(client, category["id"])

    response = upload_photo(
        client, box["id"], data=data, filename=filename, content_type=content_type
    )

    assert response.status_code == 415
    assert client.get(f"/api/v1/boxes/{box['id']}").json()["photos"] == []
    assert list(settings.upload_dir.iterdir()) == []


def test_upload_rejects_truncated_supported_image(client: TestClient, settings) -> None:
    category = create_category(client)
    box = create_box(client, category["id"])
    valid = image_bytes(128, 128, "PNG")
    truncated = valid[: len(valid) // 2]

    response = upload_photo(client, box["id"], data=truncated)

    assert response.status_code == 422
    assert "повреждён" in response.json()["detail"]
    assert client.get(f"/api/v1/boxes/{box['id']}").json()["photos"] == []
    assert list(settings.upload_dir.iterdir()) == []


def test_upload_size_limit_is_enforced(client: TestClient, settings) -> None:
    category = create_category(client)
    box = create_box(client, category["id"])

    response = upload_photo(
        client, box["id"], data=b"x" * (settings.max_photo_bytes + 1)
    )

    assert response.status_code == 413
    assert "превышает" in response.json()["detail"]
    assert client.get(f"/api/v1/boxes/{box['id']}").json()["photos"] == []
    assert list(settings.upload_dir.iterdir()) == []


def test_upload_pixel_limit_is_enforced_before_decoding(client: TestClient, settings) -> None:
    category = create_category(client)
    box = create_box(client, category["id"])
    assert 2000 * 1001 > settings.max_photo_pixels

    response = upload_photo(client, box["id"], data=image_bytes(2000, 1001, "PNG"))

    assert response.status_code == 422
    assert "слишком большое" in response.json()["detail"].lower()
    assert client.get(f"/api/v1/boxes/{box['id']}").json()["photos"] == []
    assert list(settings.upload_dir.iterdir()) == []


def test_unknown_photo_endpoints_return_404(client: TestClient) -> None:
    assert client.get("/api/v1/photos/999").status_code == 404
    assert client.get("/api/v1/photos/999/file").status_code == 404
    assert client.post("/api/v1/photos/999/primary").status_code == 404
    assert client.delete("/api/v1/photos/999").status_code == 404


def test_uploaded_file_is_not_exposed_by_its_original_name(
    client: TestClient, settings
) -> None:
    category = create_category(client)
    box = create_box(client, category["id"])
    response = upload_photo(
        client, box["id"], filename="../../secret/photo.png", content_type="image/png"
    )

    assert response.status_code == 201
    photo = response.json()
    assert photo["original_filename"] == "photo.png"
    stored = list(settings.upload_dir.iterdir())
    assert len(stored) == 1
    assert stored[0].parent == settings.upload_dir
    assert stored[0].name != "photo.png"
    assert not (settings.upload_dir.parent / "secret").exists()


def test_concurrent_uploads_leave_exactly_one_primary_photo(
    client: TestClient, settings
) -> None:
    category = create_category(client)
    box = create_box(client, category["id"])
    database = Database(settings.database_path)
    source = image_bytes(64, 64, "PNG")

    def attach(_: int) -> dict:
        return upload_photo_service(database, settings, box["id"], source).model_dump()

    with ThreadPoolExecutor(max_workers=6) as executor:
        photos = list(executor.map(attach, range(12)))

    assert len({photo["id"] for photo in photos}) == 12
    detail = client.get(f"/api/v1/boxes/{box['id']}").json()
    assert len(detail["photos"]) == 12
    assert sum(photo["is_primary"] for photo in detail["photos"]) == 1
    assert detail["photos"][0]["is_primary"] is True
    assert len(list(settings.upload_dir.iterdir())) == 12
