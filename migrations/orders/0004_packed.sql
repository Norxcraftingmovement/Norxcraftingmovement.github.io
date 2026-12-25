-- Packed (25 Dec 2026, แมน: "เพิ่มสถานะแพ็กแล้ว"): when the order's box was packed. NULL = waiting to be packed.
-- Existing orders are not touched (all NULL). ADD COLUMN is not idempotent: apply once (Cloudflare D1 Console on norx-orders).
ALTER TABLE orders ADD COLUMN packed_at TEXT;
