-- NORX place library: places แมน hides from meetup pages in /admin/places/ (18 Dec 2026).
-- The places themselves live in src/places-library.mjs; this table only keeps the hide switch.
-- Until this table exists, every place counts as shown and the hide button says the table is not ready.
CREATE TABLE IF NOT EXISTS place_hidden (
  place_id   TEXT PRIMARY KEY CHECK (length(place_id) BETWEEN 1 AND 60),
  hidden_at  TEXT NOT NULL,
  hidden_by  TEXT NOT NULL
);
