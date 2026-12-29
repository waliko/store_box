"""Photo validation, storage and metadata service."""

from __future__ import annotations

import io
import logging
import os
import sqlite3
from dataclasses import dataclass
from pathlib import Path
from uuid import uuid4

from PIL import Image, ImageOps, UnidentifiedImageError

from app.config import Settings
from app.database import Database
from app.errors import (
    AppError,
    NotFoundError,
    PayloadTooLargeError,
    StorageError,
    UnprocessableError,
    UnsupportedMediaTypeError,
)
from app.schemas import PhotoRead
from app.services.serializers import photo_to_read
from app.services.uploads import remove_upload
from app.utils import sanitize_filename, utc_now

logger = logging.getLogger(__name__)

ALLOWED_FORMATS: dict[str, tuple[str, str]] = {
    "JPEG": ("image/jpeg", "jpg"),
    "PNG": ("image/png", "png"),
    "WEBP": ("image/webp", "webp"),
}


@dataclass(frozen=True, slots=True)
class ProcessedPhoto:
    data: bytes
    content_type: str
    extension: str
    width: int
    height: int


def _prepare_for_jpeg(image: Image.Image) -> Image.Image:
    if image.mode in ("RGB", "L"):
        return image
    if image.mode in ("RGBA", "LA") or (
        image.mode == "P" and "transparency" in image.info
    ):
        rgba = image.convert("RGBA")
        background = Image.new("RGB", rgba.size, (255, 255, 255))
        background.paste(rgba, mask=rgba.getchannel("A"))
        return background
    return image.convert("RGB")


def process_photo(data: bytes, settings: Settings) -> ProcessedPhoto:
    """Validate an uploaded image and produce a normalized, stripped copy.

    Format is detected from the file itself, not from the client's MIME type.
    Accepted formats are re-encoded: EXIF orientation is applied, metadata is
    not copied, and the longest side is limited by ``max_photo_side``.
    """

    if not data:
        raise UnsupportedMediaTypeError("Файл пуст.")
    if len(data) > settings.max_photo_bytes:
        raise PayloadTooLargeError(
            f"Размер фотографии превышает допустимые {settings.max_photo_bytes} байт."
        )

    try:
        with Image.open(io.BytesIO(data)) as source:
            image_format = (source.format or "").upper()
            if image_format not in ALLOWED_FORMATS:
                raise UnsupportedMediaTypeError(
                    "Поддерживаются только изображения JPEG, PNG и WebP."
                )

            width, height = source.size
            if width <= 0 or height <= 0:
                raise UnprocessableError("Изображение имеет некорректный размер.")
            if width * height > settings.max_photo_pixels:
                raise UnprocessableError(
                    f"Изображение слишком большое: {width}×{height} пикселей. "
                    f"Допустимо не более {settings.max_photo_pixels} пикселей."
                )

            # Decode the whole image so that truncated or forged files are rejected.
            source.load()
            image = ImageOps.exif_transpose(source)
            image.thumbnail(
                (settings.max_photo_side, settings.max_photo_side),
                Image.Resampling.LANCZOS,
            )
            width, height = image.size

            output = io.BytesIO()
            if image_format == "JPEG":
                _prepare_for_jpeg(image).save(
                    output, format="JPEG", quality=90, optimize=True
                )
            elif image_format == "PNG":
                if image.mode not in ("RGB", "RGBA", "L", "LA", "P"):
                    image = image.convert("RGBA")
                image.save(output, format="PNG", optimize=True)
            else:  # WEBP
                if image.mode not in ("RGB", "RGBA"):
                    image = image.convert(
                        "RGBA"
                        if image.mode in ("LA", "P") or "transparency" in image.info
                        else "RGB"
                    )
                image.save(output, format="WEBP", quality=90, method=4)

            content_type, extension = ALLOWED_FORMATS[image_format]
            return ProcessedPhoto(
                data=output.getvalue(),
                content_type=content_type,
                extension=extension,
                width=width,
                height=height,
            )
    except AppError:
        raise
    except UnidentifiedImageError as exc:
        raise UnsupportedMediaTypeError(
            "Файл не является изображением поддерживаемого формата."
        ) from exc
    except Image.DecompressionBombError as exc:
        raise UnprocessableError("Изображение слишком большое.") from exc
    except (OSError, ValueError, SyntaxError) as exc:
        raise UnprocessableError(
            "Не удалось обработать изображение: файл повреждён."
        ) from exc


def _ensure_box_exists(connection: sqlite3.Connection, box_id: int) -> None:
    row = connection.execute("SELECT id FROM boxes WHERE id = ?", (box_id,)).fetchone()
    if row is None:
        raise NotFoundError("Ящик не найден.")


def _get_photo_row(connection: sqlite3.Connection, photo_id: int) -> sqlite3.Row:
    row = connection.execute("SELECT * FROM photos WHERE id = ?", (photo_id,)).fetchone()
    if row is None:
        raise NotFoundError("Фотография не найдена.")
    return row


def _touch_box(connection: sqlite3.Connection, box_id: int, timestamp: str) -> None:
    connection.execute(
        "UPDATE boxes SET updated_at = ? WHERE id = ?", (timestamp, box_id)
    )


def upload_photo(
    db: Database,
    settings: Settings,
    box_id: int,
    data: bytes,
    *,
    original_filename: str | None = None,
    make_primary: bool = False,
) -> PhotoRead:
    """Validate, store and attach a photo.

    The file is written before the metadata transaction; if the transaction
    fails (for example, the box was deleted concurrently), the new file is
    removed. The first photo of a box is always primary.
    """

    with db.connect() as connection:
        _ensure_box_exists(connection, box_id)

    processed = process_photo(data, settings)
    stored_name = f"{uuid4().hex}.{processed.extension}"
    destination = settings.upload_dir / stored_name
    temporary = settings.upload_dir / f".{stored_name}.tmp"
    try:
        settings.upload_dir.mkdir(parents=True, exist_ok=True)
        temporary.write_bytes(processed.data)
        os.replace(temporary, destination)
    except OSError as exc:
        try:
            temporary.unlink(missing_ok=True)
        except OSError:
            logger.warning("Could not remove temporary photo %s", temporary, exc_info=True)
        raise StorageError("Не удалось сохранить файл фотографии.") from exc

    try:
        with db.transaction() as connection:
            _ensure_box_exists(connection, box_id)
            photo_count = connection.execute(
                "SELECT COUNT(*) AS count FROM photos WHERE box_id = ?", (box_id,)
            ).fetchone()["count"]
            is_primary = bool(make_primary) or photo_count == 0
            if is_primary:
                connection.execute(
                    "UPDATE photos SET is_primary = 0 WHERE box_id = ?", (box_id,)
                )
            now = utc_now()
            cursor = connection.execute(
                """
                INSERT INTO photos (
                    box_id, stored_name, original_filename, content_type,
                    size_bytes, width, height, is_primary, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    box_id,
                    stored_name,
                    sanitize_filename(original_filename),
                    processed.content_type,
                    len(processed.data),
                    processed.width,
                    processed.height,
                    int(is_primary),
                    now,
                ),
            )
            photo_id = cursor.lastrowid
            _touch_box(connection, box_id, now)
            return photo_to_read(_get_photo_row(connection, photo_id))
    except BaseException:
        # Metadata was not committed (or the transaction failed), so the file
        # must not remain on disk.
        remove_upload(settings.upload_dir, stored_name)
        raise


def get_photo(db: Database, photo_id: int) -> PhotoRead:
    with db.connect() as connection:
        row = _get_photo_row(connection, photo_id)
    return photo_to_read(row)


def get_photo_file(db: Database, settings: Settings, photo_id: int) -> tuple[Path, str]:
    with db.connect() as connection:
        row = _get_photo_row(connection, photo_id)
    path = settings.upload_dir / row["stored_name"]
    if not path.is_file():
        raise NotFoundError("Файл фотографии отсутствует на диске.")
    return path, row["content_type"]


def set_primary_photo(db: Database, photo_id: int) -> PhotoRead:
    with db.transaction() as connection:
        row = _get_photo_row(connection, photo_id)
        box_id = row["box_id"]
        now = utc_now()
        # Clear first, then set: this satisfies the partial unique index that
        # allows at most one primary photo per box.
        connection.execute(
            "UPDATE photos SET is_primary = 0 WHERE box_id = ? AND is_primary = 1",
            (box_id,),
        )
        connection.execute(
            "UPDATE photos SET is_primary = 1 WHERE id = ?", (photo_id,)
        )
        _touch_box(connection, box_id, now)
        return photo_to_read(_get_photo_row(connection, photo_id))


def delete_photo(db: Database, settings: Settings, photo_id: int) -> None:
    with db.transaction() as connection:
        row = _get_photo_row(connection, photo_id)
        box_id = row["box_id"]
        stored_name = row["stored_name"]
        was_primary = bool(row["is_primary"])
        connection.execute("DELETE FROM photos WHERE id = ?", (photo_id,))
        if was_primary:
            next_photo = connection.execute(
                "SELECT id FROM photos WHERE box_id = ? ORDER BY id LIMIT 1",
                (box_id,),
            ).fetchone()
            if next_photo is not None:
                connection.execute(
                    "UPDATE photos SET is_primary = 1 WHERE id = ?",
                    (next_photo["id"],),
                )
        _touch_box(connection, box_id, utc_now())
    remove_upload(settings.upload_dir, stored_name)
