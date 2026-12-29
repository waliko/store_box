"""Box and content endpoints."""

from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Path, Query, Response, status

from app.dependencies import DatabaseDep, SettingsDep
from app.schemas import (
    BoxCreate,
    BoxList,
    BoxRead,
    BoxUpdate,
    ContentListUpdate,
)
from app.services import boxes as box_service

router = APIRouter(prefix="/api/v1/boxes", tags=["Ящики"])

BoxIdPath = Annotated[int, Path(gt=0, description="ID ящика")]

NOT_FOUND = {404: {"description": "Ящик не найден"}}


@router.post(
    "",
    response_model=BoxRead,
    status_code=status.HTTP_201_CREATED,
    summary="Создать ящик",
    description=(
        "Создаёт ящик в выбранной категории. Код выдаётся автоматически: буква "
        "категории и следующий свободный номер 01–99. В категории может быть не "
        "более 99 ящиков."
    ),
    responses={
        404: {"description": "Категория не найдена"},
        409: {"description": "В категории заняты все 99 кодов"},
    },
)
def create_box(payload: BoxCreate, db: DatabaseDep) -> BoxRead:
    return box_service.create_box(db, payload)


@router.get(
    "",
    response_model=BoxList,
    summary="Список ящиков",
    description=(
        "Постраничный список ящиков с числом позиций содержимого, числом фото и "
        "ссылкой на основное фото. Сортировка — по коду или по времени создания "
        "(сначала новые)."
    ),
)
def list_boxes(
    db: DatabaseDep,
    category_id: Annotated[
        int | None, Query(gt=0, description="Фильтр по ID категории")
    ] = None,
    limit: Annotated[int, Query(ge=1, le=100, description="Размер страницы")] = 20,
    offset: Annotated[int, Query(ge=0, description="Смещение")] = 0,
    sort: Annotated[
        Literal["code", "newest"],
        Query(description="Сортировка: code — по коду, newest — сначала новые"),
    ] = "code",
) -> BoxList:
    return box_service.list_boxes(
        db, category_id=category_id, limit=limit, offset=offset, sort=sort
    )


@router.get(
    "/by-code/{code}",
    response_model=BoxRead,
    summary="Найти ящик по коду",
    description="Поиск по коду без учёта регистра, например «к01» найдёт «К01».",
    responses=NOT_FOUND,
)
def get_box_by_code(
    code: Annotated[
        str, Path(min_length=1, max_length=20, description="Код ящика, например К01")
    ],
    db: DatabaseDep,
) -> BoxRead:
    return box_service.get_box_by_code(db, code)


@router.get(
    "/{box_id}",
    response_model=BoxRead,
    summary="Получить ящик",
    description="Карточка ящика с содержимым и фотографиями.",
    responses=NOT_FOUND,
)
def get_box(box_id: BoxIdPath, db: DatabaseDep) -> BoxRead:
    return box_service.get_box(db, box_id)


@router.patch(
    "/{box_id}",
    response_model=BoxRead,
    summary="Изменить ящик",
    description=(
        "Меняет описание и/или категорию. При смене категории ящик получает новый "
        "свободный номер и новый код с буквой новой категории; содержимое и фото "
        "сохраняются."
    ),
    responses={
        **NOT_FOUND,
        409: {"description": "В новой категории заняты все 99 кодов"},
    },
)
def update_box(box_id: BoxIdPath, payload: BoxUpdate, db: DatabaseDep) -> BoxRead:
    return box_service.update_box(db, box_id, payload)


@router.delete(
    "/{box_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Удалить ящик",
    description="Удаляет ящик вместе с содержимым, метаданными фото и файлами фотографий.",
    responses=NOT_FOUND,
)
def delete_box(
    box_id: BoxIdPath, db: DatabaseDep, settings: SettingsDep
) -> Response:
    box_service.delete_box(db, settings, box_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put(
    "/{box_id}/contents",
    response_model=BoxRead,
    summary="Заменить содержимое ящика",
    description=(
        "Полностью заменяет список содержимого переданным массивом. Порядок позиций "
        "сохраняется. Пустой массив очищает ящик."
    ),
    responses=NOT_FOUND,
)
def replace_contents(
    box_id: BoxIdPath, payload: ContentListUpdate, db: DatabaseDep
) -> BoxRead:
    return box_service.replace_contents(db, box_id, payload.items)
