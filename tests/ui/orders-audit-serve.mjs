// [Claude] 1 Jan 2027. Orders page harness for Codex audit #03 #10 #11: the synthetic dev admin plus 520 made-up older orders and
// one old cancelled order. In-memory only; never touches Cloudflare.
const R = process.argv[2], PORT = +process.argv[3] || 8795;
const { start } = await import(R + "/scripts/dev-orders-admin.mjs");
const { sqlite } = await start(PORT);
const src = sqlite.prepare("SELECT * FROM orders WHERE is_test=0 ORDER BY id LIMIT 1").get(), cols = Object.keys(src).filter((c) => c !== "id");
const NULLS = new Set(["request_key", "tracking_token_hash", "legacy_ref", "fingerprint", "import_hash"]);
const ins = sqlite.prepare(`INSERT INTO orders(${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`);
const items = sqlite.prepare("SELECT * FROM order_items WHERE order_id=?").all(src.id), icols = Object.keys(items[0]).filter((c) => c !== "id" && c !== "order_id");
const iins = sqlite.prepare(`INSERT INTO order_items(order_id,${icols.join(",")}) VALUES (?,${icols.map(() => "?").join(",")})`);
const add = (no, name, at, o = {}) => { const id = ins.run(...cols.map((c) => (c === "order_no" ? no : c === "customer_name" ? name : c === "created_at" ? at : c in o ? o[c] : NULLS.has(c) ? null : src[c]))).lastInsertRowid; for (const it of items) iins.run(id, ...icols.map((c) => it[c])); };
for (let i = 1; i <= 520; i++) add("NORX-OLD" + String(i).padStart(4, "0"), "ลูกค้าสมมติ " + i, new Date(Date.parse("2026-11-01T00:00:00Z") - i * 6e4).toISOString());
add("NORX-OLDCANCEL", "ลูกค้ายกเลิก สมมติ", "2026-01-01T00:00:00.000Z", { payment_status: "cancelled", fulfillment_status: "cancelled" });
console.log("orders harness", PORT, sqlite.prepare("SELECT COUNT(*) n FROM orders").get().n);
