"""Conversion of database rows into API response models."""

from __future__ import annotations

from sqlite3 import Row

from app.schemas import BoxSummary, CategoryRef, ContentItemRead, PhotoRead

PHOTO_URL_TEMPLATE = "/api/v1/photos/{photo_id}/file"

# Keeps box summaries, box lists and search results on the same field set.
BOX_SUMMARY_SELECT = """
SELECT
    b.id,
    b.code,
    b.number,
    b.description,
    b.created_at,
    b.updated_at,
    c.id AS category_id,
    c.name AS category_name,
    c.letter AS category_letter,
    (SELECT COUNT(*) FROM box_contents bc WHERE bc.box_id = b.id) AS contents_count,
    (SELECT COUNT(*) FROM photos p WHERE p.box_id = b.id) AS photos_count,
    (SELECT p.id FROM photos p WHERE p.box_id = b.id AND p.is_primary = 1) AS primary_photo_id
FROM boxes b
JOIN categories c ON c.id = b.category_id
"""


def photo_url(photo_id: int) -> str:
    return PHOTO_URL_TEMPLATE.format(photo_id=photo_id)


def photo_to_read(row: Row) -> PhotoRead:
    return PhotoRead(
        id=row["id"],
        box_id=row["box_id"],
        url=photo_url(row["id"]),
        original_filename=row["original_filename"],
        content_type=row["content_type"],
        size_bytes=row["size_bytes"],
        width=row["width"],
        height=row["height"],
        is_primary=bool(row["is_primary"]),
        created_at=row["created_at"],
    )


def content_to_read(row: Row) -> ContentItemRead:
    return ContentItemRead(
        id=row["id"],
        name=row["name"],
        quantity=row["quantity"],
        note=row["note"],
    )


def box_to_summary(row: Row) -> BoxSummary:
    primary_photo_id = row["primary_photo_id"]
    return BoxSummary(
        id=row["id"],
        code=row["code"],
        category=CategoryRef(
            id=row["category_id"],
            name=row["category_name"],
            letter=row["category_letter"],
        ),
        description=row["description"],
        contents_count=row["contents_count"],
        photos_count=row["photos_count"],
        primary_photo_url=photo_url(primary_photo_id) if primary_photo_id else None,
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )
