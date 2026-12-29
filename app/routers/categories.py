"""Category endpoints."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Path, Response, status

from app.dependencies import DatabaseDep
from app.schemas import CategoryCreate, CategoryRead, CategoryUpdate
from app.services import categories as category_service

router = APIRouter(prefix="/api/v1/categories", tags=["Категории"])

CategoryIdPath = Annotated[int, Path(gt=0, description="ID категории")]

NOT_FOUND = {404: {"description": "Категория не найдена"}}
CONFLICT = {
    409: {
        "description": (
            "Конфликт: название или буква уже заняты, либо в категории есть ящики"
        )
    }
}


@router.get(
    "",
    response_model=list[CategoryRead],
    summary="Список категорий",
    description="Возвращает все категории, отсортированные по букве, с числом ящиков.",
)
def list_categories(db: DatabaseDep) -> list[CategoryRead]:
    return category_service.list_categories(db)


@router.post(
    "",
    response_model=CategoryRead,
    status_code=status.HTTP_201_CREATED,
    summary="Создать категорию",
    description=(
        "Создаёт категорию и закрепляет за ней одну букву. Буква станет префиксом "
        "кодов всех ящиков этой категории."
    ),
    responses=CONFLICT,
)
def create_category(payload: CategoryCreate, db: DatabaseDep) -> CategoryRead:
    return category_service.create_category(db, payload)


@router.get(
    "/{category_id}",
    response_model=CategoryRead,
    summary="Получить категорию",
    responses=NOT_FOUND,
)
def get_category(category_id: CategoryIdPath, db: DatabaseDep) -> CategoryRead:
    return category_service.get_category(db, category_id)


@router.patch(
    "/{category_id}",
    response_model=CategoryRead,
    summary="Изменить категорию",
    description=(
        "Можно переименовать категорию. Букву можно изменить только пока в категории "
        "нет ящиков: от буквы зависят их коды."
    ),
    responses={**NOT_FOUND, **CONFLICT},
)
def update_category(
    category_id: CategoryIdPath, payload: CategoryUpdate, db: DatabaseDep
) -> CategoryRead:
    return category_service.update_category(db, category_id, payload)


@router.delete(
    "/{category_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Удалить категорию",
    description="Удалить можно только категорию без ящиков.",
    responses={**NOT_FOUND, **CONFLICT},
)
def delete_category(category_id: CategoryIdPath, db: DatabaseDep) -> Response:
    category_service.delete_category(db, category_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)

