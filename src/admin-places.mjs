// Admin side of the NORX place library (แมน: "ทำหน้าคลังตอนนี้เลย", 18 Dec 2026): /admin/places/.
// The places live in the website code (src/places-library.mjs on feature/cloudflare-migration) and the page
// reads them from the site's public /api/events/places. Here only the hide switch is kept (table place_hidden,
// migration 0010 in norx-events). Hidden places drop off every meetup page at once.
import { UserError } from "./orders-core.mjs";
import { resolveMapLink } from "./map-point.mjs";
import { adminList } from "./event-catalog.mjs";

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

// ---- Places แมน adds himself (25 Dec 2026, "โอเคเลยนะ" on the mockup): paste a Google Maps link, pick the kind, save.
// Table places_added (migration 0011). The pin, and the name when the link carries it, come from the link itself:
// free, no Maps API (rule 0 บาท). The website shows them like library places, within 15 km of a meet point.

const KINDS = { stay: "ที่พัก", food: "ร้านอาหาร", cafe: "กาแฟ" };
const NOT_READY_ADD = "ยังไม่ได้ตั้งตารางร้านที่เพิ่มเอง (รอติดตั้ง 0011 ใน Cloudflare)";
const noAddTable = (e) => /no such table: places_added/i.test(String(e?.message));
const body = async (r) => { try { return await r.json(); } catch { throw new UserError("ข้อมูลไม่ถูกต้อง"); } };
const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const latLng = (p) => { const m = /^(-?[\d.]+), (-?[\d.]+)$/.exec(p || ""); return m ? [Number(m[1]), Number(m[2])] : null; };
export function kmBetween(a, b) {
  const r = (d) => (d * Math.PI) / 180, dLat = r(b[0] - a[0]), dLng = r(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
function mapLink(v) {
  const t = String(v ?? "").trim();
  let u; try { u = new URL(t); } catch { throw new UserError("วางลิงก์ Google Maps ของร้าน (ขึ้นต้นด้วย https://)"); }
  if (u.protocol !== "https:" || u.username || u.password || t.length > 500) throw new UserError("ลิงก์นี้ใช้ไม่ได้ ลองกดแชร์ในแอป Google Maps แล้วคัดลอกลิงก์ใหม่");
  return u.toString();
}
// The NORX run whose meet point is nearest to this pin, so แมน sees the place lands where he means.
async function nearestRun(env, at) {
  try {
    let best = null;
    for (const ev of await adminList(db(env))) {
      const c = ev.content || {}, m = latLng(c.meetPoint);
      if (!m || c.type === "other") continue;
      const km = kmBetween(at, m);
      if (!best || km < best.km) best = { title: c.title || "", km: Math.round(km * 10) / 10 };
    }
    return best;
  } catch { return null; }
}
async function read(link, fetchImpl) {
  const { point, name } = await resolveMapLink(link, fetchImpl);
  if (!point) throw new UserError("อ่านตำแหน่งร้านจากลิงก์นี้ไม่ได้ ลองเปิดร้านในแอป Google Maps กดแชร์ แล้วคัดลอกลิงก์มาวางใหม่");
  return { point, name };
}
/** POST /api/admin/places/read {link}: what the link holds, before saving. */
export async function readLink(r, env, actor, m, fetchImpl = fetch) {
  const b = await body(r), link = mapLink(b?.link), { point, name } = await read(link, fetchImpl);
  return json({ ok: true, point, name, nearest: await nearestRun(env, latLng(point)) });
}
/** POST /api/admin/places/add {link, kind, name, note, norx}: a new place in the library. */
export async function add(r, env, actor, m, fetchImpl = fetch, now = Date.now()) {
  const b = await body(r), link = mapLink(b?.link);
  const kind = String(b?.kind ?? "");
  if (!(kind in KINDS)) throw new UserError("เลือกประเภทร้าน: ร้านอาหาร กาแฟ หรือที่พัก");
  const { point, name: fromLink } = await read(link, fetchImpl);
  const name = clean(b?.name, 80) || fromLink;
  if (!name) throw new UserError("ใส่ชื่อร้าน");
  const note = clean(b?.note, 160), norx = b?.norx === true ? 1 : 0;
  const id = "a-" + now.toString(36) + "-" + Math.random().toString(36).slice(2, 6);
  try {
    if (await db(env).prepare("SELECT id FROM places_added WHERE point = ?1 AND name = ?2").bind(point, name).first()) throw new UserError("ร้านนี้อยู่ในคลังแล้ว");
    await db(env).prepare("INSERT INTO places_added (id,kind,name,point,map_url,note,norx,added_at,added_by) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)")
      .bind(id, kind, name, point, link, note, norx, new Date(now).toISOString(), String(actor || "admin")).run();
  } catch (e) { if (noAddTable(e)) throw new UserError(NOT_READY_ADD); throw e; }
  return json({ ok: true, place: { id, kind, name, point, note, norx: norx === 1 } });
}
/** GET /api/admin/places/added: places he added, so the admin list shows them even before the site's list does. */
export async function added(r, env) {
  try {
    const rows = (await db(env).prepare("SELECT id,kind,name,point,map_url,note,norx,added_at FROM places_added ORDER BY added_at").all()).results || [];
    return json({ ok: true, ready: true, places: rows.map((x) => ({ id: x.id, kind: x.kind, name: x.name, point: x.point, sources: [x.map_url], note: x.note, norx: x.norx === 1,
      norxNote: x.norx === 1 ? x.note : "", status: "open", district: "", checked: String(x.added_at).slice(0, 10), added: true })) });
  } catch (e) { if (noAddTable(e)) return json({ ok: true, ready: false, places: [] }); throw e; }
}
/** POST /api/admin/places/remove {id}: take back a place he added (only those; the checked library is edited in code). */
export async function remove(r, env) {
  const b = await body(r), id = String(b?.id ?? "");
  if (!/^a-[a-z0-9-]{1,37}$/.test(id)) throw new UserError("ลบได้เฉพาะร้านที่เพิ่มเองจากหลังบ้าน");
  try {
    await db(env).prepare("DELETE FROM places_added WHERE id = ?1").bind(id).run();
    try { await db(env).prepare("DELETE FROM place_hidden WHERE place_id = ?1").bind(id).run(); } catch (e) { if (!noTable(e)) throw e; }
  } catch (e) { if (noAddTable(e)) throw new UserError(NOT_READY_ADD); throw e; }
  return json({ ok: true, id });
}
