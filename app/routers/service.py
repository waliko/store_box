"""Public client configuration."""

from __future__ import annotations

from fastapi import APIRouter

from app.dependencies import SettingsDep
from app.schemas import ServiceConfigRead

router = APIRouter(prefix="/api/v1", tags=["Сервис"])


@router.get(
    "/config",
    response_model=ServiceConfigRead,
    summary="Параметры загрузки фотографий",
    description=(
        "Лимиты и допустимые MIME-типы, которые веб-интерфейс использует для "
        "подсказок и предварительной проверки файлов перед загрузкой."
    ),
)
def get_config(settings: SettingsDep) -> ServiceConfigRead:
    return ServiceConfigRead(
        max_photo_bytes=settings.max_photo_bytes,
        max_photo_pixels=settings.max_photo_pixels,
        max_photo_side=settings.max_photo_side,
        accepted_photo_types=["image/jpeg", "image/png", "image/webp"],
    )
