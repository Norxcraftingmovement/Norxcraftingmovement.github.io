// Admin side of the NORX place library (แมน: "ทำหน้าคลังตอนนี้เลย", 18 Dec 2026): /admin/places/.
// The places live in the website code (src/places-library.mjs on feature/cloudflare-migration) and the page
// reads them from the site's public /api/events/places. Here only the hide switch is kept (table place_hidden,
// migration 0010 in norx-events). Hidden places drop off every meetup page at once.
import { UserError } from "./orders-core.mjs";

const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff" };
const json = (d, s = 200) => Response.json(d, { status: s, headers });
const db = (env) => { if (!env.EVENTS_DB) throw new UserError("ยังไม่ได้เชื่อมฐานข้อมูลกิจกรรม"); return env.EVENTS_DB; };
const noTable = (e) => /no such table: place_hidden/i.test(String(e?.message));
const NOT_READY = "ยังไม่ได้ตั้งตารางซ่อนร้าน (รอติดตั้ง 0010 ใน Cloudflare)";

export async function hidden(r, env) {
  try {
    const rows = (await db(env).prepare("SELECT place_id AS id, hidden_at AS at FROM place_hidden ORDER BY place_id").all()).results || [];
    return json({ ok: true, ready: true, hidden: rows });
  } catch (e) { if (noTable(e)) return json({ ok: true, ready: false, hidden: [] }); throw e; }
}

export async function hide(r, env, actor, m, now = Date.now()) {
  let b; try { b = await r.json(); } catch { throw new UserError("ข้อมูลไม่ถูกต้อง"); }
  const id = String(b?.id ?? "");
  if (!/^[a-z0-9-]{1,60}$/.test(id)) throw new UserError("รหัสร้านไม่ถูกต้อง");
  if (typeof b.hidden !== "boolean") throw new UserError("ข้อมูลไม่ถูกต้อง");
  try {
    if (b.hidden) await db(env).prepare("INSERT OR REPLACE INTO place_hidden (place_id, hidden_at, hidden_by) VALUES (?1, ?2, ?3)").bind(id, new Date(now).toISOString(), String(actor || "admin")).run();
    else await db(env).prepare("DELETE FROM place_hidden WHERE place_id = ?1").bind(id).run();
  } catch (e) { if (noTable(e)) throw new UserError(NOT_READY); throw e; }
  return json({ ok: true, id, hidden: b.hidden });
}
