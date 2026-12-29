"""Search by content: matching rules, pagination and filters."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from tests.helpers import create_box, create_category, upload_photo


@pytest.fixture
def search_data(client: TestClient) -> dict:
    cables = create_category(client, "Кабели", "К")
    tools = create_category(client, "Инструменты", "И")
    cable_box = create_box(
        client,
        cables["id"],
        description="Для кабелей",
        contents=[
            {"name": "Кабель USB-C", "quantity": 2, "note": "Новый"},
            {"name": "Блок питания", "note": "Гарантия 12 месяцев"},
        ],
    )
    mixed_box = create_box(
        client,
        cables["id"],
        description="Кабели и прочее",
        contents=[
            {"name": "Кабели сетевые"},
            {"name": "Ёмкость для воды"},
        ],
    )
    tools_box = create_box(
        client,
        tools["id"],
        description="Инструменты",
        contents=[
            {"name": "Отвёртка крестовая"},
            {"name": "Кабель HDMI"},
        ],
    )
    return {
        "cables": cables,
        "tools": tools,
        "cable_box": cable_box,
        "mixed_box": mixed_box,
        "tools_box": tools_box,
    }


def search(client: TestClient, query: str, **params):
    return client.get("/api/v1/search", params={"q": query, **params})


def codes(response) -> list[str]:
    return [item["code"] for item in response.json()["items"]]


def test_search_is_case_insensitive_and_returns_matched_contents(
    client: TestClient, search_data: dict
) -> None:
    response = search(client, "кабель")

    assert response.status_code == 200
    body = response.json()
    assert body["query"] == "кабель"
    assert body["total"] == 2
    assert body["limit"] == 20
    assert body["offset"] == 0
    # Results are ordered by code using SQLite's binary string comparison.
    assert [item["code"] for item in body["items"]] == ["И01", "К01"]
    tools_item, cable_item = body["items"]
    assert [item["name"] for item in tools_item["matched_contents"]] == ["Кабель HDMI"]
    assert [item["name"] for item in cable_item["matched_contents"]] == ["Кабель USB-C"]
    assert tools_item["category"]["letter"] == "И"
    assert cable_item["category"]["letter"] == "К"
    assert cable_item["contents_count"] == 2
    assert cable_item["photos_count"] == 0
    assert cable_item["primary_photo_url"] is None
    assert cable_item["description"] == "Для кабелей"

    upper = search(client, "КАБЕЛЬ")
    assert upper.status_code == 200
    assert codes(upper) == ["И01", "К01"]
    assert upper.json()["items"] == body["items"]


def test_search_finds_substrings_but_not_other_word_forms(
    client: TestClient, search_data: dict
) -> None:
    # «кабель» is a substring of «кабель» but not of «кабели».
    assert codes(search(client, "кабель")) == ["И01", "К01"]

    shorter = search(client, "кабел")
    assert shorter.status_code == 200
    assert shorter.json()["total"] == 3
    assert codes(shorter) == ["И01", "К01", "К02"]
    mixed = next(item for item in shorter.json()["items"] if item["code"] == "К02")
    assert [item["name"] for item in mixed["matched_contents"]] == ["Кабели сетевые"]

    assert search(client, "кабели").json()["total"] == 1
    assert codes(search(client, "кабели")) == ["К02"]
    assert search(client, "кабелей").json()["total"] == 0


def test_all_words_are_required_and_may_match_different_items_or_notes(
    client: TestClient, search_data: dict
) -> None:
    one_item = search(client, "кабель usb")
    assert one_item.status_code == 200
    assert one_item.json()["total"] == 1
    assert codes(one_item) == ["К01"]
    assert [item["name"] for item in one_item.json()["items"][0]["matched_contents"]] == [
        "Кабель USB-C"
    ]

    two_items = search(client, "кабель гарантия")
    assert two_items.json()["total"] == 1
    assert codes(two_items) == ["К01"]
    assert [item["name"] for item in two_items.json()["items"][0]["matched_contents"]] == [
        "Кабель USB-C",
        "Блок питания",
    ]

    # Order of words does not matter.
    assert codes(search(client, "гарантия кабель")) == ["К01"]
    # Surrounding punctuation is ignored.
    assert codes(search(client, "  кабель,   USB!  ")) == ["К01"]

    no_match = search(client, "кабель инструмент")
    assert no_match.status_code == 200
    assert no_match.json()["items"] == []
    assert no_match.json()["total"] == 0


def test_yo_and_e_are_equivalent(client: TestClient, search_data: dict) -> None:
    for query in ("емкость", "ёмкость", "ЕМКОСТЬ", "Ёмкость"):
        response = search(client, query)
        assert response.status_code == 200
        assert response.json()["total"] == 1, query
        assert codes(response) == ["К02"]
        assert [item["name"] for item in response.json()["items"][0]["matched_contents"]] == [
            "Ёмкость для воды"
        ]

    assert codes(search(client, "воды")) == ["К02"]


def test_search_does_not_match_code_description_or_category_name(
    client: TestClient, search_data: dict
) -> None:
    for query in ("К01", "К02", "Для кабелей", "Инструменты", "прочее"):
        response = search(client, query)
        assert response.status_code == 200, query
        assert response.json()["total"] == 0, query


def test_search_treats_like_wildcards_as_literal_characters(
    client: TestClient, search_data: dict
) -> None:
    for query in ("%", "_", "кабель%", "%кабель%", "кабел_"):
        response = search(client, query)
        assert response.status_code == 200, query
        assert response.json()["total"] == 0, query


def test_search_category_filter_and_pagination(
    client: TestClient, search_data: dict
) -> None:
    cables = search(client, "кабел", category_id=search_data["cables"]["id"])
    assert cables.status_code == 200
    assert cables.json()["total"] == 2
    assert codes(cables) == ["К01", "К02"]

    instruments = search(client, "кабел", category_id=search_data["tools"]["id"])
    assert instruments.json()["total"] == 1
    assert codes(instruments) == ["И01"]

    no_category = search(client, "кабел", category_id=999)
    assert no_category.status_code == 200
    assert no_category.json()["items"] == []
    assert no_category.json()["total"] == 0

    page = search(client, "кабел", limit=1, offset=1)
    assert page.status_code == 200
    assert page.json()["total"] == 3
    assert page.json()["limit"] == 1
    assert page.json()["offset"] == 1
    assert codes(page) == ["К01"]
    assert codes(search(client, "кабел", limit=2, offset=2)) == ["К02"]

    for params in ({"limit": 0}, {"limit": 101}, {"offset": -1}, {"category_id": 0}):
        assert search(client, "кабел", **params).status_code == 422


@pytest.mark.parametrize("query", ["", "   ", ",,,", "!?", "x" * 201])
def test_invalid_search_query_is_rejected(client: TestClient, query: str) -> None:
    response = search(client, query)
    assert response.status_code == 422


def test_missing_search_query_is_rejected(client: TestClient) -> None:
    assert client.get("/api/v1/search").status_code == 422


def test_search_reflects_contents_replacement(client: TestClient, search_data: dict) -> None:
    cable_box = search_data["cable_box"]
    replaced = client.put(
        f"/api/v1/boxes/{cable_box['id']}/contents",
        json={"items": [{"name": "Вилка электрическая"}]},
    )
    assert replaced.status_code == 200

    after_replace = search(client, "кабель")
    assert codes(after_replace) == ["И01"]
    assert after_replace.json()["total"] == 1
    assert codes(search(client, "вилка")) == ["К01"]
    assert codes(search(client, "блок питание")) == []

    client.put(f"/api/v1/boxes/{cable_box['id']}/contents", json={"items": []})
    assert search(client, "вилка").json()["total"] == 0


def test_search_result_includes_photo_summary(
    client: TestClient, search_data: dict
) -> None:
    photo = upload_photo(client, search_data["cable_box"]["id"]).json()

    response = search(client, "кабель")

    assert response.status_code == 200
    item = next(
        result for result in response.json()["items"] if result["code"] == "К01"
    )
    assert item["photos_count"] == 1
    assert item["primary_photo_url"] == photo["url"]
    assert [content["name"] for content in item["matched_contents"]] == ["Кабель USB-C"]
