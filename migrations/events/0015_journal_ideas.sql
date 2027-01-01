-- [Claude] 1 Jan 2027. Article ideas the owner types in /admin (แมน "ผ่าน" the ideas mockup, 1 Jan 2027 09:53; his words:
-- "อยากให้จบที่หลังบ้านได้ไหม เช่นผมพิมพ์ ... ในหลังบ้านแล้วส่งเข้า claude เลย"). The writer reads waiting ideas and writes them
-- before any topic of its own. An idea's state comes from the article that names it (article.ideaId); nothing here
-- reaches the website.
CREATE TABLE IF NOT EXISTS journal_ideas (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  note TEXT,
  link TEXT,
  kind TEXT,
  author TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT
);
CREATE INDEX IF NOT EXISTS journal_ideas_created ON journal_ideas(created_at);
