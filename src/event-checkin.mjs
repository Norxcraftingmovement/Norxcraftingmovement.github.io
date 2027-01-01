// Event check-in for the Orders Admin (/admin/checkin/). Works for every event in the central `events` table
// (D1 norx-events, EVENTS_DB): online sign-ups come from event_registrations, arrival ticks go to event_checkins and
// people registered at the venue to event_walkins (migration 0009, kept apart so web sign-up numbers stay true).
// Without migration 0009 the list still opens read-only and every write answers NOT_READY.
// MOVE KIDS 2026 keeps its own older check-in page and tables; this desk does not touch them.
// A give-away tick ("received the coupon") shows only when the event's content names a give-away (content.gift).
// Only what a check-in desk needs leaves the database: running number, full name, nickname and times.
// Ages, phones, emergency contacts and consent stay out of this API on purpose.
import { UserError } from "./orders-core.mjs";

const NX = /^NX-[A-HJ-NP-Z2-9]{6}$/, WK = /^WK-[A-F0-9]{12}$/, SLUG = /^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/;
const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
const json = (data, status = 200) => Response.json(data, { status, headers });
const bad = () => new UserError("ข้อมูลไม่ถูกต้อง");
const parse = (s) => { try { const v = JSON.parse(s); return v && typeof v === "object" ? v : {}; } catch { return {}; } };
const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

async function ready(db) {
  try { await db.prepare("SELECT reference FROM event_checkins LIMIT 0").all(); await db.prepare("SELECT reference FROM event_walkins LIMIT 0").all(); return true; } catch { return false; }
}

async function findEvent(db, slug) {
  if (typeof slug !== "string" || !SLUG.test(slug)) throw new UserError("ไม่พบกิจกรรมนี้");
  const row = await db.prepare("SELECT id, slug, status, starts_at, content FROM events WHERE slug=?1 AND status IN ('published','archived')").bind(slug).first();
  if (!row) throw new UserError("ไม่พบกิจกรรมนี้");
  const c = parse(row.content);
  if (c.type === "other" || c.type === "race") throw new UserError("ไม่พบกิจกรรมนี้");
  return { id: row.id, slug: row.slug, title: text(c.title, 120) || row.slug, date: text(c.date, 10) || String(row.starts_at).slice(0, 10), startsAt: row.starts_at, type: c.type === "practice" ? "practice" : "event", gift: text(c.gift, 40) || null };
}

// Counts for this screen and for the stats dashboard later. "notArrived" is everyone signed up online who has no tick
// (before the event: still to come; after it: did not come).
export function countRows(rows) {
  const online = rows.filter((r) => !r.walkin), walk = rows.filter((r) => r.walkin);
  const arrived = online.filter((r) => r.at).length, walkins = walk.filter((r) => r.at).length;
  return { registered: online.length, arrived, notArrived: online.length - arrived, walkins, present: arrived + walkins, gifts: rows.filter((r) => r.at && r.gift).length, selfCheckins: online.filter((r) => r.at && r.self).length };
}

export async function checkinRows(db, ev, extras) {
  const { results } = await db.prepare(
    "SELECT r.reference AS ref, r.payload AS payload" + (extras ? ", c.checked_in_at AS at, c.gift_at AS gift, c.checked_in_via AS via" : ", NULL AS at, NULL AS gift, NULL AS via") +
    " FROM event_registrations r" + (extras ? " LEFT JOIN event_checkins c ON c.reference=r.reference" : "") +
    " WHERE r.event_id=?1 ORDER BY r.created_at ASC, r.reference ASC LIMIT 5000",
  ).bind(ev.id).all();
  const rows = results.map((r, i) => { const p = parse(r.payload); return { no: i + 1, ref: r.ref, name: text(p.fullName, 120), nick: text(p.nickname, 60), at: r.at ?? null, gift: r.gift ?? null, self: r.via === "self", walkin: false }; });
  if (extras) {
    const w = await db.prepare("SELECT reference AS ref, full_name AS name, nickname AS nick, checked_in_at AS at, gift_at AS gift FROM event_walkins WHERE event_id=?1 ORDER BY created_at ASC, reference ASC LIMIT 5000").bind(ev.id).all();
    w.results.forEach((r, i) => rows.push({ no: i + 1, ref: r.ref, name: r.name, nick: r.nick, at: r.at ?? null, gift: r.gift ?? null, self: false, walkin: true }));
  }
  return rows;
}

// Events the desk can open: published or past (archived), newest start first, with sign-up and arrival counts.
export async function checkinEvents(env) {
  if (!env.EVENTS_DB) return json({ ok: true, connected: false, extras: false, events: [] });
  const db = env.EVENTS_DB, extras = await ready(db);
  const { results } = await db.prepare(
    "SELECT e.id, e.slug, e.status, e.starts_at, e.content, (SELECT COUNT(*) FROM event_registrations r WHERE r.event_id=e.id) AS registered" +
    (extras ? ", (SELECT COUNT(*) FROM event_registrations r JOIN event_checkins c ON c.reference=r.reference WHERE r.event_id=e.id AND c.checked_in_at IS NOT NULL) AS arrived, (SELECT COUNT(*) FROM event_walkins w WHERE w.event_id=e.id AND w.checked_in_at IS NOT NULL) AS walkins" : ", 0 AS arrived, 0 AS walkins") +
    " FROM events e WHERE e.status IN ('published','archived') ORDER BY e.starts_at DESC LIMIT 60",
  ).all();
  // A club's Community Run has no NORX sign-up or check-in (Brand Voice V1.0, 22 Dec 2026), so the desk never lists it.
  // Nor does a race from the Race Calendar (แมน, 1 Jan 2027: "พวกงานแข่งไม่ควรโผล่มาให้ผมเช็คอินนะ").
  const events = results.filter((r) => !["other", "race"].includes(parse(r.content).type)).map((r) => { const c = parse(r.content); return { slug: r.slug, title: text(c.title, 120) || r.slug, date: text(c.date, 10) || String(r.starts_at).slice(0, 10), startsAt: r.starts_at, type: c.type === "practice" ? "practice" : "event", past: r.status === "archived", registered: r.registered, arrived: r.arrived, walkins: r.walkins }; });
  return json({ ok: true, connected: true, extras, events });
}

export async function checkinList(env, slug) {
  if (!env.EVENTS_DB) return json({ ok: true, slug, title: slug, connected: false, extras: false, gift: null, stats: countRows([]), rows: [] });
  const db = env.EVENTS_DB, ev = await findEvent(db, slug), extras = await ready(db);
  const rows = await checkinRows(db, ev, extras);
  return json({ ok: true, slug: ev.slug, title: ev.title, date: ev.date, type: ev.type, connected: true, extras, gift: extras ? ev.gift : null, stats: countRows(rows), rows });
}

// keys: required; "at" (the phone's tick time, ms) may come too and is checked by tickTime.
async function body(request, keys) {
  if (request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json") throw bad();
  const t = await request.text();
  if (t.length > 1024) throw bad();
  let d; try { d = JSON.parse(t); } catch { throw bad(); }
  if (!d || typeof d !== "object" || Array.isArray(d) || Object.keys(d).filter((k) => k !== "at" || keys.includes("at")).sort().join() !== [...keys].sort().join()) throw bad();
  return d;
}
// When staff ticked, from the phone (19 Dec 2026, แมน: "บันทึกเวลาตอนติ๊กจริง"): a tick made with no signal keeps the moment
// it was made, not when signal came back. Only a believable time counts (not ahead of the server by more than 5 minutes,
// at most 2 days old); anything else, or no time at all (an older page), uses the server's time. updated_at keeps when
// the server received it. Same text form as D1 CURRENT_TIMESTAMP (UTC "YYYY-MM-DD HH:MM:SS").
export function tickTime(at, now = Date.now()) {
  const t = Number.isSafeInteger(at) && at <= now + 5 * 60e3 && at >= now - 2 * 864e5 ? Math.min(at, now) : now;
  return new Date(t).toISOString().slice(0, 19).replace("T", " ");
}
// The event for a write, or a Response that stops it.
async function writable(env, slug) {
  if (!env.EVENTS_DB) return json({ ok: false, error: "NOT_CONNECTED" }, 503);
  const ev = await findEvent(env.EVENTS_DB, slug);
  if (!(await ready(env.EVENTS_DB))) return json({ ok: false, error: "NOT_READY", message: "ยังไม่ได้เปิดใช้การเช็กอินในฐานข้อมูล" }, 503);
  return ev;
}
// A reference counts only inside its own event, so a tick can never land on another event's sign-up.
const known = async (db, ev, ref) => NX.test(ref) ? !!(await db.prepare("SELECT reference FROM event_registrations WHERE reference=?1 AND event_id=?2").bind(ref, ev.id).first())
  : WK.test(ref) ? !!(await db.prepare("SELECT reference FROM event_walkins WHERE reference=?1 AND event_id=?2").bind(ref, ev.id).first()) : false;
const state = async (db, ref) => NX.test(ref)
  ? await db.prepare("SELECT checked_in_at AS at, gift_at AS gift FROM event_checkins WHERE reference=?1").bind(ref).first()
  : await db.prepare("SELECT checked_in_at AS at, gift_at AS gift FROM event_walkins WHERE reference=?1").bind(ref).first();
const validRef = (ref) => typeof ref === "string" && (NX.test(ref) || WK.test(ref));

// { ref, arrived }. Repeating the same value is harmless (a phone that retries on a weak signal is safe); arriving again
// keeps the first time. Un-ticking arrival also clears the give-away tick, so counts never show a gift without arrival.
export async function checkinSet(request, env, slug) {
  const ev = await writable(env, slug); if (ev instanceof Response) return ev;
  const d = await body(request, ["ref", "arrived"]);
  if (typeof d.arrived !== "boolean" || !validRef(d.ref)) throw bad();
  const db = env.EVENTS_DB;
  if (!(await known(db, ev, d.ref))) return json({ ok: false, error: "NOT_FOUND", message: "ไม่พบรายชื่อนี้" }, 404);
  const v = d.arrived ? 1 : 0, when = tickTime(d.at);
  if (WK.test(d.ref)) await db.prepare("UPDATE event_walkins SET checked_in_at=CASE WHEN ?2=1 THEN COALESCE(checked_in_at,?4) ELSE NULL END, gift_at=CASE WHEN ?2=1 THEN gift_at ELSE NULL END, updated_at=CURRENT_TIMESTAMP WHERE reference=?1").bind(d.ref, v, null, when).run();
  else await db.prepare("INSERT INTO event_checkins (reference,event_id,checked_in_at,checked_in_via,updated_at) VALUES (?1,?3,CASE WHEN ?2=1 THEN ?4 ELSE NULL END,CASE WHEN ?2=1 THEN 'desk' ELSE NULL END,CURRENT_TIMESTAMP) ON CONFLICT(reference) DO UPDATE SET " +
    // a new arrival from this page is the desk's; an existing one (for example a self check-in) keeps who made it
    "checked_in_via=CASE WHEN ?2=1 THEN COALESCE(CASE WHEN event_checkins.checked_in_at IS NOT NULL THEN event_checkins.checked_in_via END,'desk') ELSE NULL END," +
    "gift_at=CASE WHEN ?2=1 THEN event_checkins.gift_at ELSE NULL END," +
    "checked_in_at=CASE WHEN ?2=1 THEN COALESCE(event_checkins.checked_in_at,?4) ELSE NULL END,updated_at=CURRENT_TIMESTAMP").bind(d.ref, v, ev.id, when).run();
  const s = await state(db, d.ref);
  return json({ ok: true, ref: d.ref, at: s?.at ?? null, gift: s?.gift ?? null });
}

// { ref, received }. Ticking the give-away also ticks arrival (nobody gets it without being there).
export async function checkinGift(request, env, slug) {
  const ev = await writable(env, slug); if (ev instanceof Response) return ev;
  if (!ev.gift) throw new UserError("กิจกรรมนี้ไม่มีของแจก");
  const d = await body(request, ["ref", "received"]);
  if (typeof d.received !== "boolean" || !validRef(d.ref)) throw bad();
  const db = env.EVENTS_DB;
  if (!(await known(db, ev, d.ref))) return json({ ok: false, error: "NOT_FOUND", message: "ไม่พบรายชื่อนี้" }, 404);
  const v = d.received ? 1 : 0, when = tickTime(d.at);
  if (WK.test(d.ref)) await db.prepare("UPDATE event_walkins SET gift_at=CASE WHEN ?2=1 THEN COALESCE(gift_at,?4) ELSE NULL END, checked_in_at=CASE WHEN ?2=1 THEN COALESCE(checked_in_at,?4) ELSE checked_in_at END, updated_at=CURRENT_TIMESTAMP WHERE reference=?1").bind(d.ref, v, null, when).run();
  else await db.prepare("INSERT INTO event_checkins (reference,event_id,checked_in_at,gift_at,checked_in_via,updated_at) VALUES (?1,?3,CASE WHEN ?2=1 THEN ?4 ELSE NULL END,CASE WHEN ?2=1 THEN ?4 ELSE NULL END,CASE WHEN ?2=1 THEN 'desk' ELSE NULL END,CURRENT_TIMESTAMP) ON CONFLICT(reference) DO UPDATE SET " +
    "gift_at=CASE WHEN ?2=1 THEN COALESCE(event_checkins.gift_at,?4) ELSE NULL END, checked_in_via=CASE WHEN ?2=1 AND event_checkins.checked_in_at IS NULL THEN 'desk' ELSE event_checkins.checked_in_via END, checked_in_at=CASE WHEN ?2=1 THEN COALESCE(event_checkins.checked_in_at,?4) ELSE event_checkins.checked_in_at END, updated_at=CURRENT_TIMESTAMP").bind(d.ref, v, ev.id, when).run();
  const s = await state(db, d.ref);
  return json({ ok: true, ref: d.ref, at: s?.at ?? null, gift: s?.gift ?? null });
}

// Register someone at the venue: { ref, name, nick, gift }. The phone makes the ref (WK- + 12 hex), so a retry after a
// weak signal never adds the same person twice. A walk-in counts as arrived at once.
export async function walkinAdd(request, env, slug) {
  const ev = await writable(env, slug); if (ev instanceof Response) return ev;
  const d = await body(request, ["ref", "name", "nick", "gift"]);
  const name = typeof d.name === "string" ? d.name.trim().replace(/\s+/g, " ") : "", nick = typeof d.nick === "string" ? d.nick.trim().replace(/\s+/g, " ") : null;
  if (typeof d.ref !== "string" || !WK.test(d.ref) || !name || name.length > 120 || nick === null || nick.length > 60 || typeof d.gift !== "boolean" || /[\u0000-\u001f<>]/.test(name + nick)) throw bad();
  const db = env.EVENTS_DB, gift = d.gift && ev.gift ? 1 : 0;
  const other = await db.prepare("SELECT event_id FROM event_walkins WHERE reference=?1").bind(d.ref).first();
  if (other && other.event_id !== ev.id) throw bad();
  await db.prepare("INSERT INTO event_walkins (reference,event_id,full_name,nickname,checked_in_at,gift_at) VALUES (?1,?5,?2,?3,?6,CASE WHEN ?4=1 THEN ?6 ELSE NULL END) ON CONFLICT(reference) DO NOTHING").bind(d.ref, name, nick, gift, ev.id, tickTime(d.at)).run();
  const s = await state(db, d.ref);
  return json({ ok: true, ref: d.ref, at: s?.at ?? null, gift: s?.gift ?? null });
}

// Take back a walk-in added by mistake: { ref }. Online sign-ups can never be removed here.
export async function walkinRemove(request, env, slug) {
  const ev = await writable(env, slug); if (ev instanceof Response) return ev;
  const d = await body(request, ["ref"]);
  if (typeof d.ref !== "string" || !WK.test(d.ref)) throw bad();
  await env.EVENTS_DB.prepare("DELETE FROM event_walkins WHERE reference=?1 AND event_id=?2").bind(d.ref, ev.id).run();
  return json({ ok: true, ref: d.ref });
}
