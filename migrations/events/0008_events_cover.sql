-- NORX event system, round 1 (additive only). A second picture for the homepage card ("รูปหน้าแรก"),
-- separate from the poster on the event page. Empty = the homepage uses the poster.
ALTER TABLE events ADD COLUMN cover_key TEXT;
