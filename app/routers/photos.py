"""Photo endpoints."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, File, Form, Path, Response, UploadFile, status
from fastapi.responses import FileResponse

from app.dependencies import DatabaseDep, SettingsDep
from app.schemas import PhotoRead
from app.services import photos as photo_service

router = APIRouter(prefix="/api/v1", tags=["Фотографии"])

BoxIdPath = Annotated[int, Path(gt=0, description="ID ящика")]
PhotoIdPath = Annotated[int, Path(gt=0, description="ID фотографии")]

PHOTO_NOT_FOUND = {404: {"description": "Фотография или ящик не найдены"}}


@router.post(
    "/boxes/{box_id}/photos",
    response_model=PhotoRead,
    status_code=status.HTTP_201_CREATED,
    summary="Загрузить фото содержимого",
    description=(
        "Принимает JPEG, PNG или WebP в поле multipart-формы `file`. Формат "
        "определяется по содержимому файла. Изображение поворачивается по EXIF, "
        "очищается от метаданных и уменьшается до настроенной максимальной стороны. "
        "Первое фото ящика автоматически становится основным."
    ),
    responses={
        404: {"description": "Ящик не найден"},
        413: {"description": "Файл превышает допустимый размер"},
        415: {"description": "Формат файла не поддерживается или файл не является изображением"},
        422: {"description": "Повреждённое изображение или превышен лимит пикселей"},
    },
)
def upload_box_photo(
    box_id: BoxIdPath,
    db: DatabaseDep,
    settings: SettingsDep,
    file: Annotated[UploadFile, File(description="Файл изображения JPEG, PNG или WebP")],
    is_primary: Annotated[
        bool, Form(description="Сделать это фото основным")
    ] = False,
) -> PhotoRead:
    try:
        file.file.seek(0)
        data = file.file.read(settings.max_photo_bytes + 1)
    finally:
        file.file.close()
    return photo_service.upload_photo(
        db,
        settings,
        box_id,
        data,
        original_filename=file.filename,
        make_primary=is_primary,
    )


@router.get(
    "/photos/{photo_id}",
    response_model=PhotoRead,
    summary="Метаданные фотографии",
    responses=PHOTO_NOT_FOUND,
)
def get_photo(photo_id: PhotoIdPath, db: DatabaseDep) -> PhotoRead:
    return photo_service.get_photo(db, photo_id)


@router.get(
    "/photos/{photo_id}/file",
    response_class=FileResponse,
    summary="Файл фотографии",
    description="Возвращает изображение с сохранённым Content-Type.",
    responses={
        200: {
            "description": "Изображение",
            "content": {
                "image/jpeg": {},
                "image/png": {},
                "image/webp": {},
            },
        },
        **PHOTO_NOT_FOUND,
    },
)
def get_photo_file(
    photo_id: PhotoIdPath, db: DatabaseDep, settings: SettingsDep
) -> FileResponse:
    path, media_type = photo_service.get_photo_file(db, settings, photo_id)
    return FileResponse(
        path,
        media_type=media_type,
        headers={"Cache-Control": "private, no-cache"},
    )


@router.post(
    "/photos/{photo_id}/primary",
    response_model=PhotoRead,
    summary="Сделать фото основным",
    description="Назначает фотографию основной для её ящика и снимает этот признак с прежней.",
    responses=PHOTO_NOT_FOUND,
)
def set_primary_photo(photo_id: PhotoIdPath, db: DatabaseDep) -> PhotoRead:
    return photo_service.set_primary_photo(db, photo_id)


@router.delete(
    "/photos/{photo_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Удалить фотографию",
    description=(
        "Удаляет запись и файл. Если удалённое фото было основным, основным "
        "становится самое раннее из оставшихся фото ящика."
    ),
    responses=PHOTO_NOT_FOUND,
)
def delete_photo(
    photo_id: PhotoIdPath, db: DatabaseDep, settings: SettingsDep
) -> Response:
    photo_service.delete_photo(db, settings, photo_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)

