"""Summary counters for the dashboard."""

from __future__ import annotations

from app.database import Database
from app.schemas import StatsRead


def get_stats(db: Database) -> StatsRead:
    """Return totals in one consistent read snapshot."""

    with db.connect() as connection:
        connection.execute("BEGIN")
        row = connection.execute(
            """
            SELECT
                (SELECT COUNT(*) FROM boxes) AS boxes_total,
                (SELECT COUNT(*) FROM categories) AS categories_total,
                (SELECT COUNT(*) FROM box_contents) AS contents_total,
                (SELECT COUNT(*) FROM photos) AS photos_total
            """
        ).fetchone()
        connection.execute("COMMIT")
    return StatsRead(
        boxes_total=row["boxes_total"],
        categories_total=row["categories_total"],
        contents_total=row["contents_total"],
        photos_total=row["photos_total"],
    )

