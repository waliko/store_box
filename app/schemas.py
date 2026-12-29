"""Pydantic request and response models."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

MAX_CONTENTS_PER_BOX = 500

CategoryId = Annotated[int, Field(gt=0)]


class InputModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


def _clean_required(value: str, field_title: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_title} не может быть пустым.")
    return cleaned


def _clean_optional(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


class CategoryCreate(InputModel):
    name: str = Field(
        min_length=1,
        max_length=100,
        description="Название категории, например «Кабели»",
        examples=["Кабели"],
    )
    letter: str = Field(
        min_length=1,
        description="Одна буква — префикс кода ящиков этой категории",
        examples=["К"],
    )

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        return _clean_required(value, "Название категории")

    @field_validator("letter")
    @classmethod
    def validate_letter(cls, value: str) -> str:
        letter = value.strip().upper()
        if len(letter) != 1 or not letter.isalpha():
            raise ValueError("Буква категории должна быть ровно одним символом-буквой.")
        return letter


class CategoryUpdate(InputModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    letter: str | None = Field(default=None, min_length=1)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _clean_required(value, "Название категории")

    @field_validator("letter")
    @classmethod
    def validate_letter(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return CategoryCreate.validate_letter(value)

    @model_validator(mode="after")
    def validate_update(self) -> "CategoryUpdate":
        if not self.model_fields_set:
            raise ValueError("Укажите хотя бы одно поле: name или letter.")
        if "name" in self.model_fields_set and self.name is None:
            raise ValueError("Поле name не может быть null.")
        if "letter" in self.model_fields_set and self.letter is None:
            raise ValueError("Поле letter не может быть null.")
        return self


class CategoryRef(BaseModel):
    id: int
    name: str
    letter: str


class CategoryRead(CategoryRef):
    box_count: int
    created_at: datetime
    updated_at: datetime


class ContentItemInput(InputModel):
    name: str = Field(
        min_length=1,
        max_length=200,
        description="Наименование позиции содержимого",
        examples=["Кабель USB-C"],
    )
    quantity: int = Field(default=1, ge=1, le=1_000_000, description="Количество")
    note: str | None = Field(default=None, max_length=500, description="Примечание")

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        return _clean_required(value, "Название позиции содержимого")

    @field_validator("note")
    @classmethod
    def validate_note(cls, value: str | None) -> str | None:
        return _clean_optional(value)


class ContentItemRead(ContentItemInput):
    id: int


class ContentListUpdate(InputModel):
    items: list[ContentItemInput] = Field(
        max_length=MAX_CONTENTS_PER_BOX,
        description="Полный новый список содержимого ящика. Пустой список очищает ящик.",
    )


class BoxCreate(InputModel):
    category_id: CategoryId = Field(description="ID категории содержимого")
    description: str | None = Field(
        default=None,
        max_length=2000,
        description="Произвольное описание ящика",
        examples=["Стеллаж 2, полка 3"],
    )
    contents: list[ContentItemInput] = Field(
        default_factory=list,
        max_length=MAX_CONTENTS_PER_BOX,
        description="Начальный список содержимого",
    )

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str | None) -> str | None:
        return _clean_optional(value)


class BoxUpdate(InputModel):
    category_id: CategoryId | None = Field(
        default=None,
        description="Новая категория; ящик получит новый код в этой категории",
    )
    description: str | None = Field(
        default=None,
        max_length=2000,
        description="Новое описание; null очищает описание",
    )

    @field_validator("category_id", mode="before")
    @classmethod
    def reject_null_category(cls, value: object) -> object:
        if value is None:
            raise ValueError("Поле category_id не может быть null.")
        return value

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str | None) -> str | None:
        return _clean_optional(value)

    @model_validator(mode="after")
    def validate_update(self) -> "BoxUpdate":
        if not self.model_fields_set:
            raise ValueError("Укажите хотя бы одно поле: category_id или description.")
        return self


class PhotoRead(BaseModel):
    id: int
    box_id: int
    url: str
    original_filename: str | None
    content_type: str
    size_bytes: int
    width: int
    height: int
    is_primary: bool
    created_at: datetime


class BoxSummary(BaseModel):
    id: int
    code: str
    category: CategoryRef
    description: str | None
    contents_count: int
    photos_count: int
    primary_photo_url: str | None
    created_at: datetime
    updated_at: datetime


class BoxRead(BaseModel):
    id: int
    code: str
    category: CategoryRef
    description: str | None
    contents: list[ContentItemRead]
    photos: list[PhotoRead]
    created_at: datetime
    updated_at: datetime


class BoxList(BaseModel):
    items: list[BoxSummary]
    total: int
    limit: int
    offset: int


class BoxSearchResult(BoxSummary):
    matched_contents: list[ContentItemRead]


class SearchResponse(BaseModel):
    query: str
    total: int
    limit: int
    offset: int
    items: list[BoxSearchResult]


class StatsRead(BaseModel):
    boxes_total: int
    categories_total: int
    contents_total: int
    photos_total: int


class ServiceConfigRead(BaseModel):
    max_photo_bytes: int
    max_photo_pixels: int
    max_photo_side: int
    accepted_photo_types: list[str]
