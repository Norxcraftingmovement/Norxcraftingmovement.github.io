// [Claude] NORX intake v1 (30 Dec 2026, แมน "NORX Automated Content Pipeline — Direction Lock").
// Content Staging (GPT side: Scout, Data Steward, Writer) sends checked items here, by the test system's intake path
// (Access service token) or as a file the owner picks. Contract: docs/SCOUT_INTAKE_API.md.
// What this module may do: add drafts, and record new facts for an item that already exists as "pending" for the owner.
// What it never does: publish, change anything the website shows, overwrite a field the owner edited, or guess a value.
import * as cat from "./event-catalog.mjs";
import { judge, slugFor, PENDING_SCOUT_MAX } from "./event-scout-intake.mjs";
import * as journal from "./journal.mjs";

export const SCHEMA = "norx-intake-v1";
export const MAX_BYTES = 512 * 1024;
export const MAX_ITEMS = 100;
const ID = /^[a-z0-9][a-z0-9_-]{2,99}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
// Review P2 (30 Dec 2026): a time must be a real one (no 30 February, which Date.parse quietly rolls into March), not more
// than a day ahead of now, and is kept in one form (UTC, toISOString) so times compare and sort correctly.
export function realTime(v, now = Date.now()) {
  if (typeof v !== "string" || !ISO.test(v)) return null;
  const t = Date.parse(v);
  if (!Number.isFinite(t) || t > now + 864e5) return null;
  const [y, m, d] = v.slice(0, 10).split("-").map(Number), day = new Date(Date.UTC(y, m - 1, d));
  if (day.getUTCFullYear() !== y || day.getUTCMonth() !== m - 1 || day.getUTCDate() !== d) return null;
  return new Date(t).toISOString();
}
const SOURCE_TYPES = new Set(["official-registration", "organizer-page", "primary", "owner", "secondary"]);
// Data Steward rule kept from GPT's race-sync (curated mode): a race calendar or listing site is never first-hand
// evidence, whatever sourceType the sender gives it. Such links stay as secondary notes only.
export const AGGREGATOR_HOSTS = ["runlah.com", "taodoi.com", "patrunning.com", "ahotu.com", "asiaruncalendar.com", "runsea.run",
  "worldsmarathons.com", "letsdothis.com", "allevents.in", "tagthai.com"];
export const isAggregator = (url) => { try { const h = new URL(url).hostname.toLowerCase(); return AGGREGATOR_HOSTS.some((x) => h === x || h.endsWith("." + x)); } catch { return true; } };
const RACE_KINDS = { road: "road", trail: "trail" };

export const REASONS = {
  CONFLICT: "ข้อมูลขัดกันระหว่างแหล่ง ต้องเช็กหลักฐานก่อน",
  UNKNOWN: "ยังยืนยันข้อมูลไม่ได้",
  NO_PRIMARY: "ไม่มีลิงก์จากหน้าของงานหรือคลับเอง",
  PAST: "วันที่ผ่านไปแล้ว",
  POSSIBLE_DUPLICATE: "อาจซ้ำกับงานที่มีอยู่แล้ว",
  REPEATED_ID: "รหัสนี้มีหลายแถวในชุดเดียวกัน",
  QUEUE_FULL: "กล่องรอตรวจเต็ม " + PENDING_SCOUT_MAX + " งาน ตรวจของเดิมก่อน",
  JOURNAL_NOT_READY: "ยังไม่ได้เปิดรับบทความ",
  NOT_RUN: "ไม่ใช่นัดวิ่ง",
  NO_DATE: "ไม่รู้วันที่",
  CANCELLED_NEW: "ประกาศยกเลิกหรือเลื่อน แต่ยังไม่เคยเข้าระบบ",
  INVALID: "ข้อมูลไม่ครบหรือรูปแบบไม่ถูกต้อง",
};

export class IntakeError extends Error { constructor(code, status = 422) { super(code); this.code = code; this.status = status; } }
const fail = (code, status) => { throw new IntakeError(code, status); };
const str = (v, max) => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null);
const norm = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(/[\s\p{P}]+/gu, "");
const httpsUrl = (v) => { try { const u = new URL(v); return u.protocol === "https:" && !u.username && !u.password && v.length <= 500 ? u.href : null; } catch { return null; } };
const mark = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36).padStart(7, "0").slice(-7); };
const thaiToday = (now) => new Date(now + 7 * 3600e3).toISOString().slice(0, 10);
/** Stable JSON (sorted keys) so two fact sets compare by value. */
export const canon = (v) => (Array.isArray(v) ? "[" + v.map(canon).join(",") + "]"
  : v && typeof v === "object" ? "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}" : JSON.stringify(v ?? null));
const OWNER_ONLY = ["posterCredit", "posterOk"];
const scoutFacts = (f) => { if (!f || typeof f !== "object") return f; const o = { ...f }; for (const k of OWNER_ONLY) delete o[k]; return o; };
const same = (a, b) => canon(scoutFacts(a)) === canon(scoutFacts(b));

const RACE_FROM_COMMUNITY = { road_race: "road", trail_race: "trail", fun_run: "road", charity_run: "road" };
const CLUB_FROM_COMMUNITY = new Set(["social_run", "training", "community_run", "coffee_run"]);
/** GPT's current daily packet (norx-community-v1, as in the 30 Dec 2026 file) in intake-v1 form. Coverage leads are
 *  not items: they stay with GPT until checked. Fields the packet does not have stay unknown (null). */
export function fromCommunityV1(body, now = Date.now()) {
  const p = body?.packet && typeof body.packet === "object" ? body.packet : body;
  if (!p || p.schema !== "norx-community-v1" || !Array.isArray(p.events)) return null;
  const rawId = String(body.batch_id ?? p.batch_id ?? p.lastReceipt?.batchId ?? "").toLowerCase();
  const batchId = ID.test(rawId) ? rawId : "community-" + mark(canon(p.events));
  const items = p.events.slice(0, MAX_ITEMS + 1).map((e) => {
    const checked = (Array.isArray(e?.evidence) ? e.evidence : []).map((x) => realTime(x?.checkedAt, now)).filter(Boolean).sort().pop() ?? null;
    const common = { id: typeof e?.id === "string" ? e.id.toLowerCase() : e?.id, title: e?.title, date: e?.date, evidenceStatus: e?.status,
      checkedAt: checked, evidence: e?.evidence, eventStatus: e?.eventStatus };
    if (RACE_FROM_COMMUNITY[e?.type]) return { ...common, kind: "race", organizer: e.group ?? null, raceType: RACE_FROM_COMMUNITY[e.type], endDate: e.endDate ?? null,
      startTime: e.startTime ?? null, distances: e.distances ?? [], venue: e.venue ?? null, district: e.district ?? null, province: e.province ?? null,
      registrationUrl: e.registrationUrl ?? null, registrationStatus: e.registrationStatus ?? null, registrationDeadline: e.registrationDeadline ?? null, priceNote: typeof e.price === "string" ? e.price : null, previousDate: e.previousDate ?? null };
    // Codex r4: the club page link (groupUrl) travels with a club run from the Community packet too.
    if (CLUB_FROM_COMMUNITY.has(e?.type)) return { ...common, kind: "club_run", type: e.type, group: e.group, groupUrl: e.groupUrl ?? null, venue: e.venue, district: e.district,
      meetTime: e.meetTime, startTime: e.startTime, distances: e.distances, price: e.price };
    return { ...common, kind: "other_" + String(e?.type || "") };
  });
  return { schema: SCHEMA, batchId, generatedAt: realTime(p.generatedAt, now) || new Date(0).toISOString(), items };
}

/** Envelope check. Throws IntakeError (422) for anything that is not norx-intake-v1 (or GPT's norx-community-v1 packet). */
export function parseEnvelope(body, now = Date.now()) {
  if (body?.schema !== SCHEMA) body = fromCommunityV1(body, now) ?? body;
  if (!body || typeof body !== "object" || Array.isArray(body) || body.schema !== SCHEMA) fail("NOT_INTAKE_V1");
  const batchId = typeof body.batchId === "string" && ID.test(body.batchId) ? body.batchId : fail("BAD_BATCH_ID");
  if (!realTime(body.generatedAt, now)) fail("BAD_GENERATED_AT");
  if (!Array.isArray(body.items) || body.items.length > MAX_ITEMS) fail("BAD_ITEMS");
  return { batchId, generatedAt: body.generatedAt, items: body.items };
}

function evidenceOf(item, now) {
  const list = Array.isArray(item.evidence) ? item.evidence.slice(0, 6) : [];
  return list.map((x) => ({ url: httpsUrl(x?.url), sourceType: SOURCE_TYPES.has(x?.sourceType) && !isAggregator(x?.url) ? x.sourceType : "secondary",
    checkedAt: realTime(x?.checkedAt, now), note: str(x?.note, 300) || "" })).filter((x) => x.url);
}

/** One item into { kind, id, checkedAt, evidence, evidenceStatus, content | decision }. Pure. */
export function readItem(item, now = Date.now()) {
  if (!item || typeof item !== "object" || Array.isArray(item)) return { decision: "INVALID" };
  // Journal articles (1 Jan 2027) have their own contract (journal.mjs): GPT's writer ids may have capitals.
  if (item.kind === "article") { const { kind, ...a } = item, r = journal.readArticle(a); return { kind: "article", id: typeof a.id === "string" ? a.id : null, title: r.article?.title || "", ...(r.problems ? { decision: "INVALID", detail: r.problems.join(", ") } : {}) }; }
  const kind = item.kind, id = typeof item.id === "string" && ID.test(item.id) ? item.id : null;
  if (id && typeof kind === "string" && kind.startsWith("other_")) return { kind, id, decision: "NOT_RUN" };
  if (!id || !["club_run", "race", "article"].includes(kind)) return { kind: String(kind || ""), id, decision: "INVALID" };
  const base = { kind, id, title: str(item.title, 300) || id, evidenceStatus: String(item.evidenceStatus || ""),
    checkedAt: realTime(item.checkedAt, now), evidence: evidenceOf(item, now) };
  if (!base.checkedAt) return { ...base, decision: "INVALID" };
  if (base.evidenceStatus === "CONFLICT") return { ...base, decision: "CONFLICT" };
  if (base.evidenceStatus !== "SUPPORTED" && base.evidenceStatus !== "PARTIAL") return { ...base, decision: "UNKNOWN" };
  const primary = base.evidence.find((x) => x.sourceType !== "secondary");
  if (!primary) return { ...base, decision: "NO_PRIMARY" };
  const eventStatus = ["scheduled", "postponed", "cancelled"].includes(item.eventStatus) ? item.eventStatus : "scheduled";
  if (kind === "club_run") {
    // Same rules as the paste import that passed Codex QA (judge), on the same staging fields.
    const cand = { id, title: item.title, type: item.type, date: item.date, status: base.evidenceStatus, group: item.group, groupUrl: item.groupUrl, venue: item.venue,
      district: item.district, meetTime: item.meetTime, startTime: item.startTime, distances: item.distances, price: item.price,
      eventStatus: "scheduled", endDate: null, evidence: base.evidence.map((x) => ({ ...x, sourceType: x.sourceType === "secondary" ? "secondary" : "primary" })) };
    const j = judge(cand, now);
    if (j.decision !== "READY") return { ...base, decision: j.decision === "INVALID" ? "INVALID" : j.decision };
    const { scout, checked, ...facts } = j.content;
    return { ...base, date: facts.date, eventStatus, facts, primaryUrl: primary.url };
  }
  // race
  let facts;
  try {
    facts = cat.cleanContent({ type: "race", title: item.title, organizer: item.organizer, raceType: RACE_KINDS[item.raceType] || "", date: item.date,
      endDate: item.endDate, startTime: item.startTime, distances: item.distances, distanceBasis: item.distanceBasis, place: item.venue, area: item.district,
      province: item.province, registrationUrl: item.registrationUrl, registrationStatus: item.registrationStatus, registrationDeadline: item.registrationDeadline,
      priceNote: item.priceNote, eventStatus, previousDate: item.previousDate, note: "" });
  } catch (e) { if (e instanceof cat.EventInputError) return { ...base, decision: "INVALID", detail: e.message }; throw e; }
  delete facts.checked;
  // The poster and its credit are the owner's (added in /admin after the race owner agrees), never Scout's facts.
  delete facts.posterCredit; delete facts.posterOk;
  if (isAggregator(facts.registrationUrl)) return { ...base, decision: "NO_PRIMARY" };
  return { ...base, date: facts.date, eventStatus, facts, primaryUrl: facts.registrationUrl };
}

async function existing(db) {
  const { results } = await db.prepare("SELECT id,slug,status,content,updated_at,poster_key FROM events").all();
  return results.map((r) => { let c = {}; try { c = JSON.parse(r.content); } catch { /* skip */ } return { id: r.id, slug: r.slug, status: r.status, updatedAt: r.updated_at, hasPoster: !!r.poster_key, c }; });
}
const typeFor = (kind) => (kind === "race" ? "race" : "other");
const kindOf = (c) => (c?.scout?.kind || (c?.type === "race" ? "race" : "club_run"));
const sourceUrlOf = (c) => (c?.type === "race" ? c.registrationUrl : c?.sourceUrl);
const slugOf = (r) => (r.kind === "race" ? "race-" + mark(r.id) : slugFor({ id: r.id, date: r.date }));
// What Scout said last time, as the website would show it. Club runs keep the announced status beside the facts.
const factsOf = (r) => (r.kind === "club_run" ? { ...r.facts, _eventStatus: r.eventStatus } : r.facts);

/**
 * Run one batch. dryRun: decide only (nothing is written). Returns { batchId, results:[{kind,id,status,reason?,eventId?}] }.
 * status: created | changed | cancelled | unchanged | held | rejected.
 */
export async function runIntake(db, body, { actor = "intake", now = Date.now(), dryRun = false, via = "api", media = null, fetchImpl, withFeed = true } = {}) {
  const { batchId, items } = parseEnvelope(body, now);
  // A batch of articles only never reads the events table (GPT review, 1 Jan 2027, P2: the live writer path).
  const rows = items.some((it) => it?.kind !== "article") ? await existing(db) : [];
  const t = new Date(now).toISOString(), today = thaiToday(now);
  const keyCount = new Map();
  for (const it of items) { const k = it && typeof it.id === "string" ? it.kind + "|" + it.id : null; if (k) keyCount.set(k, (keyCount.get(k) || 0) + 1); }
  let waiting = rows.filter((r) => r.status === "draft" && r.c?.scout?.candidateId).length;
  const results = [];
  for (const it of items) {
    const key = it && typeof it.id === "string" ? it.kind + "|" + it.id : null;
    if (key && keyCount.get(key) > 1) { results.push({ kind: it.kind, id: it.id, status: "held", reason: "REPEATED_ID" }); continue; }
    if (it?.kind === "article") { results.push(await journal.intakeArticle(db, it, { batchId, now, dryRun, media, actor, ...(fetchImpl ? { fetchImpl } : {}) })); continue; }
    const r = readItem(it, now);
    const out = (status, reason, extra) => results.push({ kind: r.kind, id: r.id, status, ...(reason ? { reason, message: REASONS[reason] || r.detail || REASONS.INVALID } : {}), ...extra });
    if (r.decision === "INVALID") { out("rejected", "INVALID", r.detail ? { message: r.detail } : undefined); continue; }
    const mine = rows.find((x) => x.c?.scout?.candidateId === r.id && kindOf(x.c) === r.kind && x.c?.type === typeFor(r.kind));
    if (r.decision) {
      // Review P2 (30 Dec 2026): two first-hand pages disagree. Keep it for the owner to look at in the inbox.
      if (r.decision === "CONFLICT" && !dryRun) await holdConflict(db, it, r, batchId, t);
      out("held", r.decision); continue;
    }
    if (!dryRun) await clearHeld(db, r.kind, r.id);
    const facts = factsOf(r);
    if (mine) {
      const sc = mine.c.scout || {};
      if (same(facts, sc.facts) || (sc.pending && same(facts, sc.pending.facts)) || sc.dismissed === canon(scoutFacts(facts)) || sc.dismissed === canon(facts)) {
        // Nothing new. Review P1 (30 Dec 2026): only the record that matches is touched. Approved evidence (what the website
        // shows) changes only when the owner applies; a resent pending batch refreshes the pending record and nothing else.
        if (!dryRun) await refresh(db, mine, r, batchId, t, same(facts, sc.facts) ? "approved" : sc.pending && same(facts, sc.pending.facts) ? "pending" : "dismissed");
        out("unchanged", undefined, { eventId: mine.id }); continue;
      }
      await recordPending(db, mine, facts, r, batchId, t, dryRun, via);
      const off = r.kind === "race" ? facts.eventStatus !== "scheduled" && facts.eventStatus !== sc.facts?.eventStatus
        : facts._eventStatus !== "scheduled" && facts._eventStatus !== sc.facts?._eventStatus;
      out(off ? "cancelled" : "changed", undefined, { eventId: mine.id }); continue;
    }
    if (r.eventStatus === "cancelled") { out("held", "CANCELLED_NEW"); continue; }
    if (Date.parse(cat.showUntil(r.facts)) <= now || r.date < today) { out("held", "PAST"); continue; }
    const twin = rows.find((x) => x.c?.type === typeFor(r.kind) && x.c?.date === r.date && ((sourceUrlOf(x.c) && sourceUrlOf(x.c) === r.primaryUrl) || norm(x.c?.title) === norm(r.facts.title)));
    if (twin) { out("held", "POSSIBLE_DUPLICATE", { eventId: twin.id }); continue; }
    if (waiting >= PENDING_SCOUT_MAX) { out("held", "QUEUE_FULL"); continue; }
    if (dryRun) { out("created"); waiting++; continue; }
    const content = { ...r.facts, checked: today, scout: { kind: r.kind, candidateId: r.id, evidenceStatus: r.evidenceStatus, evidence: r.evidence,
      primaryUrl: r.primaryUrl, checkedAt: r.checkedAt, facts, receipt: batchId, importedAt: t, via } };
    const row = await db.prepare(`INSERT INTO events(slug,status,registration_open,starts_at,content,capacity,created_at,updated_at,updated_by)
      SELECT ?1,'draft',0,?2,?3,NULL,?4,?4,?5
      WHERE NOT EXISTS (SELECT 1 FROM events WHERE slug=?1 OR (json_extract(content,'$.scout.candidateId')=?6 AND json_extract(content,'$.type')=?8))
        AND (SELECT COUNT(*) FROM events WHERE status='draft' AND json_extract(content,'$.scout.candidateId') IS NOT NULL) < ?7
      RETURNING id`).bind(slugOf(r), cat.startsAt(content), JSON.stringify(content), t, actor, r.id, PENDING_SCOUT_MAX, typeFor(r.kind)).first();
    if (row) { waiting++; rows.push({ id: row.id, slug: slugOf(r), status: "draft", c: content }); out("created", undefined, { eventId: row.id }); }
    else out("unchanged");
  }
  // withFeed false (the live writer's push): the reply carries no ideas or article list; those are read only by a
  // run started by hand (?feed=1). GPT review, 1 Jan 2027, P1.
  return { batchId, results, ...(dryRun || !withFeed ? {} : await writerFeedAll(db)) };
}

// Held conflicts (table intake_held, events migration 0012). Where the table is not there yet (production before its
// migration), nothing is kept and nothing breaks: the batch reply still says "held".
async function holdConflict(db, it, r, batchId, t) {
  const item = JSON.stringify({ title: r.title, date: typeof it.date === "string" ? it.date.slice(0, 10) : null, evidence: r.evidence, checkedAt: r.checkedAt,
    note: str(it.conflictNote ?? it.note, 500) });
  const fp = mark(item);
  try {
    await db.prepare(`INSERT INTO intake_held(kind,candidate_id,reason,title,date,item,fingerprint,receipt,received_at) VALUES (?1,?2,'CONFLICT',?3,?4,?5,?6,?7,?8)
      ON CONFLICT(kind,candidate_id,reason) DO UPDATE SET title=?3, date=?4, item=?5, receipt=?7, received_at=?8,
        dismissed_at=CASE WHEN fingerprint=?6 THEN dismissed_at ELSE NULL END, fingerprint=?6`)
      .bind(r.kind, r.id, r.title, typeof it.date === "string" ? it.date.slice(0, 10) : null, item, fp, batchId, t).run();
  } catch { /* table not there: keep going */ }
}
async function clearHeld(db, kind, id) {
  try { await db.prepare("DELETE FROM intake_held WHERE kind=?1 AND candidate_id=?2").bind(kind, id).run(); } catch { /* table not there */ }
}
export async function heldItems(db) {
  try {
    const { results } = await db.prepare("SELECT kind,candidate_id,reason,title,date,item,received_at FROM intake_held WHERE dismissed_at IS NULL ORDER BY date, candidate_id LIMIT 50").all();
    return results.map((h) => { let x = {}; try { x = JSON.parse(h.item); } catch { /* shown without detail */ }
      return { id: "held:" + h.kind + ":" + h.candidate_id, held: true, kind: h.kind, candidateId: h.candidate_id, reason: h.reason, type: h.kind === "race" ? "race" : "other",
        title: h.title || h.candidate_id, date: h.date, evidence: Array.isArray(x.evidence) ? x.evidence : [], checkedAt: x.checkedAt || null, note: x.note || "", receivedAt: h.received_at }; });
  } catch { return []; }
}
/** Owner looked at a held conflict and does not want it: it stays out of the inbox until Scout sends something different. */
export async function dismissHeld(db, kind, id, now = Date.now()) {
  if (!["race", "club_run"].includes(kind) || typeof id !== "string" || !ID.test(id)) throw new cat.EventInputError("ไม่พบรายการนี้");
  const res = await db.prepare("UPDATE intake_held SET dismissed_at=?3 WHERE kind=?1 AND candidate_id=?2 AND dismissed_at IS NULL").bind(kind, id, new Date(now).toISOString()).run();
  if (!res.meta?.changes) throw new cat.EventInputError("ไม่พบรายการนี้");
  return { dismissed: true };
}

async function write(db, mine, scout, t) {
  const content = { ...mine.c, scout };
  await db.prepare("UPDATE events SET content=?2, updated_at=?3 WHERE id=?1 AND updated_at=?4").bind(mine.id, JSON.stringify(content), t, mine.updatedAt).run();
  mine.c = content; mine.updatedAt = t;
}
async function refresh(db, mine, r, batchId, t, which) {
  const { pending, ...sc } = mine.c.scout;
  const seen = { lastSeen: { checkedAt: r.checkedAt, receipt: batchId, at: t } };
  if (which === "pending") return write(db, mine, { ...sc, ...seen, pending: { ...pending, checkedAt: r.checkedAt, evidence: r.evidence, evidenceStatus: r.evidenceStatus, receipt: batchId } }, t);
  if (which === "dismissed") return write(db, mine, { ...sc, ...(pending ? { pending } : {}), ...seen }, t);
  // Same facts as approved: Scout has taken a pending change back, so that change goes. The approved evidence stays as
  // the owner approved it; only its "checked" time moves, and only when the same first-hand page was read again.
  const firstHand = (ev) => (ev || []).filter((x) => x.sourceType !== "secondary").map((x) => x.url).sort().join(" ");
  const again = firstHand(r.evidence) === firstHand(sc.evidence) && r.checkedAt && (!sc.checkedAt || r.checkedAt > sc.checkedAt);
  return write(db, mine, { ...sc, ...seen, ...(again ? { checkedAt: r.checkedAt } : {}) }, t);
}
async function recordPending(db, mine, facts, r, batchId, t, dryRun, via) {
  if (dryRun) return;
  await write(db, mine, { ...mine.c.scout, pending: { facts, checkedAt: r.checkedAt, evidence: r.evidence, evidenceStatus: r.evidenceStatus, receipt: batchId, receivedAt: t, via } }, t);
}

/** Fields that would change if the owner applied the pending facts, and fields the owner edited (kept as they are). */
export function pendingDiff(c) {
  const sc = c?.scout, p = sc?.pending;
  if (!p) return null;
  const changes = [], kept = [];
  for (const k of new Set([...Object.keys(p.facts), ...Object.keys(sc.facts || {})])) {
    if (OWNER_ONLY.includes(k)) continue;
    if (same(p.facts[k], sc.facts?.[k])) continue;
    const now = k === "_eventStatus" ? sc.facts?._eventStatus : c[k];
    const ownerEdited = k !== "_eventStatus" && !same(c[k], sc.facts?.[k]);
    (ownerEdited ? kept : changes).push({ field: k, now: now ?? null, scout: p.facts[k] ?? null });
  }
  return { changes, kept, checkedAt: p.checkedAt, evidence: p.evidence };
}

/** Owner applies Scout's pending facts. Owner-edited fields stay. A club run announced as cancelled leaves the website. */
export async function applyPending(db, actor, id, now = Date.now()) {
  const row = await db.prepare("SELECT id,status,content,updated_at FROM events WHERE id=?1").bind(id).first();
  if (!row) throw new cat.EventInputError("ไม่พบงานนี้");
  const c = JSON.parse(row.content), d = pendingDiff(c);
  if (!d) throw new cat.EventInputError("งานนี้ไม่มีข้อมูลใหม่รออยู่");
  const next = { ...c };
  for (const ch of d.changes) if (ch.field !== "_eventStatus") next[ch.field] = ch.scout;
  if (next.type === "race" && next.eventStatus === "postponed" && !next.previousDate && c.date !== next.date) next.previousDate = c.date;
  const { scout, checked, submission, after, ...raw } = next;
  const content = { ...cat.cleanContent(raw), checked: thaiToday(now) };
  const p = c.scout.pending;
  content.scout = { ...c.scout, facts: p.facts, checkedAt: p.checkedAt, evidence: p.evidence, evidenceStatus: p.evidenceStatus, receipt: p.receipt, appliedAt: new Date(now).toISOString() };
  delete content.scout.pending; delete content.scout.dismissed;
  if (after) content.after = after;
  if (submission) content.submission = submission;
  const clubOff = c.type === "other" && ["cancelled", "postponed"].includes(p.facts._eventStatus);
  const status = clubOff ? "archived" : row.status;
  const t = new Date(now).toISOString();
  const res = await db.prepare("UPDATE events SET content=?2, starts_at=?3, status=?4, registration_open=CASE WHEN ?4='published' THEN registration_open ELSE 0 END, updated_at=?5, updated_by=?6 WHERE id=?1 AND updated_at=?7")
    .bind(id, JSON.stringify(content), cat.startsAt(content), status, t, actor || null, row.updated_at).run();
  if (!res.meta?.changes) throw new cat.EventInputError("งานนี้เพิ่งถูกแก้ ลองเปิดใหม่อีกครั้ง");
  return { id, status, changed: d.changes.map((x) => x.field), kept: d.kept.map((x) => x.field) };
}

/** Owner skips Scout's pending facts; the same facts sent again stay quiet. */
export async function dismissPending(db, actor, id, now = Date.now()) {
  const row = await db.prepare("SELECT id,content,updated_at FROM events WHERE id=?1").bind(id).first();
  if (!row) throw new cat.EventInputError("ไม่พบงานนี้");
  const c = JSON.parse(row.content);
  if (!c.scout?.pending) throw new cat.EventInputError("งานนี้ไม่มีข้อมูลใหม่รออยู่");
  const { pending, ...sc } = c.scout;
  const content = { ...c, scout: { ...sc, dismissed: canon(scoutFacts(pending.facts)) } };
  const t = new Date(now).toISOString();
  const res = await db.prepare("UPDATE events SET content=?2, updated_at=?3, updated_by=?4 WHERE id=?1 AND updated_at=?5").bind(id, JSON.stringify(content), t, actor || null, row.updated_at).run();
  if (!res.meta?.changes) throw new cat.EventInputError("งานนี้เพิ่งถูกแก้ ลองเปิดใหม่อีกครั้ง");
  return { id };
}

/** The review inbox: drafts from Scout or from the public form, and published items with news from Scout. */
const inboxContent = (c) => { const { scout, submission, after, ...rest } = c || {}; return rest; };
export async function inbox(db) {
  const rows = await existing(db);
  return rows.filter((r) => (r.status === "draft" && (r.c?.scout || r.c?.submission)) || r.c?.scout?.pending)
    .map((r) => ({ id: r.id, slug: r.slug, status: r.status, type: cat.typeOf(r.c), title: r.c.title, date: r.c.date,
      from: r.c.scout ? "scout" : "form", rev: r.updatedAt, change: pendingDiff(r.c), checkedAt: r.c.scout?.pending?.checkedAt || r.c.scout?.checkedAt || null,
      evidence: r.c.scout?.pending?.evidence || r.c.scout?.evidence || [], evidenceStatus: r.c.scout?.evidenceStatus || null,
      // The card's facts, and the whole content for the race editor on the inbox page (owner only). Scout's own notes
      // and the sender's contact stay out: the inbox shows evidence above, and contact is in the Event Manager.
      content: inboxContent(r.c), hasPoster: r.hasPoster }))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .concat(await heldItems(db));
}

/** Read only: every article and where it stands (with the owner's note on one sent back), and the owner's ideas not written yet. */
export async function writerFeedAll(db) { return { journal: await journal.writerFeed(db), ideas: await journal.writerIdeas(db) }; }
