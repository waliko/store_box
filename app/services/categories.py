"""Category service."""

from __future__ import annotations

import sqlite3

from app.database import Database
from app.errors import ConflictError, NotFoundError
from app.schemas import CategoryCreate, CategoryRead, CategoryUpdate
from app.utils import normalize_for_search, utc_now

CATEGORY_SELECT = """
SELECT
    c.id,
    c.name,
    c.letter,
    c.created_at,
    c.updated_at,
    (SELECT COUNT(*) FROM boxes b WHERE b.category_id = c.id) AS box_count
FROM categories c
"""


def _row_to_category(row: sqlite3.Row) -> CategoryRead:
    return CategoryRead(
        id=row["id"],
        name=row["name"],
        letter=row["letter"],
        box_count=row["box_count"],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


def list_categories(db: Database) -> list[CategoryRead]:
    with db.connect() as connection:
        rows = connection.execute(
            f"{CATEGORY_SELECT} ORDER BY c.letter COLLATE NOCASE, c.id"
        ).fetchall()
    return [_row_to_category(row) for row in rows]


def get_category(db: Database, category_id: int) -> CategoryRead:
    with db.connect() as connection:
        row = connection.execute(
            f"{CATEGORY_SELECT} WHERE c.id = ?", (category_id,)
        ).fetchone()
    if row is None:
        raise NotFoundError("Категория не найдена.")
    return _row_to_category(row)


def create_category(db: Database, data: CategoryCreate) -> CategoryRead:
    name_key = normalize_for_search(data.name)
    now = utc_now()
    with db.transaction() as connection:
        same_name = connection.execute(
            "SELECT name FROM categories WHERE name_key = ?", (name_key,)
        ).fetchone()
        if same_name is not None:
            raise ConflictError(
                f"Категория с названием «{same_name['name']}» уже существует."
            )
        same_letter = connection.execute(
            "SELECT name FROM categories WHERE letter = ?", (data.letter,)
        ).fetchone()
        if same_letter is not None:
            raise ConflictError(
                f"Буква «{data.letter}» уже используется категорией «{same_letter['name']}»."
            )
        cursor = connection.execute(
            """
            INSERT INTO categories (name, name_key, letter, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (data.name, name_key, data.letter, now, now),
        )
        category_id = cursor.lastrowid
    return get_category(db, category_id)


def update_category(
    db: Database, category_id: int, data: CategoryUpdate
) -> CategoryRead:
    with db.transaction() as connection:
        current = connection.execute(
            "SELECT id, name, letter FROM categories WHERE id = ?", (category_id,)
        ).fetchone()
        if current is None:
            raise NotFoundError("Категория не найдена.")

        new_name = current["name"]
        new_name_key: str | None = None
        new_letter = current["letter"]

        if "name" in data.model_fields_set and data.name is not None:
            candidate_key = normalize_for_search(data.name)
            conflict = connection.execute(
                "SELECT name FROM categories WHERE name_key = ? AND id <> ?",
                (candidate_key, category_id),
            ).fetchone()
            if conflict is not None:
                raise ConflictError(
                    f"Категория с названием «{conflict['name']}» уже существует."
                )
            new_name = data.name
            new_name_key = candidate_key

        if "letter" in data.model_fields_set and data.letter is not None:
            if data.letter != current["letter"]:
                conflict = connection.execute(
                    "SELECT name FROM categories WHERE letter = ? AND id <> ?",
                    (data.letter, category_id),
                ).fetchone()
                if conflict is not None:
                    raise ConflictError(
                        f"Буква «{data.letter}» уже используется категорией «{conflict['name']}»."
                    )
                box_count = connection.execute(
                    "SELECT COUNT(*) AS count FROM boxes WHERE category_id = ?",
                    (category_id,),
                ).fetchone()["count"]
                if box_count:
                    raise ConflictError(
                        "Нельзя изменить букву категории, пока в ней есть ящики "
                        f"({box_count} шт.): коды ящиков зависят от буквы. "
                        "Сначала переместите или удалите эти ящики."
                    )
                new_letter = data.letter

        connection.execute(
            "UPDATE categories SET name = ?, name_key = ?, letter = ?, updated_at = ? "
            "WHERE id = ?",
            (
                new_name,
                new_name_key if new_name_key is not None else normalize_for_search(new_name),
                new_letter,
                utc_now(),
                category_id,
            ),
        )
    return get_category(db, category_id)


def delete_category(db: Database, category_id: int) -> None:
    with db.transaction() as connection:
        current = connection.execute(
            "SELECT id FROM categories WHERE id = ?", (category_id,)
        ).fetchone()
        if current is None:
            raise NotFoundError("Категория не найдена.")
        box_count = connection.execute(
            "SELECT COUNT(*) AS count FROM boxes WHERE category_id = ?", (category_id,)
        ).fetchone()["count"]
        if box_count:
            raise ConflictError(
                "Нельзя удалить категорию, пока в ней есть ящики "
                f"({box_count} шт.). Сначала переместите или удалите их."
            )
        connection.execute("DELETE FROM categories WHERE id = ?", (category_id,))
