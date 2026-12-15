-- Check-in extras (additive only; nothing existing is changed or removed).
-- 1) "Received the give-away" tick per person, separate from arrival (e.g. a partner coupon handed out at check-in).
ALTER TABLE move_kids_checkins ADD COLUMN gift_at TEXT;
-- 2) Who made the arrival tick: 'desk' (staff at the table) or 'self' (the person scanned the QR at the table).
ALTER TABLE move_kids_checkins ADD COLUMN checked_in_via TEXT;
-- 3) People registered at the venue on the day. Kept apart from online sign-ups so web sign-up numbers stay true.
CREATE TABLE IF NOT EXISTS move_kids_walkins (
  reference TEXT PRIMARY KEY CHECK (reference GLOB 'WK-[0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F]'),
  full_name TEXT NOT NULL CHECK (length(full_name) BETWEEN 1 AND 120),
  nickname TEXT NOT NULL DEFAULT '' CHECK (length(nickname) <= 60),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  checked_in_at TEXT,
  gift_at TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
