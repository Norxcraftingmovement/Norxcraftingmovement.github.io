// Event check-in for the Orders Admin (/admin/checkin/). Works on the real sign-up store, D1 norx-events (EVENTS_DB):
// online sign-ups come from move_kids_registrations (via the move_kids_roster view), arrival ticks go to
// move_kids_checkins (the same table the older /admin/events/ page uses, so a tick on either page shows on both).
// Extras from migration 0005: a "received the give-away" tick (gift_at) and people registered at the venue
// (move_kids_walkins, kept apart so web sign-up numbers stay true). Without that migration the page still works,
// it just hides the extras.
// Only what a check-in desk needs leaves the database: running number, full name, nickname and times.
// Ages, phones, emergency contacts and consent stay out of this API on purpose.
import { UserError } from "./orders-core.mjs";

// gift: label of the give-away handed out at check-in, or null when the event has none.
export const CHECKIN_EVENTS = { "move-kids-2026": { title: "MOVE KIDS 2026", date: "2026-12-13", gift: "คูปอง" } };
const MK = /^MK-[A-F0-9]{12}$/, WK = /^WK-[A-F0-9]{12}$/;
const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
const json = (data, status = 200) => Response.json(data, { status, headers });
const bad = () => new UserError("ข้อมูลไม่ถูกต้อง");
const event = (slug) => { const e = CHECKIN_EVENTS[slug]; if (!e) throw new UserError("ไม่พบกิจกรรมนี้"); return e; };

async function hasExtras(db) {
  try { await db.prepare("SELECT gift_at, checked_in_via FROM move_kids_checkins LIMIT 0").all(); await db.prepare("SELECT reference FROM move_kids_walkins LIMIT 0").all(); return true; } catch { return false; }
}

// Counts for this screen and for the stats dashboard later. "notArrived" is everyone signed up online who has no tick
// (before the event: still to come; after it: did not come).
export function countRows(rows) {
  const online = rows.filter((r) => !r.walkin), walk = rows.filter((r) => r.walkin);
  const arrived = online.filter((r) => r.at).length, walkins = walk.filter((r) => r.at).length;
  return { registered: online.length, arrived, notArrived: online.length - arrived, walkins, present: arrived + walkins, gifts: rows.filter((r) => r.at && r.gift).length, selfCheckins: online.filter((r) => r.at && r.self).length };
}

export async function checkinRows(env, slug) {
  event(slug);
  const db = env.EVENTS_DB, extras = await hasExtras(db);
  const { results } = await db.prepare(
    "SELECT r.reference AS ref, r.full_name AS name, r.nickname AS nick, c.checked_in_at AS at" + (extras ? ", c.gift_at AS gift, c.checked_in_via AS via" : ", NULL AS gift, NULL AS via") +
    " FROM move_kids_roster r LEFT JOIN move_kids_checkins c ON c.reference=r.reference ORDER BY r.created_at ASC, r.reference ASC LIMIT 2000",
  ).all();
  const rows = results.map((r, i) => ({ no: i + 1, ref: r.ref, name: String(r.name ?? ""), nick: String(r.nick ?? ""), at: r.at ?? null, gift: r.gift ?? null, self: r.via === "self", walkin: false }));
  if (extras) {
    const w = await db.prepare("SELECT reference AS ref, full_name AS name, nickname AS nick, checked_in_at AS at, gift_at AS gift FROM move_kids_walkins ORDER BY created_at ASC, reference ASC LIMIT 2000").all();
    w.results.forEach((r, i) => rows.push({ no: i + 1, ref: r.ref, name: r.name, nick: r.nick, at: r.at ?? null, gift: r.gift ?? null, self: false, walkin: true }));
  }
  return { extras, rows };
}

export async function checkinList(env, slug) {
  const e = event(slug);
  const base = { ok: true, slug, title: e.title, date: e.date };
  if (!env.EVENTS_DB) return json({ ...base, connected: false, extras: false, gift: null, stats: countRows([]), rows: [] });
  const { extras, rows } = await checkinRows(env, slug);
  return json({ ...base, connected: true, extras, gift: extras ? e.gift : null, stats: countRows(rows), rows });
}

async function body(request, keys) {
  if (request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json") throw bad();
  const text = await request.text();
  if (text.length > 1024) throw bad();
  let d; try { d = JSON.parse(text); } catch { throw bad(); }
  if (!d || typeof d !== "object" || Array.isArray(d) || Object.keys(d).sort().join() !== [...keys].sort().join()) throw bad();
  return d;
}
const known = async (db, ref) => MK.test(ref) ? !!(await db.prepare("SELECT reference FROM move_kids_registrations WHERE reference=?1").bind(ref).first())
  : WK.test(ref) ? !!(await db.prepare("SELECT reference FROM move_kids_walkins WHERE reference=?1").bind(ref).first()) : false;
const ready = async (env, slug, needExtras) => {
  event(slug);
  if (!env.EVENTS_DB) return json({ ok: false, error: "NOT_CONNECTED" }, 503);
  if (needExtras && !(await hasExtras(env.EVENTS_DB))) return json({ ok: false, error: "NOT_READY", message: "ยังไม่ได้เปิดใช้ส่วนนี้ในฐานข้อมูล" }, 503);
  return null;
};
const state = async (db, ref, extras) => MK.test(ref)
  ? await db.prepare("SELECT checked_in_at AS at" + (extras ? ", gift_at AS gift" : ", NULL AS gift") + " FROM move_kids_checkins WHERE reference=?1").bind(ref).first()
  : await db.prepare("SELECT checked_in_at AS at, gift_at AS gift FROM move_kids_walkins WHERE reference=?1").bind(ref).first();

// { ref, arrived }. Repeating the same value is harmless (a phone that retries on a weak signal is safe); arriving again
// keeps the first time. Un-ticking arrival also clears the give-away tick, so counts never show a gift without arrival.
export async function checkinSet(request, env, slug) {
  const stop = await ready(env, slug, false); if (stop) return stop;
  const d = await body(request, ["ref", "arrived"]);
  if (typeof d.arrived !== "boolean" || typeof d.ref !== "string" || !(MK.test(d.ref) || WK.test(d.ref))) throw bad();
  const db = env.EVENTS_DB, extras = await hasExtras(db);
  if (!(await known(db, d.ref))) return json({ ok: false, error: "NOT_FOUND", message: "ไม่พบรายชื่อนี้" }, 404);
  const v = d.arrived ? 1 : 0;
  if (WK.test(d.ref)) await db.prepare("UPDATE move_kids_walkins SET checked_in_at=CASE WHEN ?2=1 THEN COALESCE(checked_in_at,CURRENT_TIMESTAMP) ELSE NULL END, gift_at=CASE WHEN ?2=1 THEN gift_at ELSE NULL END, updated_at=CURRENT_TIMESTAMP WHERE reference=?1").bind(d.ref, v).run();
  else await db.prepare("INSERT INTO move_kids_checkins (reference,checked_in_at,updated_at) VALUES (?1,CASE WHEN ?2=1 THEN CURRENT_TIMESTAMP ELSE NULL END,CURRENT_TIMESTAMP) ON CONFLICT(reference) DO UPDATE SET " + (extras ? "checked_in_via=CASE WHEN ?2=1 AND move_kids_checkins.checked_in_at IS NOT NULL THEN move_kids_checkins.checked_in_via ELSE NULL END,gift_at=CASE WHEN ?2=1 THEN move_kids_checkins.gift_at ELSE NULL END," : "") + "checked_in_at=CASE WHEN ?2=1 THEN COALESCE(move_kids_checkins.checked_in_at,CURRENT_TIMESTAMP) ELSE NULL END,updated_at=CURRENT_TIMESTAMP").bind(d.ref, v).run();
    // a new arrival from this page is the desk's; an existing one (for example a self check-in) keeps who made it
    if (extras && v) await db.prepare("UPDATE move_kids_checkins SET checked_in_via='desk' WHERE reference=?1 AND checked_in_via IS NULL").bind(d.ref).run();
  const s = await state(db, d.ref, extras);
  return json({ ok: true, ref: d.ref, at: s?.at ?? null, gift: s?.gift ?? null });
}

// { ref, received }. Ticking the give-away also ticks arrival (nobody gets it without being there).
export async function checkinGift(request, env, slug) {
  const stop = await ready(env, slug, true); if (stop) return stop;
  if (!event(slug).gift) throw new UserError("กิจกรรมนี้ไม่มีของแจก");
  const d = await body(request, ["ref", "received"]);
  if (typeof d.received !== "boolean" || typeof d.ref !== "string" || !(MK.test(d.ref) || WK.test(d.ref))) throw bad();
  const db = env.EVENTS_DB;
  if (!(await known(db, d.ref))) return json({ ok: false, error: "NOT_FOUND", message: "ไม่พบรายชื่อนี้" }, 404);
  const v = d.received ? 1 : 0;
  if (WK.test(d.ref)) await db.prepare("UPDATE move_kids_walkins SET gift_at=CASE WHEN ?2=1 THEN COALESCE(gift_at,CURRENT_TIMESTAMP) ELSE NULL END, checked_in_at=CASE WHEN ?2=1 THEN COALESCE(checked_in_at,CURRENT_TIMESTAMP) ELSE checked_in_at END, updated_at=CURRENT_TIMESTAMP WHERE reference=?1").bind(d.ref, v).run();
  else await db.prepare("INSERT INTO move_kids_checkins (reference,checked_in_at,gift_at,checked_in_via,updated_at) VALUES (?1,CASE WHEN ?2=1 THEN CURRENT_TIMESTAMP ELSE NULL END,CASE WHEN ?2=1 THEN CURRENT_TIMESTAMP ELSE NULL END,CASE WHEN ?2=1 THEN 'desk' ELSE NULL END,CURRENT_TIMESTAMP) ON CONFLICT(reference) DO UPDATE SET gift_at=CASE WHEN ?2=1 THEN COALESCE(move_kids_checkins.gift_at,CURRENT_TIMESTAMP) ELSE NULL END, checked_in_via=CASE WHEN ?2=1 AND move_kids_checkins.checked_in_at IS NULL THEN 'desk' ELSE move_kids_checkins.checked_in_via END, checked_in_at=CASE WHEN ?2=1 THEN COALESCE(move_kids_checkins.checked_in_at,CURRENT_TIMESTAMP) ELSE move_kids_checkins.checked_in_at END, updated_at=CURRENT_TIMESTAMP").bind(d.ref, v).run();
  const s = await state(db, d.ref, true);
  return json({ ok: true, ref: d.ref, at: s?.at ?? null, gift: s?.gift ?? null });
}

// Register someone at the venue: { ref, name, nick, gift }. The phone (the device) makes the ref (WK- + 12 hex), so a retry after a
// weak signal never adds the same person twice. A walk-in counts as arrived at once.
export async function walkinAdd(request, env, slug) {
  const stop = await ready(env, slug, true); if (stop) return stop;
  const d = await body(request, ["ref", "name", "nick", "gift"]);
  const name = typeof d.name === "string" ? d.name.trim().replace(/\s+/g, " ") : "", nick = typeof d.nick === "string" ? d.nick.trim().replace(/\s+/g, " ") : null;
  if (typeof d.ref !== "string" || !WK.test(d.ref) || !name || name.length > 120 || nick === null || nick.length > 60 || typeof d.gift !== "boolean" || /[\u0000-\u001f<>]/.test(name + nick)) throw bad();
  const gift = d.gift && event(slug).gift ? 1 : 0;
  await env.EVENTS_DB.prepare("INSERT INTO move_kids_walkins (reference,full_name,nickname,checked_in_at,gift_at) VALUES (?1,?2,?3,CURRENT_TIMESTAMP,CASE WHEN ?4=1 THEN CURRENT_TIMESTAMP ELSE NULL END) ON CONFLICT(reference) DO NOTHING").bind(d.ref, name, nick, gift).run();
  const s = await state(env.EVENTS_DB, d.ref, true);
  return json({ ok: true, ref: d.ref, at: s?.at ?? null, gift: s?.gift ?? null });
}

// Take back a walk-in added by mistake: { ref }. Online sign-ups can never be removed here.
export async function walkinRemove(request, env, slug) {
  const stop = await ready(env, slug, true); if (stop) return stop;
  const d = await body(request, ["ref"]);
  if (typeof d.ref !== "string" || !WK.test(d.ref)) throw bad();
  await env.EVENTS_DB.prepare("DELETE FROM move_kids_walkins WHERE reference=?1").bind(d.ref).run();
  return json({ ok: true, ref: d.ref });
}
