// [Claude] Scout / Steward runs into the Event Manager queue (28 Dec 2026, แมน: "NORX — Existing System Integration", P1).
// The owner pastes what Content Staging's read_norx_community returns (or a norx-community-v1 packet). Nothing here calls
// Staging, Scout, Meta or any other service: no new token, permission, table or database.
//   preview: what would happen to each candidate (nothing is written)
//   commit:  the run-club candidates the owner ticked become Community Run drafts. Drafts never show on the website
//            until the owner publishes them in /admin/event-manager/, and they never take sign-ups (another group's run).
// Rules (handover 28 Dec + Data Contract S06): one candidate ID = one draft (a retry adds nothing), races stay out of the
// queue (Race Calendar publication is a separate decision), unknown dates/times are never guessed, conflicts and possible
// duplicates wait for the owner, and the source IDs/evidence are kept with the draft (admin only, never public).
import * as cat from "./event-catalog.mjs";

export const MAX_TEXT = 512 * 1024;
export const MAX_CANDIDATES = 200;
export const MAX_CREATE = 30;          // drafts made by one press
export const PENDING_SCOUT_MAX = 60;   // Scout drafts waiting for review at one time
// Staging types (backend/scripts/cloud-staging/community.mjs). Only run-club style meetups enter the Community Run queue.
export const CLUB_TYPES = new Set(["social_run", "training", "community_run", "coffee_run"]);
export const RACE_TYPES = new Set(["road_race", "trail_race", "fun_run", "charity_run"]);
const PRIMARY = ["primary", "official-registration", "owner", "indexed-primary"];
const ID = /^[a-zA-Z0-9_-]{1,100}$/;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// What the admin page shows for each decision (Thai, no arrows, no "จัด").
export const REASONS = {
  READY: "พร้อมเข้าคิวเป็นฉบับร่าง",
  ALREADY: "เข้าคิวแล้วจากรอบก่อน",
  RACE: "งานแข่ง ยังไม่เข้า Event Manager (รอตัดสินเรื่องปฏิทินงานแข่ง)",
  NOT_RUN: "ไม่ใช่นัดวิ่ง",
  CONFLICT: "ข้อมูลขัดกันระหว่างแหล่ง ตรวจต้นทางก่อน",
  UNKNOWN: "ยังยืนยันข้อมูลไม่ได้",
  NO_DATE: "ไม่รู้วันที่ ไม่เดาให้",
  PAST: "วันที่ผ่านไปแล้ว",
  CANCELLED: "ประกาศว่ายกเลิกหรือเลื่อน",
  MULTI_DAY: "นัดหลายวัน ตรวจเอง",
  NO_PRIMARY: "ไม่มีลิงก์ประกาศจากคลับหรือผู้ประกาศเอง",
  NO_GROUP: "ไม่รู้ชื่อคลับ",
  POSSIBLE_DUPLICATE: "อาจซ้ำกับนัดที่มีอยู่แล้ว",
  REPEATED_ID: "รหัสนี้มีหลายแถวในข้อมูลที่วาง ตรวจต้นทางก่อน",
  BATCH_TWIN: "อาจซ้ำกับอีกนัดในข้อมูลที่วาง (วันเดียวกัน ลิงก์หรือชื่อเดียวกัน)",
  INVALID: "ข้อมูลไม่ครบหรือรูปแบบไม่ถูกต้อง",
};

const bad = (m) => { throw new cat.EventInputError(m); };
const str = (v, max) => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null);
const norm = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(/[\s\p{P}]+/gu, "");
const httpsUrl = (v) => { try { const u = new URL(v); return u.protocol === "https:" && !u.username && !u.password && v.length <= 500 ? u.href : null; } catch { return null; } };
/** Short, stable mark of a candidate ID, so the same candidate always gets the same draft link. */
const mark = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36).padStart(7, "0").slice(-7); };
export const slugFor = (c) => "scout-" + c.date + "-" + mark(c.id);

/** Read the pasted text. Accepts the read_norx_community result (with or without the tool's wrapper) or a packet. */
export function parsePaste(text) {
  if (typeof text !== "string" || !text.trim()) bad("วางข้อมูลจาก Scout ก่อน");
  if (text.length > MAX_TEXT) bad("ข้อมูลยาวเกินไป วางทีละรอบ");
  let d; try { d = JSON.parse(text); } catch { bad("อ่านข้อมูลไม่ได้ ต้องเป็น JSON ที่คัดลอกมาทั้งก้อน"); }
  if (d && typeof d === "object" && d.structuredContent && typeof d.structuredContent === "object") d = d.structuredContent;
  // {batch_id, packet} (what submit_norx_community_batch takes): keep the outer batch ID before reading the packet.
  const outer = d && typeof d === "object" ? d.batch_id ?? d.batchId : null;
  if (d && typeof d === "object" && d.packet && typeof d.packet === "object") d = d.packet;
  if (!d || typeof d !== "object" || Array.isArray(d) || !Array.isArray(d.events)) bad("ไม่พบรายการนัดในข้อมูลนี้");
  const past = Array.isArray(d.past) ? d.past : [];
  const list = [...d.events, ...past];
  if (list.length > MAX_CANDIDATES) bad("รายการเกิน " + MAX_CANDIDATES + " นัด วางทีละรอบ");
  const r = d.lastReceipt && typeof d.lastReceipt === "object" ? d.lastReceipt : null;
  const receipt = str(r?.batchId ?? r?.batch_id ?? d.batch_id ?? d.batchId ?? outer, 120);
  return { candidates: list, receipt };
}

/** Facts for one staging record, or a reason it can't enter the queue. Pure: no database. */
export function judge(e, now = Date.now()) {
  // Codex QA round 3 (P1-02): only a text ID counts. A number like 123 would give the same tick-box value as the text "123",
  // so the owner's tick could save the other run. A row without a text ID can't be ticked.
  if (!e || typeof e !== "object" || typeof e.id !== "string" || !ID.test(e.id) || !str(e.title, 300)) return { decision: "INVALID" };
  const base = { id: e.id, title: e.title.trim().slice(0, 120), type: String(e.type || ""), date: typeof e.date === "string" ? e.date : null, evidenceStatus: String(e.status || ""), group: str(e.group, 80) };
  if (RACE_TYPES.has(base.type)) return { ...base, decision: "RACE" };
  if (!CLUB_TYPES.has(base.type)) return { ...base, decision: "NOT_RUN" };
  if (e.status === "CONFLICT") return { ...base, decision: "CONFLICT" };
  if (e.status !== "SUPPORTED" && e.status !== "PARTIAL") return { ...base, decision: "UNKNOWN" };
  if (!base.date || !DAY.test(base.date)) return { ...base, decision: "NO_DATE" };
  if (e.eventStatus === "cancelled" || e.eventStatus === "postponed") return { ...base, decision: "CANCELLED" };
  if (e.endDate && e.endDate !== base.date) return { ...base, decision: "MULTI_DAY" };
  const evidence = (Array.isArray(e.evidence) ? e.evidence : []).slice(0, 6)
    .map((x) => ({ url: httpsUrl(x?.url), sourceType: String(x?.sourceType || ""), checkedAt: str(x?.checkedAt, 40) }))
    .filter((x) => x.url);
  const primary = evidence.find((x) => PRIMARY.includes(x.sourceType));
  if (!primary) return { ...base, decision: "NO_PRIMARY" };
  const group = base.group;
  if (!group) return { ...base, decision: "NO_GROUP" };
  const distances = Array.isArray(e.distances) ? e.distances.filter((x) => typeof x === "number" && x > 0 && x <= 300) : [];
  const clock = (v) => (typeof v === "string" && CLOCK.test(v) ? v : "");
  const startTime = clock(e.startTime), meetTime = clock(e.meetTime);
  // Only what the post says. A meet time is not a start time, and a price written as words is not a number.
  const notes = [meetTime && "เวลานัดพบ " + meetTime, distances.length > 1 && "ระยะ " + distances.join(" / ") + " กม.",
    str(e.price, 150) && "ค่าใช้จ่ายตามประกาศ: " + str(e.price, 150), e.status === "PARTIAL" && "ข้อมูลบางช่องยังไม่ยืนยัน"].filter(Boolean);
  const raw = { type: "other", source: "post", title: base.title, organizer: group, sourceUrl: primary.url, kind: "", date: base.date,
    startTime, distanceKm: distances.length === 1 ? distances[0] : null, place: str(e.venue, 160) || "", area: str(e.district, 80) || "",
    joinHow: "", fee: null, note: notes.join(" · ").slice(0, 200) };
  // Codex r3 (30 Dec): the club's own page, so the Run Clubs page can tie this run to the right club by link, not by name.
  const gu = str(e.groupUrl, 300); if (gu && /^https:\/\//.test(gu)) raw.organizerUrl = gu;
  let content; try { content = cat.cleanContent(raw); } catch { return { ...base, decision: "INVALID" }; }
  if (Date.parse(cat.showUntil(content)) <= now) return { ...base, decision: "PAST" };
  content.scout = { candidateId: e.id, evidenceStatus: e.status, evidence, primaryUrl: primary.url };
  return { ...base, decision: "READY", group, sourceUrl: primary.url, startTime: startTime || null, place: content.place || null, content };
}

/** Everything the admin needs to decide, read from the events table only. */
async function existing(db) {
  const { results } = await db.prepare(`SELECT id,slug,status,content FROM events`).all();
  return results.map((r) => { let c = {}; try { c = JSON.parse(r.content); } catch { /* skip */ } return { id: r.id, slug: r.slug, status: r.status, c }; });
}

/** Decide every pasted candidate against what the queue already holds. Writes nothing. */
export async function plan(db, text, now = Date.now()) {
  const { candidates, receipt } = parsePaste(text);
  const rows = await existing(db);
  // Codex QA 28 Dec (P1-02): an ID on more than one row may carry different states; the result must not depend on the
  // order of the rows, so every row of that ID waits for the owner.
  const idCount = new Map();
  const validId = (e) => !!e && typeof e.id === "string" && ID.test(e.id);
  for (const e of candidates) if (validId(e)) idCount.set(e.id, (idCount.get(e.id) || 0) + 1);
  // Codex QA 28 Dec (P1-01): two different IDs in one paste for the same day with the same post link or the same name
  // are not both made into drafts; both wait for the owner, as they would against a draft already in the queue.
  const keys = (e) => {
    if (!e || typeof e.date !== "string" || !DAY.test(e.date)) return [];
    const urls = (Array.isArray(e.evidence) ? e.evidence : []).map((x) => httpsUrl(x?.url)).filter(Boolean);
    return [...urls.map((u) => "u|" + e.date + "|" + u), ...(norm(e.title) ? ["t|" + e.date + "|" + norm(e.title)] : [])];
  };
  const owners = new Map();
  // Codex QA round 2 (P1-01): rows without a valid ID are not twins of anything, and the search looks at every key,
  // so the order of the rows can't change the result.
  for (const e of candidates) if (validId(e)) for (const k of new Set(keys(e))) { if (!owners.has(k)) owners.set(k, new Set()); owners.get(k).add(e.id); }
  const twinOf = (e) => { for (const k of keys(e)) for (const id of owners.get(k) || []) if (id !== e.id) return id; return null; };
  const items = candidates.map((e) => {
    // Codex QA round 2 (P3): every row of a repeated ID says so, even a row that is incomplete in other ways.
    if (validId(e) && idCount.get(e.id) > 1) return { id: e.id, title: str(e.title, 300)?.slice(0, 120) || e.id, type: String(e.type || ""),
      date: typeof e.date === "string" ? e.date : null, group: str(e.group, 80), decision: "REPEATED_ID" };
    const j = judge(e, now);
    if (j.decision !== "READY") return j;
    const mine = rows.find((r) => r.c?.scout?.candidateId === j.id || r.slug === slugFor(j));
    if (mine) return { ...j, decision: "ALREADY", match: { id: mine.id, slug: mine.slug, status: mine.status }, content: undefined };
    // Same day and same post, or same day and same name: let the owner decide (never merge by a similar name alone).
    const twin = rows.find((r) => r.c?.date === j.date && ((r.c?.sourceUrl && r.c.sourceUrl === j.sourceUrl) || norm(r.c?.title) === norm(j.title)));
    if (twin) return { ...j, decision: "POSSIBLE_DUPLICATE", match: { id: twin.id, slug: twin.slug, status: twin.status }, content: undefined };
    const other = twinOf(e);
    if (other) return { ...j, decision: "BATCH_TWIN", twinId: other, content: undefined };
    return j;
  });
  const count = (d) => items.filter((i) => i.decision === d).length;
  return {
    receipt,
    summary: { total: items.length, ready: count("READY"), already: count("ALREADY"), races: count("RACE") },
    items: items.map(({ content, ...i }) => ({ ...i, reason: REASONS[i.decision] || REASONS.INVALID })),
    _ready: items.filter((i) => i.decision === "READY"),
  };
}

export const pendingScout = async (db) => (await db.prepare(
  "SELECT COUNT(*) AS n FROM events WHERE status='draft' AND json_extract(content,'$.scout.candidateId') IS NOT NULL").first())?.n ?? 0;

/** Make drafts for the ticked candidates that are still READY when the owner presses. Pressing twice adds nothing. */
export async function commit(db, actor, body, now = Date.now()) {
  const picked = Array.isArray(body?.ids) ? body.ids.filter((v) => typeof v === "string" && ID.test(v)) : [];
  if (!picked.length) bad("เลือกนัดที่จะเข้าคิวก่อน");
  if (picked.length > MAX_CREATE) bad("เลือกได้ครั้งละไม่เกิน " + MAX_CREATE + " นัด");
  const p = await plan(db, body?.text, now);
  const t = new Date(now).toISOString(), made = [], skipped = [];
  for (const id of picked) {
    const hits = p._ready.filter((i) => i.id === id), j = hits.length === 1 ? hits[0] : null;
    if (!j) { skipped.push({ id, reason: (p.items.find((i) => i.id === id)?.reason) || REASONS.INVALID }); continue; }
    const content = { ...j.content, checked: cat.thaiDay(now), scout: { ...j.content.scout, receipt: p.receipt, importedAt: t } };
    // One statement: insert only if no draft has this candidate or link yet, and only under the waiting cap.
    const r = await db.prepare(`INSERT INTO events(slug,status,registration_open,starts_at,content,capacity,created_at,updated_at,updated_by)
      SELECT ?1,'draft',0,?2,?3,NULL,?4,?4,?5
      WHERE NOT EXISTS (SELECT 1 FROM events WHERE slug=?1 OR json_extract(content,'$.scout.candidateId')=?6)
        AND (SELECT COUNT(*) FROM events WHERE status='draft' AND json_extract(content,'$.scout.candidateId') IS NOT NULL) < ?7
      RETURNING id`).bind(slugFor(j), cat.startsAt(content), JSON.stringify(content), t, actor || "scout-intake", j.id, PENDING_SCOUT_MAX).first();
    if (r) made.push({ id: j.id, eventId: r.id, slug: slugFor(j) });
    else skipped.push({ id, reason: (await pendingScout(db)) >= PENDING_SCOUT_MAX ? "คิวจาก Scout เต็ม " + PENDING_SCOUT_MAX + " นัด ตรวจของเดิมก่อน" : REASONS.ALREADY });
  }
  return { made, skipped, receipt: p.receipt };
}
