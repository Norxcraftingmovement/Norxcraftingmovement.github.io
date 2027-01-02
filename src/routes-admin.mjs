// [Claude] 2 Jan 2027: owner side of the website's Routes pages (/routes/). แมน chose to edit route facts here
// ("ทำหน้าแก้ในหลังบ้าน"), to pick host clubs per area ("รับคลับที่จะเป็น host ให้แต่ละพื้นที่") and to pick eat/stay
// places per area from the NORX place library ("ทำรอบนี้เลย"). Distance, climb, map and GPX come from the GPX files in the
// website code and are not edited here. Tables route_info and route_areas: migration 0016 in norx-events.
import { UserError } from "./orders-core.mjs";
import { ROUTE_NAMES, ROUTE_AREAS, isRouteSlug } from "./route-slugs.mjs";

const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff" };
const json = (d, s = 200) => Response.json(d, { status: s, headers });
const db = (env) => { if (!env.EVENTS_DB) throw new UserError("ยังไม่ได้เชื่อมฐานข้อมูลกิจกรรม"); return env.EVENTS_DB; };
const noTable = (e) => /no such table: route_(info|areas)/i.test(String(e?.message));
const NOT_READY = "ฐานข้อมูลยังไม่ได้ตั้งตารางเส้นทาง (รอติดตั้ง 0016)";
export const LEVELS = Object.freeze({ easy: "ง่าย", mid: "กลาง", hard: "ยาก" });
export const STOP_KINDS = Object.freeze({ water: "จุดเติมน้ำ", care: "ช่วงที่ต้องระวัง", view: "จุดชมวิว", note: "อื่น ๆ" });
const SLUG = /^[a-z0-9][a-z0-9-]{1,59}$/;
const PLACE = /^[a-z0-9][a-z0-9-]{0,80}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const parse = (s) => { try { const v = JSON.parse(s); return v && typeof v === "object" ? v : null; } catch { return null; } };
const bad = (m) => { throw new UserError(m); };
function text(v, max, label) {
  if (v === undefined || v === null || v === "") return "";
  if (typeof v !== "string") bad(label + " ไม่ถูกต้อง");
  const t = v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim();
  if (t.length > max) bad(label + " ยาวเกิน " + max + " ตัวอักษร");
  return t;
}
const realDay = (s) => { if (!DAY.test(s)) return false; const d = new Date(s + "T00:00:00Z"); return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === s; };

/** What the owner may set for one route; anything else in the request is dropped. */
export function cleanRoute(slug, raw, now = Date.now()) {
  if (!isRouteSlug(slug)) bad("ไม่พบเส้นทางนี้");
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) bad("ข้อมูลไม่ถูกต้อง");
  const r = ROUTE_NAMES[slug], d = {};
  if (!(raw.level in LEVELS)) bad("เลือกความยาก: ง่าย กลาง หรือ ยาก");
  d.level = raw.level;
  d.guide = raw.guide === true;
  d.guideNote = text(raw.guideNote, 300, "ข้อความเรื่องคนนำทาง");
  d.startNote = text(raw.startNote, 300, "จุดสตาร์ท");
  d.parking = text(raw.parking, 300, "ที่จอดรถ");
  d.note = text(raw.note, 600, "หมายเหตุ");
  d.checkedOn = typeof raw.checkedOn === "string" ? raw.checkedOn.trim() : "";
  if (d.checkedOn && !realDay(d.checkedOn)) bad("วันที่เช็กเส้นทางไม่ถูกต้อง");
  if (d.checkedOn && d.checkedOn > new Date(now + 7 * 3600e3).toISOString().slice(0, 10)) bad("วันที่เช็กเส้นทางยังไม่ถึง");
  const stops = Array.isArray(raw.stops) ? raw.stops : [];
  if (stops.length > 20) bad("ใส่จุดระหว่างทางได้ไม่เกิน 20 จุด");
  d.stops = stops.map((s, i) => {
    const n = "จุดที่ " + (i + 1) + ": ";
    const km = Number(s?.km);
    if (s?.km === "" || s?.km === null || !Number.isFinite(km) || km < 0) bad(n + "ใส่กิโลเมตรเป็นตัวเลข");
    if (km > r.km + 0.5) bad(n + "เกินระยะของเส้นทาง (" + r.km + " กม.)");
    if (!(s?.kind in STOP_KINDS)) bad(n + "เลือกประเภทจุด");
    const t = text(s?.text, 160, n + "ข้อความ");
    if (!t) bad(n + "ใส่ข้อความ");
    return { km: Math.round(km * 10) / 10, kind: s.kind, text: t };
  }).sort((a, b) => a.km - b.km);
  return { data: d, visible: raw.visible !== false };
}
/** Host clubs and eat/stay places for one area. Clubs must exist in run_clubs; places are checked against the library
 *  ids the page sent, which the website checks again when it draws the page. */
export function cleanArea(area, raw, clubSlugs) {
  if (!Object.prototype.hasOwnProperty.call(ROUTE_AREAS, area)) bad("ไม่พบพื้นที่นี้");
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) bad("ข้อมูลไม่ถูกต้อง");
  const clubs = [...new Set(Array.isArray(raw.clubs) ? raw.clubs : [])];
  if (clubs.length > 8) bad("เลือกคลับ host ได้ไม่เกิน 8 คลับ");
  for (const c of clubs) if (typeof c !== "string" || !SLUG.test(c) || !clubSlugs.has(c)) bad("คลับที่เลือกไม่อยู่ในรายชื่อคลับ");
  const places = [...new Set(Array.isArray(raw.places) ? raw.places : [])];
  if (places.length > 24) bad("เลือกที่กินที่พักได้ไม่เกิน 24 ที่");
  for (const p of places) if (typeof p !== "string" || !PLACE.test(p)) bad("รหัสร้านไม่ถูกต้อง");
  return { clubs, places };
}

/** GET /api/admin/event-manager/routes */
export async function list(r, env) {
  let rows = [], arows = [], clubs = [], ready = true;
  try {
    rows = (await db(env).prepare("SELECT slug,data,visible,updated_at,updated_by FROM route_info").all()).results || [];
    arows = (await db(env).prepare("SELECT area,data,updated_at FROM route_areas").all()).results || [];
  } catch (e) { if (!noTable(e)) throw e; ready = false; }
  try { clubs = (await db(env).prepare("SELECT slug,name,visible FROM run_clubs ORDER BY sort_name").all()).results || []; }
  catch (e) { if (!/no such table: run_clubs/i.test(String(e?.message))) throw e; }
  const info = new Map(rows.map((x) => [x.slug, x])), areaRows = new Map(arows.map((x) => [x.area, parse(x.data) || {}]));
  const routes = Object.entries(ROUTE_NAMES).map(([slug, b]) => {
    const x = info.get(slug), d = (x && parse(x.data)) || {};
    return { slug, name: b.name, km: b.km, up: b.up, type: b.type, area: b.area, start: b.start,
      data: { level: d.level in LEVELS ? d.level : b.level, guide: typeof d.guide === "boolean" ? d.guide : b.guide, guideNote: d.guideNote || "", startNote: d.startNote || "",
        parking: d.parking || "", note: d.note || "", stops: Array.isArray(d.stops) ? d.stops : [], checkedOn: d.checkedOn || "" },
      visible: x ? x.visible !== 0 : true, saved: !!x, updatedAt: x?.updated_at || "" };
  });
  const areas = Object.entries(ROUTE_AREAS).map(([id, name]) => {
    const d = areaRows.get(id) || {}, first = routes.find((x) => x.area === id);
    return { id, name, start: first ? first.start : null, routes: routes.filter((x) => x.area === id).map((x) => x.slug),
      clubs: Array.isArray(d.clubs) ? d.clubs : [], places: Array.isArray(d.places) ? d.places : [] };
  });
  return json({ ok: true, ready, routes, areas, clubs: clubs.map((c) => ({ slug: c.slug, name: c.name, visible: c.visible === 1 })), levels: LEVELS, stopKinds: STOP_KINDS });
}
const body = async (r) => { const t = await r.text(); if (t.length > 20000) bad("ข้อมูลยาวเกินไป"); const v = parse(t); if (!v) bad("ข้อมูลไม่ถูกต้อง"); return v; };
/** PUT /api/admin/event-manager/routes/<slug> */
export async function saveRoute(r, env, actor, m, now = Date.now()) {
  const { data, visible } = cleanRoute(m[1], await body(r), now);
  try {
    await db(env).prepare("INSERT INTO route_info (slug,data,visible,updated_at,updated_by) VALUES (?1,?2,?3,?4,?5) ON CONFLICT(slug) DO UPDATE SET data=excluded.data, visible=excluded.visible, updated_at=excluded.updated_at, updated_by=excluded.updated_by")
      .bind(m[1], JSON.stringify(data), visible ? 1 : 0, new Date(now).toISOString(), String(actor || "admin")).run();
  } catch (e) { if (noTable(e)) bad(NOT_READY); throw e; }
  return json({ ok: true, route: { slug: m[1], data, visible } });
}
/** PUT /api/admin/event-manager/route-areas/<area> */
export async function saveArea(r, env, actor, m, now = Date.now()) {
  const raw = await body(r);
  let slugs;
  try { slugs = new Set(((await db(env).prepare("SELECT slug FROM run_clubs").all()).results || []).map((x) => x.slug)); }
  catch (e) { if (!/no such table: run_clubs/i.test(String(e?.message))) throw e; slugs = new Set(); }
  const d = cleanArea(m[1], raw, slugs);
  try {
    await db(env).prepare("INSERT INTO route_areas (area,data,updated_at,updated_by) VALUES (?1,?2,?3,?4) ON CONFLICT(area) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at, updated_by=excluded.updated_by")
      .bind(m[1], JSON.stringify(d), new Date(now).toISOString(), String(actor || "admin")).run();
  } catch (e) { if (noTable(e)) bad(NOT_READY); throw e; }
  return json({ ok: true, area: { id: m[1], ...d } });
}
