"""Operations on uploaded files on disk."""

from __future__ import annotations

import logging
from pathlib import Path

logger = logging.getLogger(__name__)


def remove_upload(upload_dir: Path, stored_name: str) -> None:
    """Delete a photo file, never leaving the configured upload directory.

    A failure to unlink is logged but does not undo an already committed
    metadata change: the record of the file is gone, so an orphaned file is
    harmless and can be cleaned up separately.
    """

    safe_name = Path(stored_name).name
    if not safe_name or safe_name != stored_name:
        logger.warning("Refusing to delete unexpected upload name: %r", stored_name)
        return
    path = upload_dir / safe_name
    try:
        path.unlink(missing_ok=True)
    except OSError:
        logger.warning("Could not delete photo file %s", path, exc_info=True)

