-- [Claude] 2 Jan 2027: Routes pages (/routes/). แมน chose to edit route facts in /admin ("ทำหน้าแก้ในหลังบ้าน", 10:31),
-- with host clubs and places per area (10:32, "ทำรอบนี้เลย" 10:34). Distances, heights and maps come from the GPX
-- files in the site code, never from here. A route or area with no row shows the values แมน approved on 2 Jan 2027.
CREATE TABLE IF NOT EXISTS route_info (
  slug TEXT PRIMARY KEY,
  data TEXT NOT NULL CHECK (json_valid(data)),
  visible INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0, 1)),
  updated_at TEXT NOT NULL,
  updated_by TEXT
);
CREATE TABLE IF NOT EXISTS route_areas (
  area TEXT PRIMARY KEY,
  data TEXT NOT NULL CHECK (json_valid(data)),
  updated_at TEXT NOT NULL,
  updated_by TEXT
);
