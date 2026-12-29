"""Search by box contents."""

from __future__ import annotations

import sqlite3

from app.database import Database
from app.errors import UnprocessableError
from app.schemas import BoxSearchResult, SearchResponse
from app.services.serializers import (
    BOX_SUMMARY_SELECT,
    box_to_summary,
    content_to_read,
)
from app.utils import normalize_for_search

EDGE_PUNCTUATION = ".,;:!?()[]{}\"'«»…/\\"


def _content_matches(row: sqlite3.Row, tokens: list[str]) -> bool:
    searchable = (row["name_search"] or "", row["note_search"] or "")
    return any(token in field for token in tokens for field in searchable)


def search_boxes(
    db: Database,
    *,
    query: str,
    category_id: int | None,
    limit: int,
    offset: int,
) -> SearchResponse:
    cleaned_query = query.strip()
    # Split on whitespace, ignore surrounding punctuation and deduplicate words
    # while preserving their order. Hyphens inside a word stay significant.
    words = (
        word.strip(EDGE_PUNCTUATION)
        for word in normalize_for_search(cleaned_query).split()
    )
    tokens = list(dict.fromkeys(word for word in words if word))
    if not tokens:
        raise UnprocessableError("Поисковый запрос не может состоять только из пробелов.")

    filters: list[str] = []
    params: list[object] = []
    if category_id is not None:
        filters.append("b.category_id = ?")
        params.append(category_id)
    for token in tokens:
        filters.append(
            """
            EXISTS (
                SELECT 1 FROM box_contents bc
                WHERE bc.box_id = b.id
                  AND (
                      instr(bc.name_search, ?) > 0
                      OR (bc.note_search IS NOT NULL AND instr(bc.note_search, ?) > 0)
                  )
            )
            """
        )
        params.extend((token, token))
    where = " WHERE " + " AND ".join(filters)

    with db.connect() as connection:
        total = connection.execute(
            f"SELECT COUNT(*) AS total FROM boxes b{where}", params
        ).fetchone()["total"]
        rows = connection.execute(
            f"{BOX_SUMMARY_SELECT}{where} ORDER BY b.code, b.id LIMIT ? OFFSET ?",
            [*params, limit, offset],
        ).fetchall()

        matched_by_box: dict[int, list] = {}
        if rows:
            box_ids = [row["id"] for row in rows]
            placeholders = ", ".join("?" for _ in box_ids)
            content_rows = connection.execute(
                f"""
                SELECT * FROM box_contents
                WHERE box_id IN ({placeholders})
                ORDER BY box_id, position, id
                """,
                box_ids,
            ).fetchall()
            for content_row in content_rows:
                if _content_matches(content_row, tokens):
                    matched_by_box.setdefault(content_row["box_id"], []).append(
                        content_to_read(content_row)
                    )

    items = [
        BoxSearchResult.model_validate(
            {
                **box_to_summary(row).model_dump(),
                "matched_contents": matched_by_box.get(row["id"], []),
            }
        )
        for row in rows
    ]
    return SearchResponse(
        query=cleaned_query,
        total=total,
        limit=limit,
        offset=offset,
        items=items,
    )
