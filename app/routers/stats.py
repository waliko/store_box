"""Dashboard summary endpoint."""

from __future__ import annotations

from fastapi import APIRouter

from app.dependencies import DatabaseDep
from app.schemas import StatsRead
from app.services import stats as stats_service

router = APIRouter(prefix="/api/v1", tags=["Сводка"])


@router.get(
    "/stats",
    response_model=StatsRead,
    summary="Сводка по складу",
    description=(
        "Общее число ящиков, категорий, позиций содержимого и фотографий. "
        "Используется для обзора в веб-интерфейсе."
    ),
)
def get_stats(db: DatabaseDep) -> StatsRead:
    return stats_service.get_stats(db)
