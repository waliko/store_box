"""Helpers shared by API tests."""

from __future__ import annotations

import io
from typing import Any

from fastapi.testclient import TestClient
from PIL import Image


def create_category(
    client: TestClient, name: str = "Кабели", letter: str = "К"
) -> dict[str, Any]:
    response = client.post("/api/v1/categories", json={"name": name, "letter": letter})
    assert response.status_code == 201, response.text
    return response.json()


def create_box(
    client: TestClient,
    category_id: int,
    *,
    description: str | None = None,
    contents: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    payload: dict[str, Any] = {"category_id": category_id}
    if description is not None:
        payload["description"] = description
    if contents is not None:
        payload["contents"] = contents
    response = client.post("/api/v1/boxes", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def image_bytes(
    width: int = 64,
    height: int = 32,
    image_format: str = "PNG",
    *,
    mode: str = "RGB",
    color: tuple[int, ...] = (30, 120, 200),
    exif: Image.Exif | None = None,
) -> bytes:
    image = Image.new(mode, (width, height), color)
    buffer = io.BytesIO()
    save_kwargs: dict[str, Any] = {}
    if exif is not None:
        save_kwargs["exif"] = exif
    if image_format == "JPEG" and image.mode not in ("RGB", "L"):
        image = image.convert("RGB")
    image.save(buffer, format=image_format, **save_kwargs)
    return buffer.getvalue()


def upload_photo(
    client: TestClient,
    box_id: int,
    *,
    data: bytes | None = None,
    filename: str = "photo.png",
    content_type: str = "image/png",
    is_primary: bool = False,
):
    payload = data if data is not None else image_bytes()
    form = {"is_primary": "true"} if is_primary else {}
    return client.post(
        f"/api/v1/boxes/{box_id}/photos",
        files={"file": (filename, payload, content_type)},
        data=form,
    )

