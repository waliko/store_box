CREATE TABLE IF NOT EXISTS categories (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT    NOT NULL,
    name_key    TEXT    NOT NULL UNIQUE,
    letter      TEXT    NOT NULL UNIQUE CHECK (length(letter) = 1),
    created_at  TEXT    NOT NULL,
    updated_at  TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS boxes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    code        TEXT    NOT NULL UNIQUE,
    category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
    number      INTEGER NOT NULL CHECK (number BETWEEN 1 AND 99),
    description TEXT,
    created_at  TEXT    NOT NULL,
    updated_at  TEXT    NOT NULL,
    UNIQUE (category_id, number)
);

CREATE INDEX IF NOT EXISTS idx_boxes_category_id ON boxes(category_id);

CREATE TABLE IF NOT EXISTS box_contents (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    box_id       INTEGER NOT NULL REFERENCES boxes(id) ON DELETE CASCADE,
    position     INTEGER NOT NULL CHECK (position >= 1),
    name         TEXT    NOT NULL,
    name_search  TEXT    NOT NULL,
    quantity     INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
    note         TEXT,
    note_search  TEXT,
    UNIQUE (box_id, position)
);

CREATE INDEX IF NOT EXISTS idx_box_contents_box_id ON box_contents(box_id);

CREATE TABLE IF NOT EXISTS photos (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    box_id            INTEGER NOT NULL REFERENCES boxes(id) ON DELETE CASCADE,
    stored_name       TEXT    NOT NULL UNIQUE,
    original_filename TEXT,
    content_type      TEXT    NOT NULL,
    size_bytes        INTEGER NOT NULL CHECK (size_bytes > 0),
    width             INTEGER NOT NULL CHECK (width > 0),
    height            INTEGER NOT NULL CHECK (height > 0),
    is_primary        INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
    created_at        TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_photos_box_id ON photos(box_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_photos_one_primary
    ON photos(box_id) WHERE is_primary = 1;
