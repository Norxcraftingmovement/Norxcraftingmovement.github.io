-- NORX place library, places แมน adds himself in /admin/places/add/ (25 Dec 2026: "โอเคเลยนะ" on the mockup).
-- He pastes a Google Maps link and picks the kind; the pin (and the name, when the link carries it) is read from
-- the link, free, with no Maps API. These join src/places-library.mjs on every meetup page within 15 km.
-- Until this table exists, the add button says the table is not ready and nothing else changes.
CREATE TABLE IF NOT EXISTS places_added (
  id        TEXT PRIMARY KEY CHECK (id GLOB 'a-*' AND length(id) BETWEEN 3 AND 40),
  kind      TEXT NOT NULL CHECK (kind IN ('stay','food','cafe')),
  name      TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  point     TEXT NOT NULL CHECK (length(point) BETWEEN 3 AND 40),
  map_url   TEXT NOT NULL CHECK (length(map_url) BETWEEN 10 AND 500),
  note      TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 160),
  norx      INTEGER NOT NULL DEFAULT 0 CHECK (norx IN (0,1)),
  added_at  TEXT NOT NULL,
  added_by  TEXT NOT NULL
);
