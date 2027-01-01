-- [Claude] 1 Jan 2027. Journal articles (แมน "ผ่าน" the Journal mockup, 1 Jan 2027). Drafts come from the writer by the
-- intake or the owner's file import; an article shows on the website only after the owner presses "แสดงบนเว็บ".
-- status: draft (waiting) | returned (owner asked the writer to fix) | published | hidden (taken off) | rejected (not used)
CREATE TABLE IF NOT EXISTS journal_articles (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('draft','returned','published','hidden','rejected')),
  article TEXT NOT NULL,
  cover TEXT,
  feedback TEXT,
  receipt TEXT,
  received_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT,
  published_at TEXT
);
CREATE INDEX IF NOT EXISTS journal_articles_status ON journal_articles(status, published_at);
