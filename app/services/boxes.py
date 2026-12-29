"""Box, content and code-allocation service."""

from __future__ import annotations

import sqlite3

from app.config import Settings
from app.database import Database
from app.errors import ConflictError, NotFoundError
from app.schemas import (
    BoxCreate,
    BoxList,
    BoxRead,
    BoxUpdate,
    CategoryRef,
    ContentItemInput,
    ContentItemRead,
)
from app.services.serializers import (
    BOX_SUMMARY_SELECT,
    box_to_summary,
    content_to_read,
    photo_to_read,
)
from app.services.uploads import remove_upload
from app.utils import normalize_for_search, utc_now

MAX_BOX_NUMBER = 99


def _category_row(
    connection: sqlite3.Connection, category_id: int
) -> sqlite3.Row:
    row = connection.execute(
        "SELECT id, name, letter FROM categories WHERE id = ?", (category_id,)
    ).fetchone()
    if row is None:
        raise NotFoundError("Категория не найдена.")
    return row


def _box_row(connection: sqlite3.Connection, box_id: int) -> sqlite3.Row:
    row = connection.execute(
        f"{BOX_SUMMARY_SELECT} WHERE b.id = ?", (box_id,)
    ).fetchone()
    if row is None:
        raise NotFoundError("Ящик не найден.")
    return row


def _allocate_number(connection: sqlite3.Connection, category: sqlite3.Row) -> int:
    """Return the next number for a category inside an active write transaction."""

    max_number = connection.execute(
        "SELECT COALESCE(MAX(number), 0) AS max_number FROM boxes WHERE category_id = ?",
        (category["id"],),
    ).fetchone()["max_number"]
    if max_number >= MAX_BOX_NUMBER:
        raise ConflictError(
            f"В категории «{category['name']}» (буква {category['letter']}) "
            f"заняты все {MAX_BOX_NUMBER} кодов."
        )
    return int(max_number) + 1


def _insert_contents(
    connection: sqlite3.Connection,
    box_id: int,
    items: list[ContentItemInput],
) -> None:
    records = []
    for position, item in enumerate(items, start=1):
        records.append(
            (
                box_id,
                position,
                item.name,
                normalize_for_search(item.name),
                item.quantity,
                item.note,
                normalize_for_search(item.note) if item.note else None,
            )
        )
    if records:
        connection.executemany(
            """
            INSERT INTO box_contents (
                box_id, position, name, name_search, quantity, note, note_search
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            records,
        )


def _read_contents(connection: sqlite3.Connection, box_id: int) -> list[ContentItemRead]:
    rows = connection.execute(
        "SELECT * FROM box_contents WHERE box_id = ? ORDER BY position, id",
        (box_id,),
    ).fetchall()
    return [content_to_read(row) for row in rows]


def _box_details(connection: sqlite3.Connection, row: sqlite3.Row) -> BoxRead:
    photo_rows = connection.execute(
        "SELECT * FROM photos WHERE box_id = ? ORDER BY is_primary DESC, id",
        (row["id"],),
    ).fetchall()
    return BoxRead(
        id=row["id"],
        code=row["code"],
        category=CategoryRef(
            id=row["category_id"],
            name=row["category_name"],
            letter=row["category_letter"],
        ),
        description=row["description"],
        contents=_read_contents(connection, row["id"]),
        photos=[photo_to_read(photo_row) for photo_row in photo_rows],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


def create_box(db: Database, data: BoxCreate) -> BoxRead:
    with db.transaction() as connection:
        category = _category_row(connection, data.category_id)
        number = _allocate_number(connection, category)
        code = f"{category['letter']}{number:02d}"
        now = utc_now()
        cursor = connection.execute(
            """
            INSERT INTO boxes (code, category_id, number, description, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (code, category["id"], number, data.description, now, now),
        )
        box_id = cursor.lastrowid
        _insert_contents(connection, box_id, data.contents)
        return _box_details(connection, _box_row(connection, box_id))


def get_box(db: Database, box_id: int) -> BoxRead:
    with db.connect() as connection:
        return _box_details(connection, _box_row(connection, box_id))


def get_box_by_code(db: Database, code: str) -> BoxRead:
    normalized_code = code.strip().upper()
    with db.connect() as connection:
        row = connection.execute(
            f"{BOX_SUMMARY_SELECT} WHERE b.code = ?", (normalized_code,)
        ).fetchone()
        if row is None:
            raise NotFoundError(f"Ящик с кодом «{normalized_code}» не найден.")
        return _box_details(connection, row)


def list_boxes(
    db: Database,
    *,
    category_id: int | None = None,
    limit: int,
    offset: int,
    sort: str = "code",
) -> BoxList:
    where = ""
    params: list[object] = []
    if category_id is not None:
        where = " WHERE b.category_id = ?"
        params.append(category_id)

    order_by = (
        "b.created_at DESC, b.id DESC" if sort == "newest" else "b.code, b.id"
    )

    with db.connect() as connection:
        total = connection.execute(
            f"SELECT COUNT(*) AS total FROM boxes b{where}", params
        ).fetchone()["total"]
        rows = connection.execute(
            f"{BOX_SUMMARY_SELECT}{where} ORDER BY {order_by} LIMIT ? OFFSET ?",
            [*params, limit, offset],
        ).fetchall()
    return BoxList(
        items=[box_to_summary(row) for row in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


def update_box(db: Database, box_id: int, data: BoxUpdate) -> BoxRead:
    with db.transaction() as connection:
        current = _box_row(connection, box_id)
        category_id = current["category_id"]
        number = current["number"]
        code = current["code"]

        if "category_id" in data.model_fields_set and data.category_id is not None:
            target_category = _category_row(connection, data.category_id)
            if target_category["id"] != category_id:
                category_id = target_category["id"]
                number = _allocate_number(connection, target_category)
                code = f"{target_category['letter']}{number:02d}"

        description = current["description"]
        if "description" in data.model_fields_set:
            description = data.description

        connection.execute(
            """
            UPDATE boxes
            SET code = ?, category_id = ?, number = ?, description = ?, updated_at = ?
            WHERE id = ?
            """,
            (code, category_id, number, description, utc_now(), box_id),
        )
        return _box_details(connection, _box_row(connection, box_id))


def replace_contents(
    db: Database, box_id: int, items: list[ContentItemInput]
) -> BoxRead:
    with db.transaction() as connection:
        _box_row(connection, box_id)
        connection.execute("DELETE FROM box_contents WHERE box_id = ?", (box_id,))
        _insert_contents(connection, box_id, items)
        connection.execute(
            "UPDATE boxes SET updated_at = ? WHERE id = ?", (utc_now(), box_id)
        )
        return _box_details(connection, _box_row(connection, box_id))


def delete_box(db: Database, settings: Settings, box_id: int) -> None:
    with db.transaction() as connection:
        _box_row(connection, box_id)
        stored_names = [
            row["stored_name"]
            for row in connection.execute(
                "SELECT stored_name FROM photos WHERE box_id = ?", (box_id,)
            ).fetchall()
        ]
        connection.execute("DELETE FROM boxes WHERE id = ?", (box_id,))

    # The transaction is committed; contents and photo metadata are already
    # gone through ON DELETE CASCADE. Remove the corresponding files.
    for stored_name in stored_names:
        remove_upload(settings.upload_dir, stored_name)
