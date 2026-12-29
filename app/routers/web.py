"""Serving the single-page web interface and its client-side routes."""

from __future__ import annotations

from fastapi import APIRouter
from fastapi.responses import FileResponse

from app.config import PROJECT_ROOT

WEB_DIR = PROJECT_ROOT / "web"
INDEX_FILE = WEB_DIR / "index.html"

router = APIRouter(include_in_schema=False)


def _index_response() -> FileResponse:
    return FileResponse(
        INDEX_FILE,
        media_type="text/html",
        headers={"Cache-Control": "no-cache"},
    )


@router.get("/")
def index() -> FileResponse:
    return _index_response()


@router.get("/boxes")
def boxes_page() -> FileResponse:
    return _index_response()


@router.get("/boxes/new")
def new_box_page() -> FileResponse:
    return _index_response()


@router.get("/boxes/{box_id:int}")
def box_page(box_id: int) -> FileResponse:
    return _index_response()


@router.get("/categories")
def categories_page() -> FileResponse:
    return _index_response()


@router.get("/search")
def search_page() -> FileResponse:
    return _index_response()
