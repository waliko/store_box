"""FastAPI application entry point."""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from app import __version__
from app.config import Settings
from app.database import Database
from app.dependencies import DatabaseDep
from app.errors import AppError
from app.routers import boxes, categories, photos, search, service, stats, web

logger = logging.getLogger(__name__)

DESCRIPTION = """
REST API и веб-интерфейс для учёта ящиков на складе.

* **Категория** задаёт букву, которая становится префиксом кода ящика.
* **Код ящика** — буква категории и две цифры (01–99), например `К01`.
* **Содержимое** — упорядоченный список позиций: название, количество, примечание.
* **Фотографии** хранятся файлами на диске, метаданные — в SQLite.
* **Поиск** идёт по названиям и примечаниям содержимого.

Веб-интерфейс доступен по адресу `/`. Аутентификация в первой версии не предусмотрена.
""".strip()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings: Settings = app.state.settings
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    app.state.db.initialize()
    yield


def create_app(settings: Settings | None = None) -> FastAPI:
    """Application factory.

    Passing explicit settings isolates tests and alternative deployments from
    the default ``data/`` directory.
    """

    resolved_settings = settings or Settings.from_env()
    app = FastAPI(
        title="Box Storage API",
        description=DESCRIPTION,
        version=__version__,
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
        lifespan=lifespan,
    )
    app.state.settings = resolved_settings
    app.state.db = Database(resolved_settings.database_path)

    @app.exception_handler(AppError)
    async def handle_app_error(request: Request, exc: AppError) -> JSONResponse:
        if exc.status_code >= 500:
            logger.error(
                "Request failed with storage error: %s %s",
                request.method,
                request.url.path,
                exc_info=True,
            )
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})

    @app.get("/health", tags=["Служебные"], summary="Проверка работоспособности")
    def health(db: DatabaseDep) -> dict[str, str]:
        with db.connect() as connection:
            connection.execute("SELECT 1").fetchone()
        return {"status": "ok", "version": __version__}

    app.include_router(categories.router)
    app.include_router(boxes.router)
    app.include_router(photos.router)
    app.include_router(search.router)
    app.include_router(stats.router)
    app.include_router(service.router)
    app.mount(
        "/static",
        StaticFiles(directory=web.WEB_DIR / "static"),
        name="static",
    )
    app.include_router(web.router)
    return app


app = create_app()
