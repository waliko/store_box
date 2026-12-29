"""Content search endpoint."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Query

from app.dependencies import DatabaseDep
from app.schemas import SearchResponse
from app.services import search as search_service

router = APIRouter(prefix="/api/v1", tags=["Поиск"])


@router.get(
    "/search",
    response_model=SearchResponse,
    summary="Поиск ящиков по содержимому",
    description=(
        "Ищет по названиям и примечаниям позиций содержимого без учёта регистра и "
        "разницы между «е» и «ё». Запрос разбивается на слова; ящик попадает в "
        "выдачу, только если в его содержимом встречаются все слова. Слова ищутся "
        "как подстроки, поэтому «кабел» найдёт и «кабель», и «кабели». Код, "
        "описание и название категории в поиске не участвуют."
    ),
)
def search_boxes(
    db: DatabaseDep,
    q: Annotated[
        str,
        Query(
            min_length=1,
            max_length=200,
            description="Слова для поиска по содержимому",
            examples=["кабель usb"],
        ),
    ],
    category_id: Annotated[
        int | None, Query(gt=0, description="Ограничить поиск одной категорией")
    ] = None,
    limit: Annotated[int, Query(ge=1, le=100, description="Размер страницы")] = 20,
    offset: Annotated[int, Query(ge=0, description="Смещение")] = 0,
) -> SearchResponse:
    return search_service.search_boxes(
        db,
        query=q,
        category_id=category_id,
        limit=limit,
        offset=offset,
    )

