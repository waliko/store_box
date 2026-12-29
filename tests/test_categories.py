"""Category CRUD, uniqueness and letter-change rules."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from tests.helpers import create_box, create_category


def test_create_category_normalizes_input(client: TestClient) -> None:
    response = client.post(
        "/api/v1/categories", json={"name": "  Кабели  ", "letter": " к "}
    )

    assert response.status_code == 201
    body = response.json()
    assert body["name"] == "Кабели"
    assert body["letter"] == "К"
    assert body["box_count"] == 0
    assert isinstance(body["id"], int)
    assert body["created_at"].endswith("Z")
    assert body["updated_at"].endswith("Z")

    stored = client.get(f"/api/v1/categories/{body['id']}").json()
    assert stored == body


def test_duplicate_category_name_is_rejected_case_insensitively(
    client: TestClient,
) -> None:
    create_category(client, "Кабели", "К")

    response = client.post(
        "/api/v1/categories", json={"name": "кабели", "letter": "Д"}
    )

    assert response.status_code == 409
    assert "уже существует" in response.json()["detail"]


def test_duplicate_category_letter_is_rejected_case_insensitively(
    client: TestClient,
) -> None:
    create_category(client, "Кабели", "К")

    response = client.post(
        "/api/v1/categories", json={"name": "Инструменты", "letter": "к"}
    )

    assert response.status_code == 409
    assert "Буква «К» уже используется" in response.json()["detail"]


@pytest.mark.parametrize("letter", ["AB", "1", "  ", "Щ!", "ß", "к1"])
def test_letter_must_be_exactly_one_letter(client: TestClient, letter: str) -> None:
    response = client.post(
        "/api/v1/categories", json={"name": "Категория", "letter": letter}
    )

    assert response.status_code == 422


@pytest.mark.parametrize("name", ["", "   ", "x" * 101])
def test_invalid_category_name_is_rejected(client: TestClient, name: str) -> None:
    response = client.post(
        "/api/v1/categories", json={"name": name, "letter": "К"}
    )

    assert response.status_code == 422


def test_unknown_category_returns_404(client: TestClient) -> None:
    assert client.get("/api/v1/categories/999").status_code == 404
    assert client.patch("/api/v1/categories/999", json={"name": "Новая"}).status_code == 404
    assert client.delete("/api/v1/categories/999").status_code == 404


def test_list_categories_and_rename(client: TestClient) -> None:
    cables = create_category(client, "Кабели", "К")
    tools = create_category(client, "Инструменты", "И")

    listed = client.get("/api/v1/categories")
    assert listed.status_code == 200
    assert [item["letter"] for item in listed.json()] == ["И", "К"]
    assert {item["id"] for item in listed.json()} == {cables["id"], tools["id"]}

    renamed = client.patch(
        f"/api/v1/categories/{cables['id']}", json={"name": "Провода и кабели"}
    )
    assert renamed.status_code == 200
    assert renamed.json()["name"] == "Провода и кабели"
    assert renamed.json()["letter"] == "К"

    conflict = client.patch(
        f"/api/v1/categories/{cables['id']}", json={"name": "инструменты"}
    )
    assert conflict.status_code == 409


@pytest.mark.parametrize(
    "payload",
    [{}, {"name": None}, {"letter": None}, {"name": "   "}, {"letter": "AB"}],
)
def test_invalid_category_update_is_rejected(client: TestClient, payload: dict) -> None:
    category = create_category(client)
    response = client.patch(f"/api/v1/categories/{category['id']}", json=payload)
    assert response.status_code == 422


def test_letter_can_change_only_while_category_has_no_boxes(
    client: TestClient,
) -> None:
    category = create_category(client, "Кабели", "К")
    box = create_box(client, category["id"])
    assert box["code"] == "К01"

    blocked = client.patch(
        f"/api/v1/categories/{category['id']}", json={"letter": "М"}
    )
    assert blocked.status_code == 409
    assert "пока в ней есть ящики" in blocked.json()["detail"]
    assert client.get(f"/api/v1/boxes/{box['id']}").json()["code"] == "К01"

    assert client.delete(f"/api/v1/boxes/{box['id']}").status_code == 204
    changed = client.patch(
        f"/api/v1/categories/{category['id']}", json={"letter": "М"}
    )
    assert changed.status_code == 200
    assert changed.json()["letter"] == "М"
    assert client.get("/api/v1/boxes").json()["total"] == 0

    next_box = create_box(client, category["id"])
    assert next_box["code"] == "М01"


def test_letter_cannot_take_letter_of_another_category(client: TestClient) -> None:
    cables = create_category(client, "Кабели", "К")
    create_category(client, "Инструменты", "И")

    response = client.patch(f"/api/v1/categories/{cables['id']}", json={"letter": "и"})
    assert response.status_code == 409


def test_category_with_boxes_cannot_be_deleted(client: TestClient) -> None:
    category = create_category(client)
    box = create_box(client, category["id"])

    blocked = client.delete(f"/api/v1/categories/{category['id']}")
    assert blocked.status_code == 409
    assert "есть ящики" in blocked.json()["detail"]
    assert client.get(f"/api/v1/categories/{category['id']}").status_code == 200

    assert client.delete(f"/api/v1/boxes/{box['id']}").status_code == 204
    deleted = client.delete(f"/api/v1/categories/{category['id']}")
    assert deleted.status_code == 204
    assert deleted.content == b""
    assert client.get(f"/api/v1/categories/{category['id']}").status_code == 404


def test_category_box_count_in_list(client: TestClient) -> None:
    category = create_category(client)
    create_box(client, category["id"])
    create_box(client, category["id"])

    listed = client.get("/api/v1/categories").json()
    assert listed[0]["box_count"] == 2
