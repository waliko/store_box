"""Box CRUD, automatic codes, moving between categories and contents."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from app.database import Database
from app.schemas import BoxCreate, MAX_CONTENTS_PER_BOX
from app.services.boxes import create_box as create_box_service
from tests.helpers import create_box, create_category


def test_create_box_assigns_codes_by_category(client: TestClient) -> None:
    cables = create_category(client, "Кабели", "К")
    tools = create_category(client, "Инструменты", "И")

    first = create_box(
        client,
        cables["id"],
        description="  Стеллаж 2, полка 3  ",
        contents=[
            {"name": "  Кабель USB-C  ", "quantity": 2, "note": "  Новый  "},
            {"name": "Блок питания"},
        ],
    )

    assert first["code"] == "К01"
    assert first["category"] == {"id": cables["id"], "name": "Кабели", "letter": "К"}
    assert first["description"] == "Стеллаж 2, полка 3"
    assert first["photos"] == []
    assert first["created_at"].endswith("Z")
    assert first["updated_at"].endswith("Z")
    assert [(item["name"], item["quantity"], item["note"]) for item in first["contents"]] == [
        ("Кабель USB-C", 2, "Новый"),
        ("Блок питания", 1, None),
    ]
    assert all(isinstance(item["id"], int) for item in first["contents"])

    second = create_box(client, cables["id"])
    other = create_box(client, tools["id"])
    assert second["code"] == "К02"
    assert other["code"] == "И01"
    assert second["description"] is None
    assert second["contents"] == []

    all_boxes = client.get("/api/v1/boxes").json()
    assert all_boxes["total"] == 3
    assert [item["code"] for item in all_boxes["items"]] == ["И01", "К01", "К02"]
    summary = next(item for item in all_boxes["items"] if item["code"] == "К01")
    assert summary["contents_count"] == 2
    assert summary["photos_count"] == 0
    assert summary["primary_photo_url"] is None
    assert summary["category"]["letter"] == "К"


def test_create_box_without_description_or_contents(client: TestClient) -> None:
    category = create_category(client)
    response = client.post("/api/v1/boxes", json={"category_id": category["id"]})
    assert response.status_code == 201
    assert response.json()["description"] is None
    assert response.json()["contents"] == []


def test_create_box_validates_payload(client: TestClient) -> None:
    category = create_category(client)
    invalid_payloads = [
        {},
        {"category_id": 0},
        {"category_id": category["id"], "contents": [{"name": "   "}]},
        {"category_id": category["id"], "contents": [{"name": "Кабель", "quantity": 0}]},
        {"category_id": category["id"], "contents": [{"name": "Кабель", "extra": 1}]},
        {"category_id": category["id"], "unknown": True},
    ]
    for payload in invalid_payloads:
        response = client.post("/api/v1/boxes", json=payload)
        assert response.status_code == 422, payload

    assert client.post("/api/v1/boxes", json={"category_id": 999}).status_code == 404


def test_get_box_by_code_is_case_insensitive(client: TestClient) -> None:
    category = create_category(client)
    box = create_box(client, category["id"], contents=[{"name": "Кабель"}])

    for code in ("К01", "к01", "  к01  "):
        response = client.get(f"/api/v1/boxes/by-code/{code}")
        assert response.status_code == 200, code
        assert response.json()["id"] == box["id"]
        assert response.json()["contents"][0]["name"] == "Кабель"

    missing = client.get("/api/v1/boxes/by-code/К99")
    assert missing.status_code == 404
    assert "не найден" in missing.json()["detail"]
    assert client.get("/api/v1/boxes/999").status_code == 404


def test_blank_description_and_note_become_null(client: TestClient) -> None:
    category = create_category(client)
    box = create_box(
        client,
        category["id"],
        description="   ",
        contents=[{"name": "Кабель", "note": "   "}],
    )
    assert box["description"] is None
    assert box["contents"][0]["note"] is None


def test_list_boxes_pagination_and_category_filter(client: TestClient) -> None:
    cables = create_category(client, "Кабели", "К")
    tools = create_category(client, "Инструменты", "И")
    create_box(client, cables["id"], contents=[{"name": "Кабель"}])
    create_box(client, cables["id"])
    create_box(client, tools["id"])

    first_page = client.get("/api/v1/boxes", params={"limit": 2, "offset": 0})
    assert first_page.status_code == 200
    assert first_page.json()["total"] == 3
    assert first_page.json()["limit"] == 2
    assert first_page.json()["offset"] == 0
    assert [item["code"] for item in first_page.json()["items"]] == ["И01", "К01"]

    second_page = client.get("/api/v1/boxes", params={"limit": 2, "offset": 2})
    assert second_page.json()["total"] == 3
    assert [item["code"] for item in second_page.json()["items"]] == ["К02"]

    filtered = client.get("/api/v1/boxes", params={"category_id": cables["id"]})
    assert filtered.json()["total"] == 2
    assert {item["code"] for item in filtered.json()["items"]} == {"К01", "К02"}

    empty = client.get("/api/v1/boxes", params={"category_id": 999})
    assert empty.status_code == 200
    assert empty.json()["items"] == []
    assert empty.json()["total"] == 0

    for params in ({"limit": 0}, {"limit": 101}, {"offset": -1}, {"category_id": 0}):
        assert client.get("/api/v1/boxes", params=params).status_code == 422


def test_patch_box_description_and_clear_it(client: TestClient) -> None:
    category = create_category(client)
    box = create_box(client, category["id"], description="Старое")

    changed = client.patch(
        f"/api/v1/boxes/{box['id']}", json={"description": "  Новое описание  "}
    )
    assert changed.status_code == 200
    assert changed.json()["description"] == "Новое описание"
    assert changed.json()["code"] == box["code"]

    cleared = client.patch(f"/api/v1/boxes/{box['id']}", json={"description": None})
    assert cleared.status_code == 200
    assert cleared.json()["description"] is None

    for payload in ({}, {"category_id": None}, {"description": 123}, {"unknown": 1}):
        assert client.patch(f"/api/v1/boxes/{box['id']}", json=payload).status_code == 422
    assert client.patch("/api/v1/boxes/999", json={"description": "x"}).status_code == 404


def test_move_box_to_another_category_changes_code(client: TestClient) -> None:
    cables = create_category(client, "Кабели", "К")
    tools = create_category(client, "Инструменты", "И")
    moved = create_box(
        client, cables["id"], description="Будет перенесён", contents=[{"name": "Кабель"}]
    )
    kept = create_box(client, cables["id"])
    create_box(client, tools["id"])

    response = client.patch(
        f"/api/v1/boxes/{moved['id']}", json={"category_id": tools["id"]}
    )

    assert response.status_code == 200
    body = response.json()
    assert body["code"] == "И02"
    assert body["category"]["letter"] == "И"
    assert body["description"] == "Будет перенесён"
    assert [item["name"] for item in body["contents"]] == ["Кабель"]
    assert client.get("/api/v1/boxes/by-code/К01").status_code == 404
    assert client.get(f"/api/v1/boxes/{kept['id']}").json()["code"] == "К02"
    assert client.get(f"/api/v1/boxes/{moved['id']}").json() == body

    # After vacating К01, the next number is still based on the highest existing
    # number (К02), so the new box gets К03 rather than reusing the gap.
    fresh = create_box(client, cables["id"])
    assert fresh["code"] == "К03"


def test_move_box_to_same_category_and_unknown_category(client: TestClient) -> None:
    category = create_category(client)
    box = create_box(client, category["id"])

    same = client.patch(
        f"/api/v1/boxes/{box['id']}", json={"category_id": category["id"]}
    )
    assert same.status_code == 200
    assert same.json()["code"] == box["code"]
    assert client.get("/api/v1/boxes").json()["total"] == 1

    missing = client.patch(f"/api/v1/boxes/{box['id']}", json={"category_id": 999})
    assert missing.status_code == 404
    assert client.get(f"/api/v1/boxes/{box['id']}").json()["code"] == box["code"]


def test_delete_box_returns_204_and_removes_it(client: TestClient) -> None:
    category = create_category(client)
    box = create_box(client, category["id"])

    response = client.delete(f"/api/v1/boxes/{box['id']}")
    assert response.status_code == 204
    assert response.content == b""
    assert client.get(f"/api/v1/boxes/{box['id']}").status_code == 404
    assert client.delete(f"/api/v1/boxes/{box['id']}").status_code == 404
    assert client.patch(f"/api/v1/boxes/{box['id']}", json={"description": "x"}).status_code == 404
    assert client.get("/api/v1/boxes").json()["total"] == 0


def test_put_contents_replaces_whole_list_and_keeps_order(client: TestClient) -> None:
    category = create_category(client)
    box = create_box(client, category["id"], contents=[{"name": "Старое"}])
    old_id = box["contents"][0]["id"]

    response = client.put(
        f"/api/v1/boxes/{box['id']}/contents",
        json={
            "items": [
                {"name": "  Кабель USB-C ", "quantity": 3, "note": " Синий "},
                {"name": "Блок питания"},
                {"name": "Инструкция", "quantity": 1, "note": None},
            ]
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert [(item["name"], item["quantity"], item["note"]) for item in body["contents"]] == [
        ("Кабель USB-C", 3, "Синий"),
        ("Блок питания", 1, None),
        ("Инструкция", 1, None),
    ]
    assert all(item["id"] != old_id for item in body["contents"])
    assert body["code"] == box["code"]
    assert body["created_at"] == box["created_at"]
    assert client.get(f"/api/v1/boxes/{box['id']}").json()["contents"] == body["contents"]

    cleared = client.put(f"/api/v1/boxes/{box['id']}/contents", json={"items": []})
    assert cleared.status_code == 200
    assert cleared.json()["contents"] == []

    assert (
        client.put("/api/v1/boxes/999/contents", json={"items": []}).status_code == 404
    )


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"items": None},
        {"items": [{"name": "   "}]},
        {"items": [{"name": "Кабель", "quantity": 0}]},
        {"items": [{"name": "Кабель", "note": "x" * 501}]},
        {"items": [{"name": "Кабель", "extra": True}]},
        {"items": [], "extra": True},
    ],
)
def test_put_contents_validation(client: TestClient, payload: dict) -> None:
    category = create_category(client)
    box = create_box(client, category["id"], contents=[{"name": "Исходное"}])

    response = client.put(f"/api/v1/boxes/{box['id']}/contents", json=payload)

    assert response.status_code == 422
    current = client.get(f"/api/v1/boxes/{box['id']}").json()
    assert [item["name"] for item in current["contents"]] == ["Исходное"]


def test_put_contents_rejects_too_many_items(client: TestClient) -> None:
    category = create_category(client)
    box = create_box(client, category["id"])
    items = [{"name": f"Позиция {index}"} for index in range(MAX_CONTENTS_PER_BOX + 1)]

    response = client.put(f"/api/v1/boxes/{box['id']}/contents", json={"items": items})
    assert response.status_code == 422


def test_category_has_only_99_codes(client: TestClient) -> None:
    category = create_category(client, "Кабели", "К")
    for index in range(1, 100):
        box = create_box(client, category["id"])
        assert box["code"] == f"К{index:02d}"

    overflow = client.post("/api/v1/boxes", json={"category_id": category["id"]})
    assert overflow.status_code == 409
    assert "все 99 кодов" in overflow.json()["detail"]
    assert client.get("/api/v1/boxes").json()["total"] == 99

    last = client.get("/api/v1/boxes/by-code/К99").json()
    assert client.delete(f"/api/v1/boxes/{last['id']}").status_code == 204
    replacement = create_box(client, category["id"])
    assert replacement["code"] == "К99"


def test_moving_into_full_category_is_rejected(client: TestClient) -> None:
    full = create_category(client, "Полная", "П")
    other = create_category(client, "Другая", "Д")
    for _ in range(99):
        create_box(client, full["id"])
    box = create_box(client, other["id"])

    response = client.patch(
        f"/api/v1/boxes/{box['id']}", json={"category_id": full["id"]}
    )

    assert response.status_code == 409
    assert client.get(f"/api/v1/boxes/{box['id']}").json()["code"] == "Д01"


def test_concurrent_box_creation_allocates_unique_sequential_codes(
    client: TestClient, settings
) -> None:
    category = create_category(client)
    database = Database(settings.database_path)

    def create(number: int) -> dict:
        return create_box_service(
            database, BoxCreate(category_id=category["id"])
        ).model_dump()

    with ThreadPoolExecutor(max_workers=8) as executor:
        boxes = list(executor.map(create, range(20)))

    assert sorted(box["code"] for box in boxes) == [
        f"К{index:02d}" for index in range(1, 21)
    ]
    assert {box["id"] for box in boxes} == set(range(1, 21))
    assert client.get("/api/v1/boxes").json()["total"] == 20


def test_list_boxes_can_be_sorted_newest_first(client: TestClient) -> None:
    category = create_category(client)
    create_box(client, category["id"], description="Первый")
    create_box(client, category["id"], description="Второй")
    create_box(client, category["id"], description="Третий")

    newest = client.get("/api/v1/boxes", params={"sort": "newest"})
    assert newest.status_code == 200
    assert [item["code"] for item in newest.json()["items"]] == ["К03", "К02", "К01"]

    page = client.get(
        "/api/v1/boxes", params={"sort": "newest", "limit": 2, "offset": 1}
    )
    assert page.status_code == 200
    assert page.json()["total"] == 3
    assert [item["code"] for item in page.json()["items"]] == ["К02", "К01"]

    default = client.get("/api/v1/boxes")
    assert [item["code"] for item in default.json()["items"]] == ["К01", "К02", "К03"]
    assert client.get("/api/v1/boxes", params={"sort": "unknown"}).status_code == 422


def test_newest_sort_combines_with_category_filter(client: TestClient) -> None:
    first = create_category(client, "Кабели", "К")
    second = create_category(client, "Инструменты", "И")
    create_box(client, first["id"])
    create_box(client, second["id"])
    create_box(client, first["id"])

    filtered = client.get(
        "/api/v1/boxes",
        params={"category_id": first["id"], "sort": "newest"},
    )
    assert filtered.status_code == 200
    assert [item["code"] for item in filtered.json()["items"]] == ["К02", "К01"]
