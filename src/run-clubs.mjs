// [Claude] 30 Dec 2026. Run Clubs directory: the clubs that run regularly in Chiang Rai (แมน approved the mockups
// 16:22 and 16:24). The owner types every field in /admin; nothing is read from club pages. A logo shows on the
// website only after the owner ticks that the club allowed NORX to use it.
import { EventInputError } from "./event-catalog.mjs";

export const DISTRICTS = Object.freeze(["เมืองเชียงราย", "เวียงชัย", "เชียงของ", "เทิง", "พาน", "ป่าแดด", "แม่จัน", "เชียงแสน",
  "แม่สาย", "แม่สรวย", "เวียงป่าเป้า", "พญาเม็งราย", "เวียงแก่น", "ขุนตาล", "แม่ฟ้าหลวง", "แม่ลาว", "เวียงเชียงรุ้ง", "ดอยหลวง"]);
export const DAYS = Object.freeze(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
const SLUG = /^[a-z0-9][a-z0-9-]{1,59}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const bad = (m) => { throw new EventInputError(m); };
const clean = (v, max, label, required = false) => {
  if (v === undefined || v === null) v = "";
  if (typeof v !== "string") bad(label + "ไม่ถูกต้อง");
  const t = v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (required && !t) bad("ใส่" + label + "ก่อน");
  if (t.length > max) bad(label + "ยาวเกิน " + max + " ตัวอักษร");
  return t;
};
const realDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s;
function pageUrl(v, hosts, label) {
  const t = clean(v, 300, label);
  if (!t) return "";
  let u; try { u = new URL(t); } catch { bad(label + "ไม่ถูกต้อง"); }
  const h = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || u.username || u.password || u.port || !hosts.some((x) => h === x || h.endsWith("." + x))) bad(label + "ต้องเป็นลิงก์ " + hosts[0]);
  return u.origin + u.pathname + u.search;
}

/** Checks what the owner typed. Throws EventInputError with a Thai message. */
export function cleanClub(raw, slugFallback) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) bad("ข้อมูลคลับไม่ถูกต้อง");
  const name = clean(raw.name, 80, "ชื่อคลับ", true);
  const slug = clean(raw.slug ?? slugFallback ?? "", 60, "ชื่อในลิงก์").toLowerCase();
  if (!SLUG.test(slug)) bad("ชื่อในลิงก์ใช้ a-z 0-9 และ - เช่น good2runn");
  const district = clean(raw.district, 40, "อำเภอ");
  if (district && !DISTRICTS.includes(district)) bad("เลือกอำเภอในเชียงราย");
  const kinds = Array.isArray(raw.kinds) ? [...new Set(raw.kinds)] : [];
  if (kinds.some((k) => !["road", "trail"].includes(k))) bad("แบบการวิ่งไม่ถูกต้อง");
  const s = raw.schedule ?? [];
  if (!Array.isArray(s) || s.length > 7) bad("วันวิ่งประจำใส่ได้ไม่เกิน 7 วัน");
  const schedule = s.map((x) => {
    if (!x || typeof x !== "object" || !DAYS.includes(x.day)) bad("เลือกวันของวันวิ่งประจำ");
    const time = clean(x.time, 5, "เวลา");
    if (time && !TIME.test(time)) bad("เวลาใช้รูปแบบ 05:30");
    return { day: x.day, time, place: clean(x.place, 120, "จุดเจอ") };
  });
  const checkedOn = clean(raw.checkedOn, 10, "วันที่เช็ก");
  if (checkedOn && !realDate(checkedOn)) bad("วันที่เช็กใช้รูปแบบ 2026-12-28");
  return {
    slug, name, district, kinds: kinds.sort(), beginners: raw.beginners === true, schedule,
    facebook: pageUrl(raw.facebook, ["facebook.com", "fb.com"], "ลิงก์ Facebook"),
    instagram: pageUrl(raw.instagram, ["instagram.com"], "ลิงก์ Instagram"),
    checkedOn, logoOk: raw.logoOk === true, visible: raw.visible === true,
  };
}

const row2club = (r) => ({ ...JSON.parse(r.data), slug: r.slug, name: r.name, visible: r.visible === 1, hasLogo: !!r.logo_key, updatedAt: r.updated_at });

export async function adminList(db) {
  const { results } = await db.prepare("SELECT * FROM run_clubs ORDER BY sort_name").all();
  return results.map(row2club);
}
export async function adminGet(db, slug) {
  const r = await db.prepare("SELECT * FROM run_clubs WHERE slug = ?").bind(slug).first();
  if (!r) bad("ไม่พบคลับนี้");
  return row2club(r);
}
/** Creates or updates one club. `previous` is the slug being edited (null for a new club). */
export async function adminSave(db, actor, raw, previous, now = new Date().toISOString()) {
  const c = cleanClub(raw, previous);
  const { slug, name, visible, ...data } = c;
  const sort = name.toLocaleLowerCase("th");
  if (previous && previous !== slug) bad("เปลี่ยนชื่อในลิงก์ของคลับที่มีอยู่ไม่ได้");
  if (!previous) {
    const taken = await db.prepare("SELECT 1 FROM run_clubs WHERE slug = ?").bind(slug).first();
    if (taken) bad("มีคลับที่ใช้ชื่อในลิงก์นี้แล้ว");
    await db.prepare("INSERT INTO run_clubs (slug, name, data, visible, sort_name, created_at, updated_at, updated_by) VALUES (?,?,?,?,?,?,?,?)")
      .bind(slug, name, JSON.stringify(data), visible ? 1 : 0, sort, now, now, actor || null).run();
  } else {
    const r = await db.prepare("UPDATE run_clubs SET name=?, data=?, visible=?, sort_name=?, updated_at=?, updated_by=? WHERE slug=?")
      .bind(name, JSON.stringify(data), visible ? 1 : 0, sort, now, actor || null, slug).run();
    if (!r.meta?.changes) bad("ไม่พบคลับนี้");
  }
  return adminGet(db, slug);
}
/** Sets or clears the logo file. Returns the old key so the caller can delete the file. */
export async function adminSetLogo(db, slug, key, now = new Date().toISOString()) {
  const r = await db.prepare("SELECT logo_key, data FROM run_clubs WHERE slug = ?").bind(slug).first();
  if (!r) bad("ไม่พบคลับนี้");
  if (key && JSON.parse(r.data).logoOk !== true) bad("ติ๊กว่าคลับอนุญาตให้ใช้โลโก้แล้ว และบันทึกก่อน จึงใส่โลโก้ได้");
  await db.prepare("UPDATE run_clubs SET logo_key = ?, updated_at = ? WHERE slug = ?").bind(key, now, slug).run();
  return r.logo_key;
}
export async function logoKey(db, slug) {
  const r = await db.prepare("SELECT logo_key FROM run_clubs WHERE slug = ?").bind(slug).first();
  return r?.logo_key || null;
}
