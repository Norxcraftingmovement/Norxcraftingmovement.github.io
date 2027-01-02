// [Claude] 30 Dec 2026. Run Clubs directory: the clubs that run regularly in Chiang Rai (แมน approved the mockups
// 16:22 and 16:24). The owner types every field in /admin; nothing is read from club pages. A logo shows on the
// website only after the owner ticks that the club allowed NORX to use it.
import { EventInputError } from "./event-catalog.mjs";

export const DISTRICTS = Object.freeze(["เมืองเชียงราย", "เวียงชัย", "เชียงของ", "เทิง", "พาน", "ป่าแดด", "แม่จัน", "เชียงแสน",
  "แม่สาย", "แม่สรวย", "เวียงป่าเป้า", "พญาเม็งราย", "เวียงแก่น", "ขุนตาล", "แม่ฟ้าหลวง", "แม่ลาว", "เวียงเชียงรุ้ง", "ดอยหลวง"]);
export const DAYS = Object.freeze(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
const SLUG = /^[a-z0-9][a-z0-9-]{1,59}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
// [Claude] 2 Jan 2027: the meet point's pin, as map-point.mjs writes it ("19.910500, 99.840600"). The handler turns a pasted
// Google Maps link into these numbers before cleanClub sees it; the website builds the map link from them.
export const POINT = /^-?\d{1,2}\.\d{6}, -?\d{1,3}\.\d{6}$/;
const bad = (m) => { throw new EventInputError(m); };
const clean = (v, max, label, required = false) => {
  if (v === undefined || v === null) v = "";
  if (typeof v !== "string") bad(label + "ไม่ถูกต้อง");
  const t = v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (required && !t) bad("ใส่" + label + "ก่อน");
  if (t.length > max) bad(label + "ยาวเกิน " + max + " ตัวอักษร");
  return t;
};
// Codex r3 P2: 2026-13-01 made toISOString() throw (500). Compare the parts instead, so a bad date is a 400.
const realDate = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
};
// Codex r3 P1: a club's page link must be the page itself, not a redirect (/l.php?u=), a sign-in page or a post.
const FB_HOSTS = new Set(["facebook.com", "www.facebook.com", "m.facebook.com", "web.facebook.com", "fb.com", "www.fb.com"]);
const IG_HOSTS = new Set(["instagram.com", "www.instagram.com"]);
const FB_NOT_PAGES = new Set(["l.php", "login", "login.php", "logout.php", "share", "share.php", "sharer", "sharer.php", "dialog", "plugins",
  "watch", "events", "photo", "photo.php", "photos", "story.php", "permalink.php", "home.php", "help", "policies", "privacy", "settings",
  "marketplace", "gaming", "reel", "reels", "hashtag", "search", "recover", "checkpoint", "ads", "business", "messages", "notifications",
  "friends", "bookmarks", "pages", "profile.php", "groups", "people", "video.php", "videos", "media", "stories", "tr", "r.php", "legal", "terms"]);
const IG_NOT_PAGES = new Set(["accounts", "explore", "p", "reel", "reels", "stories", "direct", "about", "developer", "legal", "tv", "web",
  "challenge", "emails", "oauth", "session", "privacy", "terms", "api", "graphql", "ar"]);
const FB_NAME = /^[A-Za-z0-9.\-]{2,80}$/, IG_NAME = /^[A-Za-z0-9._]{1,30}$/, DIGITS = /^\d{3,25}$/;
export function pageUrl(v, kind, label) {
  const t = clean(v, 300, label);
  if (!t) return "";
  let u; try { u = new URL(t); } catch { bad(label + "ไม่ถูกต้อง"); }
  const h = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || u.username || u.password || u.port) bad(label + "ไม่ถูกต้อง");
  const parts = u.pathname.split("/").filter(Boolean);
  if (kind === "facebook") {
    const no = () => bad(label + "ต้องเป็นลิงก์หน้าเพจหรือกลุ่ม เช่น https://www.facebook.com/good2runn");
    if (!FB_HOSTS.has(h)) no();
    const base = "https://www.facebook.com/";
    if (parts.length === 1 && parts[0] === "profile.php") {
      const id = u.searchParams.get("id") || "";
      if (!DIGITS.test(id) || [...u.searchParams.keys()].some((k) => k !== "id")) no();
      return base + "profile.php?id=" + id;
    }
    if (u.search && [...u.searchParams.keys()].length) no();
    if (parts.length === 1 && FB_NAME.test(parts[0]) && !FB_NOT_PAGES.has(parts[0].toLowerCase())) return base + parts[0];
    if (parts.length === 2 && parts[0] === "groups" && FB_NAME.test(parts[1])) return base + "groups/" + parts[1];
    if (parts.length === 3 && (parts[0] === "people" || parts[0] === "pages") && FB_NAME.test(parts[1].replace(/%[0-9A-Fa-f]{2}/g, "x")) && DIGITS.test(parts[2])) return base + parts.join("/");
    no();
  }
  const no = () => bad(label + "ต้องเป็นลิงก์หน้าโปรไฟล์ เช่น https://www.instagram.com/good2runn/");
  if (!IG_HOSTS.has(h) || (u.search && [...u.searchParams.keys()].length) || parts.length !== 1 || !IG_NAME.test(parts[0]) || IG_NOT_PAGES.has(parts[0].toLowerCase())) no();
  return "https://www.instagram.com/" + parts[0] + "/";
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
  // [Claude] 2 Jan 2027: cross country (xc) added on แมน's ask; the website shows it as ครอสคันทรี่.
  if (kinds.some((k) => !["road", "trail", "xc"].includes(k))) bad("แบบการวิ่งไม่ถูกต้อง");
  const s = raw.schedule ?? [];
  if (!Array.isArray(s) || s.length > 7) bad("วันวิ่งประจำใส่ได้ไม่เกิน 7 วัน");
  // [Claude] 2 Jan 2027 (แมน: some clubs run every day): one row holds several days with one time and meet point.
  // A row saved before this (one "day") still reads as that one day.
  const schedule = s.map((x) => {
    if (!x || typeof x !== "object") bad("เลือกวันของวันวิ่งประจำ");
    const list = Array.isArray(x.days) ? x.days : x.day !== undefined ? [x.day] : [];
    if (!list.length || list.some((d) => !DAYS.includes(d))) bad("เลือกวันของวันวิ่งประจำอย่างน้อย 1 วันในทุกแถว");
    const time = clean(x.time, 5, "เวลา");
    if (time && !TIME.test(time)) bad("เวลาใช้รูปแบบ 05:30");
    const point = typeof x.point === "string" ? x.point.trim() : "";
    if (x.point !== undefined && x.point !== null && typeof x.point !== "string") bad("พิกัดจุดเจอไม่ถูกต้อง");
    if (point && !POINT.test(point)) bad("หาพิกัดจากที่ใส่ไม่เจอ ใส่ตัวเลข เช่น 19.910500, 99.840600 หรือวางลิงก์ Google Maps ของจุดเจอ");
    return { days: DAYS.filter((d) => list.includes(d)), time, place: clean(x.place, 120, "จุดเจอ"), point };
  });
  const checkedOn = clean(raw.checkedOn, 10, "วันที่เช็ก");
  if (checkedOn && !realDate(checkedOn)) bad("วันที่เช็กใช้รูปแบบ 2026-12-28");
  return {
    slug, name, district, kinds: kinds.sort(), beginners: raw.beginners === true, schedule,
    facebook: pageUrl(raw.facebook, "facebook", "ลิงก์ Facebook"),
    instagram: pageUrl(raw.instagram, "instagram", "ลิงก์ Instagram"),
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
  // Codex r4: one Facebook or Instagram page belongs to one club, so a run's page link can never point at two clubs.
  const mine = [data.facebook, data.instagram].filter(Boolean).map((u) => u.toLowerCase());
  if (mine.length) {
    const { results } = await db.prepare("SELECT slug, name, data FROM run_clubs WHERE slug <> ?").bind(slug).all();
    for (const r of results) {
      let d = {}; try { d = JSON.parse(r.data); } catch { d = {}; }
      const theirs = [d.facebook, d.instagram].filter(Boolean).map((u) => String(u).toLowerCase());
      if (mine.some((u) => theirs.includes(u))) bad("ลิงก์เพจนี้เป็นของคลับ " + r.name + " แล้ว");
    }
  }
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
