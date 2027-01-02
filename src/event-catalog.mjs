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
export const TYPES = { event: "Event", practice: "Group Run", other: "Community Run" };
export const typeOf = (c) => (c?.type === "practice" ? "practice" : c?.type === "other" ? "other" : "event");
export const isOther = (c) => c?.type === "other";
// Race Calendar (30 Dec 2026, แมน approved the mockup): a race another organiser holds, added from /admin. It has no NORX
// page and never shows in the run lists, the past runs, the sitemap or the homepage; only on /events/races/.
export const isRace = (c) => c?.type === "race";
export const STATUSES = ["draft", "published", "archived"];
// Paths that already exist as static pages on the website. An event may not take one of these slugs.
export const RESERVED_SLUGS = new Set(["move-kids-2026", "new", "list", "e", "admin", "community", "events", "races", "clubs"]); // races: Race Calendar, clubs: Run Clubs (30 Dec 2026)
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
const num = (v, min, max, label, int = false) => {
  if (v === undefined || v === null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
  if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) bad(label + " ต้องเป็นตัวเลข " + min + "–" + max);
  return int ? n : Math.round(n * 10) / 10;
};
const realDate = (s) => { const m = DATE.exec(s); if (!m) return false; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]; };

export const NEARBY_KINDS = { stay: "ที่พัก", food: "ร้านอาหาร", cafe: "กาแฟ" };
// "19.8978, 99.6193" (as Google Maps copies it) -> same text, 6 decimals; empty stays empty.
const point = (v, label) => {
  const t = line(v, 60, label);
  if (!t) return "";
  const m = /^\(?\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*\)?$/.exec(t);
  const lat = m && Number(m[1]), lng = m && Number(m[2]);
  if (!m || lat < -90 || lat > 90 || lng < -180 || lng > 180) bad(label + " ใช้รูปแบบ 19.897816, 99.619293 (คัดลอกจาก Google Maps)");
  return lat.toFixed(6) + ", " + lng.toFixed(6);
};
/** Normalised, safe event content (what the admin form edits). Throws EventInputError with a Thai message. */
export function cleanContent(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) bad("ข้อมูลกิจกรรมไม่ถูกต้อง");
  const c = {};
  c.type = raw.type === undefined || raw.type === null || raw.type === "" ? "event" : raw.type;
  if (!(c.type in TYPES)) bad("เลือกแบบของนัด: Event, Group Run หรือ Community Run");
  if (c.type === "other") return cleanOther(raw, c);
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
  if (c.type === "practice") { c.fee = 0; c.feeNote = ""; c.partner = ""; }
  return c;
}

const httpsUrl = (v, max, label, required = false) => {
  const t = line(v, max, label, required);
  if (!t) return "";
  let u; try { u = new URL(t); } catch { bad(label + " ไม่ถูกต้อง"); }
  if (u.protocol !== "https:" || u.username || u.password) bad(label + " ต้องขึ้นต้นด้วย https://");
  return u.href;
};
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
export const showUntil = (c) => c.date + "T23:59:59+07:00";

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
export const SENDER_CANCELLED = "คนส่งแจ้งยกเลิกนัดนี้แล้ว เปิดกลับขึ้นเว็บไม่ได้ ถ้าจะกลับมาวิ่งนัดนี้ ให้คนส่งส่งนัดใหม่";
export async function adminSetStatus(db, actor, id, body, now = Date.now()) {
  const cur = await adminGet(db, id);
  const status = body?.status ?? cur.status;
  if (!STATUSES.includes(status)) bad("สถานะไม่ถูกต้อง");
  let open = typeof body?.registrationOpen === "boolean" ? body.registrationOpen : cur.registrationOpen;
  if (status !== "published" || isOther(cur.content)) open = false; // another group's run never takes sign-ups here
  if (open && Date.parse(closesAt(cur.content)) <= now) bad("เลยเวลาปิดรับสมัครแล้ว แก้วันหรือเวลาปิดรับสมัครก่อนเปิด");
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
/** Pictures: "poster" (event page, shown whole) and "cover" (homepage card, optional; empty = use the poster). */
const IMAGE_COL = { poster: "poster_key", cover: "cover_key" };
const imageCol = (kind) => { const c = IMAGE_COL[kind]; if (!c) bad("ชนิดรูปไม่ถูกต้อง"); return c; };
export async function adminSetImage(db, actor, id, kind, key, now = Date.now()) {
  const col = imageCol(kind);
  const cur = await db.prepare(`SELECT ${col} AS k FROM events WHERE id=?1`).bind(id).first();
  if (!cur) bad("ไม่พบกิจกรรมนี้");
  await db.prepare(`UPDATE events SET ${col}=?2,updated_at=?3,updated_by=?4 WHERE id=?1`).bind(id, key, isoNow(now), actor || null).run();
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
/** Sign-up list for the admin (round 1: count + basic columns; no export yet). */
export async function adminRegistrations(db, id) {
  const { results } = await db.prepare("SELECT reference,payload,created_at FROM event_registrations WHERE event_id=?1 ORDER BY created_at").bind(id).all();
  return results.map((r) => { const p = JSON.parse(r.payload); return { reference: r.reference, createdAt: r.created_at, fullName: p.fullName, nickname: p.nickname, phone: p.phone, age: p.age, experience: p.experience, mediaConsent: !!p.mediaConsent }; });
}

// ---------- public ----------
/** The meetup is over once its day has ended, Thai time: the same moment it leaves the Events list (showUntil). */
export const isPast = (c, now = Date.now()) => Date.parse(showUntil(c)) <= now;
const publicView = (r, now) => {
  const c = r.content, full = r.capacity !== null && r.registrations >= r.capacity, past = isPast(c, now);
  const other = isOther(c);
  const open = !other && r.status === "published" && r.registration_open === 1 && !full && !past && Date.parse(closesAt(c)) > now;
  // A race's poster belongs to its organiser: offered only while the owner's tick says they allowed it (review P1, 30 Dec 2026).
  const posterOk = !!r.poster_key && (!isRace(c) || c.posterOk === true);
  return { slug: r.slug, url: other ? c.sourceUrl || null : "/events/" + r.slug + "/", poster: posterOk ? "/media/events/e/" + r.slug + "/poster" : null,
    // A club run's link picture is drawn from its poster; this short mark changes when the poster file does (26 Dec 2026).
    ...(other && r.poster_key ? { posterV: keyMark(r.poster_key) } : {}),
    // shareRev: which version of the run's public facts and poster a link picture belongs to (Luna review round 2).
    shareRev: shareRev(r),
    cover: r.cover_key ? "/media/events/e/" + r.slug + "/cover" : null, content: publicContent(c),
    // story: the after-meetup card of this meetup is on the Community page (batch 1, แมน "เริ่มชุด 1" 23 Dec 2026), so pages can link to it.
    story: !other && communityReady(c, now),
    startsAt: r.starts_at, showUntil: showUntil(c), past, registration: { open, full, closesAt: closesAt(c), spotsLeft: r.capacity === null ? null : Math.max(0, r.capacity - r.registrations), signedUp: r.registrations ?? 0 } };
};
/** Version of what a link picture (1200x630) is drawn from: the run's public facts, its after-meetup photos and its
 *  poster file. The owner's browser sends it with the picture it drew; the website serves a saved picture only while
 *  it still matches, so a picture drawn before a date or place change is never shown (Luna review 2 Jan 2027, round 2).
 *  Built only from what the public may see (never the sender's details), so it is no secret. row: content + poster_key. */
export function shareRev(row) {
  let c = row?.content; if (typeof c === "string") { try { c = JSON.parse(c); } catch { c = {}; } }
  const { submission, scout, ...pub } = c || {};
  return keyMark(JSON.stringify([pub, row?.poster_key || ""])) + keyMark(JSON.stringify([row?.poster_key || "", pub]));
}
/** Short mark of a storage key, so a picture drawn from a file can tell when the file changed. Not a secret. */
export const keyMark = (k) => { let h = 2166136261; for (const ch of String(k)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); };
const withoutAfter = (c) => { if (!c || !("after" in c)) return c; const { after, ...rest } = c; return rest; };
/** What the public may see of a meetup's content: no after-meetup section, never who sent a run in or their contact,
 *  and never the Scout candidate ID, receipt or evidence list that the admin keeps with a run from Scout (28 Dec 2026). */
const publicContent = (c) => { const rest = withoutAfter(c); if (!rest || !("submission" in rest || "scout" in rest)) return rest; const { submission, scout, ...out } = rest; return out; };
const PUBLIC_SQL = `SELECT e.*,(SELECT COUNT(*) FROM event_registrations r WHERE r.event_id=e.id) AS registrations FROM events e WHERE e.status='published'`;
/** Published events whose day has not ended yet, soonest first (Thai time), at most LIST_MAX.
 *  Data Contract P0-01 (Phase 3 handover, 23 Dec 2026): the cap comes after ended events are taken out, so 50 or more
 *  past meetups can never hide an upcoming one. The SQL only skips rows that started more than two days before today
 *  (a run's day ends at 23:59 Thai time on its start date, see showUntil); showUntil stays the rule for what is upcoming. */
export const LIST_MAX = 50;
const ictDay = (t) => new Date(t + 7 * 3600e3).toISOString().slice(0, 10);
export async function publicList(db, now = Date.now()) {
  const { results } = await db.prepare(PUBLIC_SQL + " AND e.starts_at >= ?1 ORDER BY e.starts_at, e.id")
    .bind(ictDay(now - 2 * 86400e3)).all();
  const at = (r) => { const t = Date.parse(r.starts_at); return Number.isFinite(t) ? t : Infinity; };
  return results.map(parse).filter((r) => !isRace(r.content) && Date.parse(showUntil(r.content)) > now)
    .sort((a, b) => at(a) - at(b) || a.id - b.id).slice(0, LIST_MAX).map((r) => publicView(r, now));
}
/** Pages for the sitemap (Master Blueprint sequence 5 "dynamic sitemap"; consistency report item 14, 23 Dec 2026):
 *  every published NORX meetup that has its own page, upcoming and past, newest first. Same rule as the page route:
 *  another group's run (type "other") has no NORX page; reserved names have none except MOVE KIDS 2026.
 *  Only the slug and the day the meetup was last changed leave this function. */
export const SITEMAP_MAX = 1000;
export async function publicSitemap(db) {
  const { results } = await db.prepare("SELECT e.slug,e.content,e.updated_at FROM events e WHERE e.status='published' ORDER BY e.starts_at DESC, e.id DESC LIMIT ?1")
    .bind(SITEMAP_MAX).all();
  return results.map(parse).filter((r) => !isOther(r.content) && !isRace(r.content) && (!RESERVED_SLUGS.has(r.slug) || r.slug === "move-kids-2026"))
    .map((r) => ({ slug: r.slug, lastmod: /^\d{4}-\d{2}-\d{2}/.test(String(r.updated_at)) ? String(r.updated_at).slice(0, 10) : null }));
}
/** "กิจกรรมที่ผ่านมา" on the Events page (แมน picked layout A, 22 Dec 2026): published NORX meetups whose day has ended,
 *  same rule as isPast, newest first, at most 50. Only what the list shows: no sign-up count, no contact links.
 *  Another group's run (content type "other") is not a NORX meetup, so it stays out of this list. */
export async function publicPast(db, now = Date.now()) {
  const { results } = await db.prepare("SELECT e.id,e.slug,e.poster_key,e.cover_key,e.content,e.starts_at FROM events e WHERE e.status='published' ORDER BY e.starts_at DESC, e.id DESC LIMIT 300").all();
  return results.map(parse).filter((r) => r.content?.type !== "other" && !isRace(r.content) && isPast(r.content, now))
    .sort((a, b) => String(b.starts_at).localeCompare(String(a.starts_at)) || b.id - a.id).slice(0, 50)
    .map((r) => { const c = r.content, story = communityReady(c, now);
      // A run that is over shows the first photo from that day (แมน "คิวไว้แก้", 25 Dec 2026: the poster is the invitation,
      // the photo is what happened; same rule as the run's link picture). Only while the card is on Community, since its
      // photos are private otherwise. Without such a photo: the poster, then the homepage picture, then the gray box.
      const first = story ? afterOf(c).photos[0] : null;
      return { slug: r.slug, url: "/events/" + r.slug + "/",
      picture: first ? "/media/events/e/" + r.slug + "/p/" + first.id : r.poster_key ? "/media/events/e/" + r.slug + "/poster"
        : r.cover_key ? "/media/events/e/" + r.slug + "/cover" : null,
      title: c.title, date: c.date, type: typeOf(c), kind: c.kind, distanceKm: c.distanceKm ?? null, area: c.area || "",
      story }; });
}
/** Community page cards (round 3): published NORX meetups whose card is switched on, newest first, at most 50. */
export async function publicCommunity(db, now = Date.now()) {
  const { results } = await db.prepare("SELECT e.id,e.slug,e.content,e.starts_at FROM events e WHERE e.status='published' ORDER BY e.starts_at DESC, e.id DESC LIMIT 300").all();
  return results.map(parse).filter((r) => communityReady(r.content, now)).slice(0, 50).map((r) => storyCard(r.slug, r.content));
}
/** The after-meetup card of one meetup, as the Community page shows it. Call only when communityReady() is true. */
const storyCard = (slug, c) => {
  const a = afterOf(c);
  return { slug, url: "/events/" + slug + "/", title: c.title, date: c.date, place: c.place || "", area: c.area || "",
    story: a.story, tags: a.tags, fbUrl: a.fbUrl, credit: a.credit,
    photos: a.photos.map((p) => ({ url: "/media/events/e/" + slug + "/p/" + p.id, alt: p.alt, w: p.w ?? null, h: p.h ?? null })) };
};
const communityReady = (c, now) => { const a = c?.after; return !isOther(c) && !!a?.shown && !!a.story && a.photos?.length > 0 && afterOpen(c, now); };
/** File key of a photo on a card that is on the Community page; null otherwise (hidden cards keep their photos private). */
export async function publicAfterPhotoKey(db, slug, pid, now = Date.now()) {
  if (!SLUG.test(slug) || !PHOTO_ID.test(pid)) return null;
  const row = parse(await db.prepare("SELECT e.content FROM events e WHERE e.status='published' AND e.slug=?1").bind(slug).first());
  if (!row || !communityReady(row.content, now)) return null;
  return row.content.after.photos.find((p) => p.id === pid)?.key || null;
}
/** Draft preview for the owner (แมน, "ทำเลย" 22 Dec 2026): one meetup as its page would look, whatever its status,
 *  for /admin/events/preview/<id>/ behind the admin sign-in. Sign-up is never open here, and the poster comes from
 *  the admin picture address, because the public picture address only serves published meetups. */
export async function adminPreview(db, id, now = Date.now()) {
  if (!Number.isInteger(id) || id < 1) return null;
  const row = parse(await db.prepare(`SELECT e.*,(SELECT COUNT(*) FROM event_registrations r WHERE r.event_id=e.id) AS registrations FROM events e WHERE e.id=?1`).bind(id).first());
  if (!row) return null;
  const v = publicView(row, now), admin = "/api/admin/event-manager/" + row.id + "/";
  return { ...v, id: row.id, status: row.status, poster: row.poster_key ? admin + "poster" : null, cover: row.cover_key ? admin + "cover" : null,
    registration: { ...v.registration, open: false } };
}
/** Race Calendar: published races whose last day has not ended (Thai time), soonest first, at most RACES_MAX.
 *  Only what the calendar shows. The poster is offered only when the owner ticked that the race owner allowed it. */
export const RACES_MAX = 100;
const raceUntil = (c) => (c.endDate || c.date) + "T23:59:59+07:00";
export async function publicRaces(db, now = Date.now()) {
  const { results } = await db.prepare("SELECT e.id,e.slug,e.poster_key,e.content,e.starts_at FROM events e WHERE e.status='published' AND json_extract(e.content,'$.type')='race' AND e.starts_at >= ?1 ORDER BY e.starts_at, e.id")
    .bind(ictDay(now - 40 * 86400e3)).all();
  return results.map(parse).filter((r) => isRace(r.content) && Date.parse(raceUntil(r.content)) > now).slice(0, RACES_MAX).map((r) => raceView(r));
}
const raceView = (r) => {
  const c = r.content, ev = c.scout?.evidence || [], main = ev.find((e) => e.sourceType !== "secondary");
  const poster = r.poster_key && c.posterOk === true;
  return { slug: r.slug, title: c.title, organizer: c.organizer || "", raceType: c.raceType || "", date: c.date, endDate: c.endDate || "",
    startTime: c.startTime || "", distances: Array.isArray(c.distances) ? c.distances : [], distanceBasis: c.distanceBasis || "exact",
    place: c.place || "", area: c.area || "", province: c.province || "", registrationUrl: c.registrationUrl,
    registrationStatus: c.registrationStatus || "unknown", registrationDeadline: c.registrationDeadline || "", priceNote: c.priceNote || "",
    eventStatus: c.eventStatus || "scheduled", previousDate: c.previousDate || "",
    poster: poster ? "/media/events/e/" + r.slug + "/poster" : null, posterCredit: poster ? c.posterCredit || c.organizer || "" : "",
    source: main?.sourceType || "official-registration", sourceUrl: main?.url || c.registrationUrl, checkedAt: c.scout?.checkedAt || c.checked || null };
};
export async function publicGet(db, slug, now = Date.now()) {
  if (!SLUG.test(slug)) return null;
  const row = parse(await db.prepare(PUBLIC_SQL + " AND e.slug=?1").bind(slug).first());
  if (!row) return null;
  // card: the meetup's after-meetup card, only while it is on Community (batch 2, แมน "ตามที่แนะนำทั้ง 7 ข้อ" 23 Dec 2026:
  // one page per meetup, so the meetup page shows its own photos and story). Hidden cards keep their photos private.
  const card = !isOther(row.content) && communityReady(row.content, now) ? storyCard(row.slug, row.content) : null;
  return { ...publicView(row, now), id: row.id, posterKey: row.poster_key, coverKey: row.cover_key, card };
}

// ---------- a run sent in from the public form ("ส่งนัดวิ่ง", แมน approved the mockup 26 Dec 2026) ----------
// Anyone may send in a Chiang Rai run. It is saved as a Community Run draft: nothing shows on the website until แมน
// publishes it in /admin/event-manager/. Who sent it and how to reach them stay in content.submission, which no public
// view returns. No account, no new table. A cap on waiting drafts keeps a flood of sends from filling the database.
export const SUBMIT_PENDING_MAX = 30;
export const pendingSubmissions = async (db) => (await db.prepare(
  "SELECT COUNT(*) AS n FROM events WHERE status='draft' AND json_extract(content,'$.submission') IS NOT NULL").first())?.n ?? 0;
/** sendKey: hash of the browser's one-time send key (event_submit_keys), kept with the run so a send that stopped half way
 *  can find its run again (Luna review 2 Jan 2027). It is a hash, not a secret, and never leaves the database. */
export async function publicSubmit(db, body, now = Date.now(), { sendKey = null } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) bad("ข้อมูลนัดไม่ถูกต้อง");
  const contact = line(body.contact, 120, "ช่องทางให้ทีม NORX ติดต่อกลับ", true);
  if (!body.place || !String(body.place).trim()) bad("ใส่จุดนัดพบ");
  if (!body.startTime) bad("ใส่เวลาเริ่ม");
  const raw = { type: "other", source: body.sourceUrl ? "post" : "chat", title: body.title, organizer: body.organizer, sourceUrl: body.sourceUrl || "",
    kind: body.kind === "trail" || body.kind === "road" ? body.kind : "", date: body.date, startTime: body.startTime,
    distanceKm: body.distanceKm === "" ? null : body.distanceKm, place: body.place, area: body.area || "" };
  const content = cleanContent(raw);
  if (Date.parse(showUntil(content)) <= now) bad("วันที่ของนัดผ่านไปแล้ว");
  content.submission = { contact, at: isoNow(now), ...(sendKey ? { sendKey } : {}) };
  const t = isoNow(now), slug = "sent-" + content.date + "-" + crypto.randomUUID().slice(0, 6);
  // One statement counts the waiting sent-in drafts and inserts only below the cap, so two sends at the same moment can't
  // both pass a count of 29 (Codex QA P2, 26 Dec 2026). No row back = the queue is full.
  const r = await db.prepare(`INSERT INTO events(slug,status,registration_open,starts_at,content,capacity,created_at,updated_at,updated_by)
    SELECT ?1,'draft',0,?2,?3,NULL,?4,?4,'public-form'
    WHERE (SELECT COUNT(*) FROM events WHERE status='draft' AND json_extract(content,'$.submission') IS NOT NULL) < ?5 RETURNING id`)
    .bind(slug, startsAt(content), JSON.stringify(content), t, SUBMIT_PENDING_MAX).first();
  if (!r) bad("ตอนนี้มีนัดรอตรวจเยอะ ลองส่งใหม่พรุ่งนี้ หรือทักแชทเพจ NORX");
  return { id: r.id, slug };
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
