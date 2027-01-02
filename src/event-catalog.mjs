// NORX event system, round 1: one shared module for the central `events` + `event_registrations` tables
// (D1 norx-events, migration 0006). The SAME file lives in both code lines: the Orders Admin worker
// (creates/edits events) and the website worker (lists events, shows the page, takes sign-ups).
// MOVE KIDS 2026 keeps its own tables and route; this module never reads or writes them.
import { isRouteSlug } from "./route-slugs.mjs";
export class EventInputError extends Error {}
/** The run changed since the page that asks was loaded (Luna review 2 Jan 2027, round 2): reload and look again. */
export class EventStaleError extends EventInputError {}
export const STALE_RUN = "นัดนี้เพิ่งเปลี่ยน (คนส่งแก้ข้อมูลหรือมีคนเปลี่ยนสถานะ) โหลดข้อมูลล่าสุดแล้ว ตรวจอีกครั้งก่อนกด";
const bad = (m) => { throw new EventInputError(m); };

export const KINDS = { trail: "เทรล", road: "ถนน" };
// Two kinds of meetup (แมน, 18 Dec 2026): a full event with a sign-up form, or a practice run with a short sign-up.
// Events made before this have no type and count as "event".
// A third kind (แมน picked layout A, 21 Dec 2026, Jira KAN-20 / LM-1): a run another Chiang Rai group organises.
// NORX only lists it with a link back to the organiser's own post: no NORX page, no sign-up, no fee guess.
// A fourth kind (แมน, 30 Dec 2026, "Race Calendar"): a race another organiser runs, listed on its own page with every
// distance it offers and a link to its own registration page. Like a Community Run: no NORX page, no sign-up, no guess.
export const TYPES = { event: "Event", practice: "Group Run", other: "Community Run", race: "Race" };
export const typeOf = (c) => (c?.type === "practice" ? "practice" : c?.type === "other" ? "other" : c?.type === "race" ? "race" : "event");
/** Not a NORX meetup: another group's run or a race. Neither takes sign-ups here nor has a NORX page. */
export const isOther = (c) => c?.type === "other" || c?.type === "race";
export const isRace = (c) => c?.type === "race";
export const EVENT_STATUSES = ["scheduled", "postponed", "cancelled"];
export const STATUSES = ["draft", "published", "archived"];
// Paths that already exist as static pages on the website. An event may not take one of these slugs.
export const RESERVED_SLUGS = new Set(["move-kids-2026", "new", "list", "e", "admin", "community", "events", "races", "clubs"]); // races: the Race Calendar page (30 Dec 2026)
const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const STAMP = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)$/;

const text = (v, max, label, required = false) => {
  if (v === undefined || v === null) v = "";
  if (typeof v !== "string") bad("ข้อมูล " + label + " ไม่ถูกต้อง");
  v = v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "").trim();
  if (required && !v) bad("กรุณากรอก " + label);
  if (v.length > max) bad(label + " ยาวเกิน " + max + " ตัวอักษร");
  return v;
};
const line = (v, max, label, required) => text(v, max, label, required).replace(/\s+/g, " ");
const num = (v, min, max, label, int = false, places = 1) => {
  if (v === undefined || v === null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
  if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) bad(label + " ต้องเป็นตัวเลข " + min + "–" + max);
  const f = 10 ** places;
  return int ? n : Math.round(n * f) / f;
};
const realDate = (s) => { const m = DATE.exec(s); if (!m) return false; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]; };

export const NEARBY_KINDS = { stay: "ที่พัก", food: "ร้านอาหาร", cafe: "กาแฟ" };
// "19.8978, 99.6193" (as Google Maps copies it) -> same text, 6 decimals; empty stays empty.
const point = (v, label) => {
  const t = line(v, 600, label);
  if (!t) return "";
  const m = /^\(?\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*\)?$/.exec(t);
  const lat = m && Number(m[1]), lng = m && Number(m[2]);
  if (!m || lat < -90 || lat > 90 || lng < -180 || lng > 180) bad(label + " อ่านจากลิงก์นี้ไม่ได้ ใส่ตัวเลขแบบ 19.897816, 99.619293 (ใน Google Maps กดค้างที่จุดนัดแล้วคัดลอก)");
  return lat.toFixed(6) + ", " + lng.toFixed(6);
};
/** Normalised, safe event content (what the admin form edits). Throws EventInputError with a Thai message. */
export function cleanContent(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) bad("ข้อมูลกิจกรรมไม่ถูกต้อง");
  const c = {};
  c.type = raw.type === undefined || raw.type === null || raw.type === "" ? "event" : raw.type;
  if (!(c.type in TYPES)) bad("เลือกแบบของนัด: Event, Group Run หรือ Community Run");
  if (c.type === "other") return cleanOther(raw, c);
  if (c.type === "race") return cleanRace(raw, c);
  c.title = line(raw.title, 120, "ชื่อกิจกรรม", true);
  c.subtitle = line(raw.subtitle, 160, "คำโปรย");
  if (!(raw.kind in KINDS)) bad("เลือกประเภทวิ่ง: เทรล หรือ ถนน");
  c.kind = raw.kind;
  c.date = line(raw.date, 10, "วันที่", true);
  if (!realDate(c.date)) bad("วันที่ไม่ถูกต้อง");
  for (const [k, label] of [["meetTime", "เวลานัด"], ["startTime", "เวลาออกวิ่ง"]]) {
    c[k] = line(raw[k], 5, label);
    if (c[k] && !TIME.test(c[k])) bad(label + " ใช้รูปแบบ 06:00");
  }
  c.distanceKm = num(raw.distanceKm, 0.1, 300, "ระยะทาง (กม.)");
  c.elevationM = num(raw.elevationM, 0, 20000, "ขึ้นเขาสะสม (ม.)", true);
  c.route = line(raw.route, 200, "เส้นทาง");
  // Routes (2 Jan 2027): a NORX run can name one of the Routes pages; the page then links to it and lists the run.
  c.routeSlug = raw.routeSlug ? String(raw.routeSlug) : "";
  if (c.routeSlug && !isRouteSlug(c.routeSlug)) bad("เลือกเส้นทางจากรายการ");
  c.fee = num(raw.fee, 0, 100000, "ค่าสมัคร (บาท)", true) ?? 0;
  c.feeNote = line(raw.feeNote, 160, "หมายเหตุค่าสมัคร");
  c.fit = line(raw.fit, 200, "เหมาะกับใคร");
  c.place = line(raw.place, 160, "จุดนัด");
  c.area = line(raw.area, 80, "อำเภอ / จังหวัด");
  c.mapUrl = line(raw.mapUrl, 500, "ลิงก์แผนที่");
  if (c.mapUrl) { let u; try { u = new URL(c.mapUrl); } catch { bad("ลิงก์แผนที่ไม่ถูกต้อง"); } if (u.protocol !== "https:" || u.username || u.password) bad("ลิงก์แผนที่ต้องขึ้นต้นด้วย https://"); c.mapUrl = u.href; }
  c.chatUrl = line(raw.chatUrl, 500, "ลิงก์ห้องพูดคุย");
  if (c.chatUrl) { let u; try { u = new URL(c.chatUrl); } catch { bad("ลิงก์ห้องพูดคุยไม่ถูกต้อง"); } if (u.protocol !== "https:" || u.username || u.password) bad("ลิงก์ห้องพูดคุยต้องขึ้นต้นด้วย https://"); c.chatUrl = u.href; }
  c.description = text(raw.description, 3000, "เล่าเรื่องกิจกรรม");
  c.bring = text(raw.bring, 600, "สิ่งที่ต้องเตรียม");
  const picked = raw.bringItems ?? [];
  if (!Array.isArray(picked)) bad("รายการสิ่งที่ต้องเตรียมไม่ถูกต้อง");
  c.bringItems = BRING_ITEMS.map(([k]) => k).filter((k) => picked.includes(k));
  if (picked.some((k) => !BRING_KEYS.has(k))) bad("รายการสิ่งที่ต้องเตรียมไม่ถูกต้อง");
  c.partner = line(raw.partner, 80, "ผู้ร่วมจัด / สปอนเซอร์");
  // What staff hand out at check-in (for example a sponsor coupon). Admin only: the check-in desk shows a tick for it.
  c.gift = line(raw.gift, 40, "ของแจกตอนเช็กอิน");
  c.hashtag = line(raw.hashtag, 60, "แฮชแท็ก").replace(/^#*/, "");
  if (c.hashtag && !/^[\p{L}\p{N}\p{M}_]+$/u.test(c.hashtag)) bad("แฮชแท็กใช้ตัวอักษรหรือตัวเลขติดกัน ไม่มีช่องว่าง");
  c.cutoff = line(raw.cutoff, 16, "ปิดรับสมัคร");
  if (c.cutoff && (!STAMP.test(c.cutoff) || !realDate(c.cutoff.slice(0, 10)))) bad("เวลาปิดรับสมัครไม่ถูกต้อง");
  const sched = raw.schedule ?? [];
  if (!Array.isArray(sched) || sched.length > 20) bad("กำหนดการมีได้ไม่เกิน 20 แถว");
  c.schedule = sched.map((s) => ({ time: line(s?.time, 5, "เวลาในกำหนดการ"), text: line(s?.text, 160, "รายการในกำหนดการ") }))
    .filter((s) => s.time || s.text);
  for (const s of c.schedule) if (s.time && !TIME.test(s.time)) bad("เวลาในกำหนดการใช้รูปแบบ 06:00");
  // Food and places to stay near the meet point (แมน picked list B, 18 Dec 2026): his own note, the meet-point
  // pin, and a short list that AI checks from public pages. Distance is worked out on the page (straight line).
  c.meetPoint = point(raw.meetPoint, "พิกัดจุดนัด");
  c.nearbyNote = text(raw.nearbyNote, 600, "ข้อความเรื่องที่กินที่พัก");
  const near = raw.nearby ?? [];
  if (!Array.isArray(near) || near.length > 12) bad("ที่กินที่พักใส่ได้ไม่เกิน 12 แห่ง");
  c.nearby = near.map((n) => {
    const r = { kind: n?.kind || "food", name: line(n?.name, 80, "ชื่อที่กินที่พัก"), point: point(n?.point, "พิกัดที่กินที่พัก"),
      note: line(n?.note, 160, "หมายเหตุที่กินที่พัก"), source: line(n?.source, 500, "ลิงก์แหล่งข้อมูล"), checked: line(n?.checked, 10, "วันที่ตรวจ") };
    if (!(r.kind in NEARBY_KINDS)) bad("ประเภทที่กินที่พักไม่ถูกต้อง");
    if (r.source) { let u; try { u = new URL(r.source); } catch { bad("ลิงก์แหล่งข้อมูลไม่ถูกต้อง"); } if (u.protocol !== "https:" || u.username || u.password) bad("ลิงก์แหล่งข้อมูลต้องขึ้นต้นด้วย https://"); r.source = u.href; }
    if (r.checked && !realDate(r.checked)) bad("วันที่ตรวจใช้รูปแบบ 2026-12-18");
    return r;
  }).filter((r) => r.name || r.point || r.note || r.source);
  for (const r of c.nearby) if (!r.name) bad("กรอกชื่อที่กินที่พักให้ครบทุกแถว");
  // A practice run has no fee and no partner (the admin form hides those boxes).
  if (c.type === "practice") { c.fee = 0; c.feeNote = ""; c.partner = ""; c.gift = ""; }
  return c;
}

const httpsUrl = (v, max, label, required = false) => {
  const t = line(v, max, label, required);
  if (!t) return "";
  let u; try { u = new URL(t); } catch { bad(label + " ไม่ถูกต้อง"); }
  if (u.protocol !== "https:" || u.username || u.password) bad(label + " ต้องขึ้นต้นด้วย https://");
  return u.href;
};
/** A race on the Race Calendar. Every fact comes from its registration page (registrationUrl, required); unknown stays
 *  empty (null for numbers and dates), never 0 or "free". Every distance it offers is kept, exactly as published. */
function cleanRace(raw, c) {
  c.title = line(raw.title, 120, "ชื่องาน", true);
  c.organizer = line(raw.organizer, 120, "เจ้าของงาน");
  c.raceType = raw.raceType === undefined || raw.raceType === null ? "" : raw.raceType;
  if (c.raceType && !(c.raceType in KINDS)) bad("ประเภทงานได้: ถนน หรือ เทรล");
  c.date = line(raw.date, 10, "วันที่", true);
  if (!realDate(c.date)) bad("วันที่ไม่ถูกต้อง");
  c.endDate = line(raw.endDate, 10, "วันจบ");
  if (c.endDate && (!realDate(c.endDate) || c.endDate < c.date)) bad("วันจบต้องไม่ก่อนวันเริ่ม");
  c.startTime = line(raw.startTime, 5, "เวลาปล่อยตัว");
  if (c.startTime && !TIME.test(c.startTime)) bad("เวลาปล่อยตัวใช้รูปแบบ 06:00");
  const d = raw.distances ?? [];
  if (!Array.isArray(d) || d.length > 12) bad("ระยะใส่ได้ไม่เกิน 12 ระยะ");
  // Review P2 (30 Dec 2026): every distance as published (42.195 stays 42.195), not rounded to one decimal.
  c.distances = [...new Set(d.map((v) => num(v, 0.1, 300, "ระยะ (กม.)", false, 3)).filter((v) => v !== null))].sort((a, b) => b - a);
  c.distanceBasis = raw.distanceBasis === undefined || raw.distanceBasis === null || raw.distanceBasis === "" ? "exact" : raw.distanceBasis;
  if (!["exact", "category", "approximate"].includes(c.distanceBasis)) bad("แบบของระยะไม่ถูกต้อง");
  c.place = line(raw.place, 160, "สถานที่");
  c.area = line(raw.area, 80, "อำเภอ");
  c.province = line(raw.province, 80, "จังหวัด");
  c.registrationUrl = httpsUrl(raw.registrationUrl, 500, "ลิงก์หน้าสมัคร", true);
  c.registrationStatus = raw.registrationStatus === undefined || raw.registrationStatus === null || raw.registrationStatus === "" ? "unknown" : raw.registrationStatus;
  if (!["open", "closed", "unknown"].includes(c.registrationStatus)) bad("สถานะรับสมัครไม่ถูกต้อง");
  c.registrationDeadline = line(raw.registrationDeadline, 10, "วันปิดรับสมัคร");
  if (c.registrationDeadline && !realDate(c.registrationDeadline)) bad("วันปิดรับสมัครใช้รูปแบบ 2027-01-15");
  c.priceNote = line(raw.priceNote, 150, "ค่าสมัคร");
  c.eventStatus = raw.eventStatus === undefined || raw.eventStatus === null || raw.eventStatus === "" ? "scheduled" : raw.eventStatus;
  if (!EVENT_STATUSES.includes(c.eventStatus)) bad("สถานะงานไม่ถูกต้อง");
  c.previousDate = line(raw.previousDate, 10, "วันเดิม");
  if (c.previousDate && !realDate(c.previousDate)) bad("วันเดิมไม่ถูกต้อง");
  if (c.eventStatus !== "postponed") c.previousDate = "";
  c.note = line(raw.note, 200, "หมายเหตุ");
  // Poster (แมน 30 Dec 2026: "ใส่ตรงอัพโหลด" after the race owner agrees). The credit shows under the picture as
  // "ภาพ: ..."; posterOk is the owner's own tick that the race owner allowed NORX to use it. No picture without it.
  c.posterCredit = line(raw.posterCredit, 120, "เครดิตรูป");
  c.posterOk = raw.posterOk === true;
  return c;
}
/** Another group's run. Every fact comes from the organiser's post (sourceUrl, required). A box the post does not
 *  answer stays empty, and the page says "ไม่ระบุในประกาศ" instead of a guess (Lock 7 Dec: "ไม่เดา"). */
function cleanOther(raw, c) {
  c.title = line(raw.title, 120, "ชื่อนัด", true);
  c.organizer = line(raw.organizer, 80, "ชื่อคลับ", true);
  // Where the facts come from (แมน approved the mockup 26 Dec 2026, "โอเคเลย"): "post" = the club's post, linked as before;
  // "chat" = a run shared in a group chat, with no post to link. The card then says the details came through NORX.
  c.source = raw.source === "chat" ? "chat" : "post";
  c.sourceUrl = httpsUrl(raw.sourceUrl, 500, "ลิงก์โพสต์ของคลับ", c.source === "post");
  c.organizerUrl = httpsUrl(raw.organizerUrl, 500, "ลิงก์เพจของคลับ");
  c.kind = raw.kind === undefined || raw.kind === null ? "" : raw.kind;
  if (c.kind && !(c.kind in KINDS)) bad("ทางเลือกได้: ถนน เทรล หรือ ไม่ระบุ");
  c.date = line(raw.date, 10, "วันที่", true);
  if (!realDate(c.date)) bad("วันที่ไม่ถูกต้อง");
  for (const [k, label] of [["startTime", "เวลาเริ่ม"], ["endTime", "เวลาจบ"]]) {
    c[k] = line(raw[k], 5, label);
    if (c[k] && !TIME.test(c[k])) bad(label + " ใช้รูปแบบ 06:00");
  }
  c.distanceKm = num(raw.distanceKm, 0.1, 300, "ระยะทาง (กม.)");
  c.place = line(raw.place, 160, "จุดนัด");
  c.area = line(raw.area, 80, "อำเภอ / จังหวัด");
  c.joinHow = line(raw.joinHow, 200, "วิธีเข้าร่วม");
  c.fee = num(raw.fee, 0, 100000, "ค่าสมัคร (บาท)", true);
  c.note = line(raw.note, 200, "หมายเหตุ");
  return c;
}
/** Today in Thai time as YYYY-MM-DD: the day the admin last checked another group's run against its post. */
export const thaiDay = (now) => new Date(now + 7 * 3600e3).toISOString().slice(0, 10);
const stampChecked = (content, now) => (isOther(content) ? { ...content, checked: thaiDay(now) } : content);

// Things to bring, ticked per event in the admin form (แมน, 18 Dec 2026). Keys are stored; labels show on the page.
export const BRING_ITEMS = [["water", "เป้น้ำหรือขวดน้ำ"], ["electrolyte", "เกลือแร่"], ["food", "อาหารหรือเจล"], ["medicine", "ยาประจำตัว"],
  ["firstaid", "ชุดปฐมพยาบาล"], ["headlamp", "ไฟฉายคาดหัว"], ["jacket", "เสื้อกันลมหรือกันฝน"], ["powerbank", "โทรศัพท์และแบตสำรอง"]];
const BRING_KEYS = new Set(BRING_ITEMS.map(([k]) => k));

export function cleanSlug(v) {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  if (!SLUG.test(s) || s.includes("--")) bad("ชื่อลิงก์ใช้ a-z 0-9 และขีด - ยาว 3–60 ตัว เช่น trail-jan-2027");
  if (RESERVED_SLUGS.has(s)) bad("ชื่อลิงก์นี้มีหน้าอยู่แล้ว กรุณาใช้ชื่ออื่น");
  return s;
}
export const cleanCapacity = (v) => num(v, 1, 5000, "จำนวนรับ (คน)", true);

/** Event day starts at (startTime || meetTime || 06:00) Thai time. */
export const startsAt = (c) => c.date + "T" + (c.startTime || c.meetTime || "06:00") + ":00+07:00";
/** Registration closes at the cutoff if set, else when the run starts. */
export const closesAt = (c) => (c.cutoff ? c.cutoff + ":00+07:00" : startsAt(c));
/** The event shows as "next run" until the end of its day, Thai time. */
export const showUntil = (c) => (c.endDate && c.endDate > c.date ? c.endDate : c.date) + "T23:59:59+07:00";

const parse = (row) => (row ? { ...row, content: JSON.parse(row.content) } : null);
const isoNow = (now) => new Date(now).toISOString();

// ---------- admin ----------
export async function adminList(db) {
  const { results } = await db.prepare(`SELECT e.id,e.slug,e.status,e.registration_open,e.capacity,e.poster_key,e.cover_key,e.content,e.starts_at,e.updated_at,
      (SELECT COUNT(*) FROM event_registrations r WHERE r.event_id=e.id) AS registrations
    FROM events e ORDER BY e.starts_at DESC, e.id DESC LIMIT 200`).all();
  return results.map((r) => adminView(parse(r)));
}
export async function adminGet(db, id) {
  const row = parse(await db.prepare(`SELECT e.*,(SELECT COUNT(*) FROM event_registrations r WHERE r.event_id=e.id) AS registrations FROM events e WHERE e.id=?1`).bind(id).first());
  if (!row) bad("ไม่พบกิจกรรมนี้");
  return adminView(row);
}
const adminView = (r) => ({ id: r.id, slug: r.slug, status: r.status, registrationOpen: r.registration_open === 1, capacity: r.capacity, hasPoster: !!r.poster_key, hasCover: !!r.cover_key,
  content: r.content, startsAt: r.starts_at, updatedAt: r.updated_at, registrations: r.registrations ?? 0 });

export async function adminCreate(db, actor, body, now = Date.now()) {
  const slug = cleanSlug(body?.slug), content = stampChecked(cleanContent(body?.content), now), capacity = isOther(body?.content) ? null : cleanCapacity(body?.capacity);
  if (await db.prepare("SELECT id FROM events WHERE slug=?1").bind(slug).first()) bad("ชื่อลิงก์นี้ถูกใช้แล้ว กรุณาใช้ชื่ออื่น");
  const t = isoNow(now);
  const r = await db.prepare(`INSERT INTO events(slug,status,registration_open,starts_at,content,capacity,created_at,updated_at,updated_by)
    VALUES (?1,'draft',0,?2,?3,?4,?5,?5,?6) RETURNING id`).bind(slug, startsAt(content), JSON.stringify(content), capacity, t, actor || null).first();
  return adminGet(db, r.id);
}
export async function adminUpdate(db, actor, id, body, now = Date.now()) {
  const cur = await adminGet(db, id);
  const content = stampChecked(cleanContent(body?.content), now), capacity = isOther(content) ? null : cleanCapacity(body?.capacity);
  // Photos, story and links after the meetup are saved from their own section (adminSetAfter); the main form keeps them.
  if (cur.content?.after) content.after = cur.content.after;
  // A run sent in from the public form keeps who sent it and how to reach them (admin only; never public).
  if (cur.content?.submission) content.submission = cur.content.submission;
  // A run that came in from Scout keeps its candidate ID and evidence links (admin only; never public), so a retry adds nothing.
  if (cur.content?.scout) content.scout = cur.content.scout;
  let slug = cur.slug;
  if (body?.slug !== undefined && body.slug !== cur.slug) {
    if (cur.status !== "draft" || cur.registrations) bad("เปลี่ยนชื่อลิงก์ได้เฉพาะตอนเป็นฉบับร่างและยังไม่มีคนสมัคร");
    slug = cleanSlug(body.slug);
    if (await db.prepare("SELECT id FROM events WHERE slug=?1 AND id<>?2").bind(slug, id).first()) bad("ชื่อลิงก์นี้ถูกใช้แล้ว กรุณาใช้ชื่ออื่น");
  }
  if (capacity !== null && capacity < cur.registrations) bad("จำนวนรับน้อยกว่าคนที่สมัครแล้ว (" + cur.registrations + " คน)");
  await db.prepare(`UPDATE events SET slug=?2,content=?3,starts_at=?4,capacity=?5,updated_at=?6,updated_by=?7 WHERE id=?1`)
    .bind(id, slug, JSON.stringify(content), startsAt(content), capacity, isoNow(now), actor || null).run();
  return adminGet(db, id);
}
/** status: draft | published | archived; registrationOpen: boolean. Registration can only be open on a published event. */
export async function adminSetStatus(db, actor, id, body, now = Date.now()) {
  const cur = await adminGet(db, id);
  const status = body?.status ?? cur.status;
  if (!STATUSES.includes(status)) bad("สถานะไม่ถูกต้อง");
  let open = typeof body?.registrationOpen === "boolean" ? body.registrationOpen : cur.registrationOpen;
  if (status !== "published" || isOther(cur.content)) open = false; // another group's run never takes sign-ups here
  if (open && Date.parse(closesAt(cur.content)) <= now) bad("เลยเวลาปิดรับสมัครแล้ว แก้วันหรือเวลาปิดรับสมัครก่อนเปิด");
  // Batch 4 (แมน 23 Dec 2026): a NORX meetup goes on the website, or opens sign-ups, only with a meet point and a time,
  // so nobody signs up for a page that doesn't say where or when. Already-live meetups are not taken down by this.
  const goingLive = status === "published" && (cur.status !== "published" || (open && !cur.registrationOpen));
  if (goingLive && !isOther(cur.content)) { const miss = missingForLive(cur.content); if (miss.length) bad("ใส่" + miss.join(" และ ") + "ก่อนขึ้นเว็บ"); }
  // A run its sender called off (private link, 2 Jan 2027) stays off: only "archived" is allowed (Luna review, item 2).
  // body.rev (the updated_at the admin page loaded): the change applies only to that exact version, so a tab opened
  // before the sender changed the date can't publish the new date unseen (Luna review round 2). Both checks sit in the
  // UPDATE itself. The admin route requires rev for runs sent in from the form.
  const rev = body?.rev === undefined || body?.rev === null ? null : String(body.rev);
  const r = await db.prepare(`UPDATE events SET status=?2,registration_open=?3,updated_at=?4,updated_by=?5 WHERE id=?1
    AND (?2='archived' OR json_extract(content,'$.submission.cancelledAt') IS NULL) AND (?6 IS NULL OR updated_at=?6)`)
    .bind(id, status, open ? 1 : 0, isoNow(now), actor || null, rev).run();
  if ((r?.meta?.changes ?? 1) === 0) {
    const after = await adminGet(db, id);
    if (after.content?.submission?.cancelledAt && status !== "archived") bad(SENDER_CANCELLED);
    throw new EventStaleError(STALE_RUN);
  }
  return adminGet(db, id);
}
export const SENDER_CANCELLED = "คนส่งแจ้งยกเลิกนัดนี้แล้ว เปิดกลับขึ้นเว็บไม่ได้ ถ้าจะกลับมาวิ่งนัดนี้ ให้คนส่งส่งนัดใหม่";
/** What a NORX meetup must have before it goes on the website or opens sign-ups (batch 4). Club runs need only their post. */
export const missingForLive = (c) => [!String(c?.place || "").trim() && "จุดนัด", !(c?.startTime || c?.meetTime) && "เวลานัดหรือเวลาออกวิ่ง"].filter(Boolean);
/** Pictures: "poster" (event page, shown whole) and "cover" (homepage card, optional; empty = use the poster). */
const IMAGE_COL = { poster: "poster_key", cover: "cover_key" };
const imageCol = (kind) => { const c = IMAGE_COL[kind]; if (!c) bad("ชนิดรูปไม่ถูกต้อง"); return c; };
export async function adminSetImage(db, actor, id, kind, key, now = Date.now(), expectedRev = null) {
  const col = imageCol(kind);
  const cur = await db.prepare(`SELECT ${col} AS k,updated_at FROM events WHERE id=?1`).bind(id).first();
  if (!cur) bad("ไม่พบกิจกรรมนี้");
  if (expectedRev !== null && cur.updated_at !== expectedRev) throw new EventStaleError(STALE_RUN);
  const r = await db.prepare(`UPDATE events SET ${col}=?2,updated_at=?3,updated_by=?4 WHERE id=?1 AND (?5 IS NULL OR updated_at=?5)`).bind(id, key, isoNow(now), actor || null, expectedRev).run();
  if (expectedRev !== null && (r?.meta?.changes ?? 0) !== 1) throw new EventStaleError(STALE_RUN);
  return cur.k; // the old key, for the caller to delete after the new one is saved
}
export async function imageKey(db, id, kind) { return (await db.prepare(`SELECT ${imageCol(kind)} AS k FROM events WHERE id=?1`).bind(id).first())?.k ?? null; }
export const adminSetPoster = (db, actor, id, key, now) => adminSetImage(db, actor, id, "poster", key, now);
export const posterKey = (db, id) => imageKey(db, id, "poster");

// ---------- after the meetup: photos, story and links on the Community page (round 3, แมน "สร้างตามแบบนี้" 22 Dec 2026) ----------
// Kept inside events.content as `after` (no new table). Photo files sit in the poster bucket; the list keeps their keys.
// The card shows on /community/ only while `shown` is on, the meetup is published, and it has a story and at least one photo.
export const AFTER_MAX_PHOTOS = 10;
const PHOTO_ID = /^[a-f0-9]{32}$/;
/** Photos often come the same day, so the card may go up once the meetup has started (Thai time). */
export const afterOpen = (c, now = Date.now()) => Date.parse(startsAt(c)) <= now;
export const afterOf = (c) => ({ story: "", tags: [], fbUrl: "", credit: "", photos: [], shown: false, ...(c?.after || {}) });
const size = (v) => (Number.isInteger(v) && v > 0 && v <= 10000 ? v : null);
/** The text part of the section: story, card tags, Facebook album link, photographer credit. */
export function cleanAfterText(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) bad("ข้อมูลหลังจบนัดไม่ถูกต้อง");
  const a = {};
  a.story = text(raw.story, 1200, "เรื่องเล่าหลังจบนัด");
  let tags = raw.tags ?? [];
  if (typeof tags === "string") tags = tags.split(/[,\uFF0C]/);
  if (!Array.isArray(tags)) bad("ป้ายบนการ์ดไม่ถูกต้อง");
  a.tags = tags.map((t) => line(t, 40, "ป้ายบนการ์ด")).filter(Boolean);
  if (a.tags.length > 6) bad("ป้ายบนการ์ดใส่ได้ไม่เกิน 6 ป้าย");
  a.fbUrl = httpsUrl(raw.fbUrl, 500, "ลิงก์อัลบั้ม Facebook");
  a.credit = line(raw.credit, 120, "เครดิตช่างภาพ");
  return a;
}
async function readContent(db, id) {
  const row = await db.prepare("SELECT content FROM events WHERE id=?1").bind(id).first();
  if (!row) bad("ไม่พบกิจกรรมนี้");
  const c = JSON.parse(row.content);
  if (isOther(c)) bad("นัดของคลับไม่มีการ์ดหลังจบนัดบนหน้า Community");
  return c;
}
const saveAfter = (db, actor, id, c, after, now) => db.prepare("UPDATE events SET content=?2,updated_at=?3,updated_by=?4 WHERE id=?1")
  .bind(id, JSON.stringify({ ...c, after: { ...after, updatedAt: isoNow(now) } }), isoNow(now), actor || null).run();
/** Save the section. body: { story, tags, fbUrl, credit, photos: [{ id, alt }] in order, shown }.
 *  A photo left out of the list is removed; its file key comes back in `removed` for the caller to delete. */
export async function adminSetAfter(db, actor, id, body, now = Date.now()) {
  const c = await readContent(db, id), cur = afterOf(c), t = cleanAfterText(body);
  const want = body?.photos ?? cur.photos.map((p) => ({ id: p.id, alt: p.alt }));
  if (!Array.isArray(want) || want.length > AFTER_MAX_PHOTOS) bad("รายการรูปไม่ถูกต้อง");
  const byId = new Map(cur.photos.map((p) => [p.id, p])), seen = new Set();
  const photos = want.map((w) => {
    const p = byId.get(w?.id);
    if (!p || seen.has(p.id)) bad("รายการรูปไม่ตรงกับที่บันทึกไว้ โหลดหน้าใหม่แล้วลองอีกครั้ง");
    seen.add(p.id);
    return { ...p, alt: line(w.alt, 160, "คำบรรยายรูป") };
  });
  const removed = cur.photos.filter((p) => !seen.has(p.id)).map((p) => p.key);
  const shown = typeof body?.shown === "boolean" ? body.shown : !!cur.shown;
  if (shown) {
    if (!afterOpen(c, now)) bad("ขึ้นหน้า Community ได้ตั้งแต่วันนัด");
    if (!photos.length) bad("ใส่รูปอย่างน้อย 1 รูป ก่อนขึ้นหน้า Community");
    if (!t.story) bad("เขียนเรื่องเล่าก่อน ขึ้นหน้า Community");
  }
  await saveAfter(db, actor, id, c, { ...t, photos, shown }, now);
  return { event: await adminGet(db, id), removed };
}
/** One uploaded photo, added at the end of the list. photo: { id (32 hex), key, w, h }. */
export async function adminAddAfterPhoto(db, actor, id, photo, now = Date.now()) {
  const c = await readContent(db, id), cur = afterOf(c);
  if (cur.photos.length >= AFTER_MAX_PHOTOS) bad("ใส่รูปได้ไม่เกิน " + AFTER_MAX_PHOTOS + " รูป ลบรูปเก่าก่อน");
  if (!PHOTO_ID.test(photo?.id || "") || typeof photo.key !== "string" || !photo.key) bad("รูปไม่ถูกต้อง");
  await saveAfter(db, actor, id, c, { ...cur, photos: [...cur.photos, { id: photo.id, key: photo.key, alt: "", w: size(photo.w), h: size(photo.h) }] }, now);
  return adminGet(db, id);
}
/** File key of one photo, for the admin's own preview. */
export async function afterPhotoKey(db, id, pid) {
  const row = await db.prepare("SELECT content FROM events WHERE id=?1").bind(id).first();
  return (row && afterOf(JSON.parse(row.content)).photos.find((p) => p.id === pid)?.key) || null;
}
/** MOVE KIDS 2026 was built before this system: its page, its 55 sign-ups and its check-in live in their own tables.
 *  แมน (22 Dec 2026, "เพิ่ม"): add it here as a finished meetup, only so it gets photos, a story and a Community card.
 *  Its slug stays move-kids-2026, so every link goes to the old page (a static page, served before this system's pages).
 *  No sign-ups are copied (แมน chose that on 17 Dec). Pressing the button twice adds nothing. */
export const MOVE_KIDS_SLUG = "move-kids-2026";
export const MOVE_KIDS_CONTENT = { type: "event", title: "MOVE KIDS", subtitle: "NORX × SUPERSPORTS", kind: "trail", date: "2026-12-13",
  meetTime: "06:00", startTime: "06:30", distanceKm: 14, elevationM: 450, route: "วงรอบประมาณ 14 กม.", fee: 0,
  place: "จุดจอดรถใกล้ปางช้างกะเหรี่ยงรวมมิตร", area: "เชียงราย", mapUrl: "https://maps.app.goo.gl/3nNr9nwVGJoPyDb89", partner: "SUPERSPORTS" };
export async function adminAddMoveKids(db, actor, now = Date.now()) {
  const content = cleanContent(MOVE_KIDS_CONTENT), t = isoNow(now);
  await db.prepare(`INSERT INTO events(slug,status,registration_open,starts_at,content,capacity,created_at,updated_at,updated_by)
    VALUES (?1,'published',0,?2,?3,NULL,?4,?4,?5) ON CONFLICT(slug) DO NOTHING`).bind(MOVE_KIDS_SLUG, startsAt(content), JSON.stringify(content), t, actor || null).run();
  const row = await db.prepare("SELECT id FROM events WHERE slug=?1").bind(MOVE_KIDS_SLUG).first();
  return adminGet(db, row.id);
}
/** Sign-up list for the admin (round 1: count + basic columns; no export yet). */
export async function adminRegistrations(db, id) {
  const { results } = await db.prepare("SELECT reference,payload,created_at FROM event_registrations WHERE event_id=?1 ORDER BY created_at").bind(id).all();
  return results.map((r) => { const p = JSON.parse(r.payload); return { reference: r.reference, createdAt: r.created_at, fullName: p.fullName, nickname: p.nickname, phone: p.phone, age: p.age, experience: p.experience, mediaConsent: !!p.mediaConsent }; });
}

// ---------- public ----------
const publicView = (r, now) => {
  const c = r.content, full = r.capacity !== null && r.registrations >= r.capacity;
  const other = isOther(c);
  const open = !other && r.status === "published" && r.registration_open === 1 && !full && Date.parse(closesAt(c)) > now;
  return { slug: r.slug, url: isRace(c) ? c.registrationUrl : other ? c.sourceUrl : "/events/" + r.slug + "/", poster: r.poster_key ? "/media/events/e/" + r.slug + "/poster" : null,
    cover: r.cover_key ? "/media/events/e/" + r.slug + "/cover" : null, content: withoutAfter(c),
    startsAt: r.starts_at, showUntil: showUntil(c), registration: { open, full, closesAt: closesAt(c), spotsLeft: r.capacity === null ? null : Math.max(0, r.capacity - r.registrations) } };
};
const withoutAfter = (c) => { if (!c || !("after" in c || "scout" in c)) return c; const { after, scout, ...rest } = c; return rest; };
const PUBLIC_SQL = `SELECT e.*,(SELECT COUNT(*) FROM event_registrations r WHERE r.event_id=e.id) AS registrations FROM events e WHERE e.status='published'`;
/** Published events whose day has not ended yet, soonest first. */
export async function publicList(db, now = Date.now()) {
  const { results } = await db.prepare(PUBLIC_SQL + " ORDER BY e.starts_at, e.id LIMIT 80").all();
  return results.map(parse).filter((r) => !isRace(r.content) && Date.parse(showUntil(r.content)) > now).slice(0, 50).map((r) => publicView(r, now));
}
/** Race Calendar (30 Dec 2026): published races whose day has not ended yet, soonest first. Never on the runs list. */
export async function publicRaces(db, now = Date.now()) {
  const { results } = await db.prepare(PUBLIC_SQL + " AND json_extract(e.content,'$.type')='race' ORDER BY e.starts_at, e.id LIMIT 200").all();
  return results.map(parse).filter((r) => Date.parse(showUntil(r.content)) > now).map((r) => publicView(r, now));
}
/** Community page cards (round 3): published NORX meetups whose card is switched on, newest first, at most 50. */
export async function publicCommunity(db, now = Date.now()) {
  const { results } = await db.prepare("SELECT e.id,e.slug,e.content,e.starts_at FROM events e WHERE e.status='published' ORDER BY e.starts_at DESC, e.id DESC LIMIT 300").all();
  return results.map(parse).filter((r) => communityReady(r.content, now)).slice(0, 50).map((r) => {
    const c = r.content, a = afterOf(c);
    return { slug: r.slug, url: "/events/" + r.slug + "/", title: c.title, date: c.date, place: c.place || "", area: c.area || "",
      story: a.story, tags: a.tags, fbUrl: a.fbUrl, credit: a.credit,
      photos: a.photos.map((p) => ({ url: "/media/events/e/" + r.slug + "/p/" + p.id, alt: p.alt, w: p.w ?? null, h: p.h ?? null })) };
  });
}
const communityReady = (c, now) => { const a = c?.after; return !isOther(c) && !!a?.shown && !!a.story && a.photos?.length > 0 && afterOpen(c, now); };
/** File key of a photo on a card that is on the Community page; null otherwise (hidden cards keep their photos private). */
export async function publicAfterPhotoKey(db, slug, pid, now = Date.now()) {
  if (!SLUG.test(slug) || !PHOTO_ID.test(pid)) return null;
  const row = parse(await db.prepare("SELECT e.content FROM events e WHERE e.status='published' AND e.slug=?1").bind(slug).first());
  if (!row || !communityReady(row.content, now)) return null;
  return row.content.after.photos.find((p) => p.id === pid)?.key || null;
}
export async function publicGet(db, slug, now = Date.now()) {
  if (!SLUG.test(slug)) return null;
  const row = parse(await db.prepare(PUBLIC_SQL + " AND e.slug=?1").bind(slug).first());
  return row ? { ...publicView(row, now), id: row.id, posterKey: row.poster_key, coverKey: row.cover_key } : null;
}

// ---------- sign-up ----------
const FIELDS = { fullName: [120, true], nickname: [60, false], phone: [25, true], emergencyName: [120, true], emergencyPhone: [25, true], emergencyRelationship: [60, false] };
export const EXPERIENCE = ["regular", "some", "new"];
const KEY = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
// Practice-run sign-up: name, phone, an emergency contact, one safety tick and the optional photo consent.
const PRACTICE_FIELDS = { fullName: [120, true], phone: [25, true], emergencyName: [120, true], emergencyPhone: [25, true] };
/** Returns clean sign-up data or null (the form is ours, so any mismatch is a bad request, not a user message).
 *  type is the event's type: "event" (full form) or "practice" (short form). */
export function cleanRegistration(b, type = "event") {
  if (!b || typeof b !== "object" || Array.isArray(b) || typeof b.key !== "string" || !KEY.test(b.key)) return null;
  if (type === "practice") return cleanPractice(b);
  const allowed = new Set([...Object.keys(FIELDS), "key", "age", "experience", "termsAccepted", "safetyAccepted", "mediaConsent"]);
  if (Object.keys(b).some((k) => !allowed.has(k))) return null;
  const d = { key: b.key.toLowerCase() };
  for (const [k, [max, req]] of Object.entries(FIELDS)) {
    const v = b[k] === undefined ? "" : b[k];
    if (typeof v !== "string") return null;
    d[k] = v.trim().replace(/\s+/g, " ");
    if ((req && !d[k]) || d[k].length > max) return null;
  }
  for (const k of ["phone", "emergencyPhone"]) { d[k] = d[k].replace(/[\s().-]/g, ""); if (!/^\+?[0-9]{7,15}$/.test(d[k])) return null; }
  if (!Number.isInteger(b.age) || b.age < 1 || b.age > 120) return null;
  d.age = b.age;
  if (!EXPERIENCE.includes(b.experience)) return null;
  d.experience = b.experience;
  if (b.termsAccepted !== true || b.safetyAccepted !== true) return null;
  d.termsAccepted = true; d.safetyAccepted = true;
  if (b.mediaConsent !== undefined && typeof b.mediaConsent !== "boolean") return null;
  d.mediaConsent = b.mediaConsent === true;
  return d;
}
function cleanPractice(b) {
  const allowed = new Set([...Object.keys(PRACTICE_FIELDS), "key", "safetyAccepted", "mediaConsent"]);
  if (Object.keys(b).some((k) => !allowed.has(k))) return null;
  const d = { key: b.key.toLowerCase(), type: "practice" };
  for (const [k, [max, req]] of Object.entries(PRACTICE_FIELDS)) {
    const v = b[k] === undefined ? "" : b[k];
    if (typeof v !== "string") return null;
    d[k] = v.trim().replace(/\s+/g, " ");
    if ((req && !d[k]) || d[k].length > max) return null;
  }
  for (const k of ["phone", "emergencyPhone"]) { d[k] = d[k].replace(/[\s().-]/g, ""); if (!/^\+?[0-9]{7,15}$/.test(d[k])) return null; }
  if (b.safetyAccepted !== true) return null;
  d.safetyAccepted = true;
  if (b.mediaConsent !== undefined && typeof b.mediaConsent !== "boolean") return null;
  d.mediaConsent = b.mediaConsent === true;
  return d;
}
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ref = () => "NX-" + Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => ALPHA[x % 32]).join("");
/** One atomic insert: only when published, open, before the cutoff and under capacity. Same key = same reference (safe retry). */
export async function register(db, slug, data, now = Date.now()) {
  const ev = await publicGet(db, slug, now);
  if (!ev) return { error: "NOT_FOUND" };
  const again = async () => (await db.prepare("SELECT reference FROM event_registrations WHERE request_key=?1 AND event_id=?2").bind(data.key, ev.id).first())?.reference;
  const prev = await again();
  if (prev) return { reference: prev, again: true };
  if (!ev.registration.open) return { error: ev.registration.full ? "FULL" : "CLOSED" };
  const { key, ...payload } = data;
  for (let i = 0; i < 3; i++) {
    let res;
    try {
      res = await db.prepare(`INSERT INTO event_registrations(request_key,event_id,reference,payload,source,created_at)
        SELECT ?1,e.id,?2,?3,'web',?4 FROM events e WHERE e.id=?5 AND e.status='published' AND e.registration_open=1
          AND (e.capacity IS NULL OR (SELECT COUNT(*) FROM event_registrations x WHERE x.event_id=e.id) < e.capacity)
        ON CONFLICT(request_key) DO NOTHING`).bind(key, ref(), JSON.stringify(payload), isoNow(now), ev.id).run();
    } catch (e) { if (/UNIQUE.*reference/i.test(String(e?.message))) continue; throw e; }
    if (res.meta?.changes) return { reference: (await again()) };
    const dup = await again();
    if (dup) return { reference: dup, again: true };
    const after = await publicGet(db, slug, now);
    return { error: after?.registration.full ? "FULL" : "CLOSED" };
  }
  return { error: "UNAVAILABLE" };
}
