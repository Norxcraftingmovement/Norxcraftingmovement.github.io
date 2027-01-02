// [Claude] Private management link for a run sent in from the public form (Poster Studio handover from ลูน่า; design and
// Home Terrain pictures approved by แมน on 2 Jan 2027). No account: whoever sent the run gets one secret link.
//
//   POST /api/events/manage        JSON { action, ... }  with the secret in the header  Authorization: Bearer <secret>
//     view    the run as its sender may see it: status, facts, saved poster design, public link once approved
//     edit    { facts, rev }        change the facts. A run already on the website goes back for review at once.
//                                   Sent as multipart (field data = the JSON) it may carry "poster": the same Poster
//                                   Studio look drawn again with the new facts (Luna review 2 Jan 2027, item 1).
//     design  { design, rev }       keep the sender's own poster settings (never changes the poster on the website).
//                                   As multipart it may carry "photo": a new background picture of their own, kept
//                                   private so the same look opens on another device (Luna review, item 5).
//     cancel  { rev }               the sender calls the run off: it leaves the website at once and NORX sees it
//     photo                         the sender's own background photo, if one was sent (private, never public)
//
// How the secret is kept (handover, "Integration constraints"):
// - 32 random bytes from crypto.getRandomValues, written as base64url. The link puts it after "#", so the browser never
//   sends it to the server in the address, in logs or as a referrer; the page sends it in the Authorization header.
// - Only its SHA-256 is stored (table event_manage_links, migration 0017). A link works for one run only, grants nothing
//   in /admin, ends 30 days after the run's day, and stops working when NORX issues a new one (lost link).
// - Same site only, POST only, no-store answers, the sign-up rate limiter per IP on the real site.
// Writes happen only on the real site or in local test mode (writeMode), the same rule as the send form.
import * as cat from "./event-catalog.mjs";
import { writeMode } from "./event-public.mjs";
import { shareKey } from "./event-share-image.mjs";
import { MAX_PICTURE, readLimited, readPictures } from "./event-picture.mjs";

const PATH = "/api/events/manage";
const SECRET = /^[A-Za-z0-9_-]{43}$/;
const PROD = "https://norxcraftingmovement.com";
const HEADERS = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow" };
const json = (b, s = 200) => Response.json(b, { status: s, headers: HEADERS });
const isoNow = (now) => new Date(now).toISOString();

// ---------- the secret (shared with the admin side: src/event-manage-link.mjs) ----------
export { newSecret, sha256, manageUrl, issueLink, retryLink, revokeLinks, linkEnds, LINK_DAYS_AFTER } from "./event-manage-link.mjs";
import { sha256, linkEnds, expiresFor, runBatch } from "./event-manage-link.mjs";
/** The run a secret opens, or an error code. The secret is compared by its hash, in the database. */
export async function openLink(db, secret, now = Date.now()) {
  if (typeof secret !== "string" || !SECRET.test(secret)) return { error: "LINK" };
  const row = await db.prepare(`SELECT l.event_id,l.expires_at,l.revoked_at,e.id,e.slug,e.status,e.poster_key,e.content,e.updated_at
    FROM event_manage_links l JOIN events e ON e.id=l.event_id WHERE l.token_hash=?1`).bind(await sha256(secret)).first();
  if (!row) return { error: "LINK" };
  if (row.revoked_at) return { error: "REVOKED" };
  const content = JSON.parse(row.content);
  // 30 days after the run's current date, so a run moved to a later day keeps its link (Luna review, item 4).
  if (linkEnds(content, row.expires_at) <= now) return { error: "EXPIRED" };
  if (!content?.submission) return { error: "LINK" }; // only runs sent in from the form have a sender
  return { ev: { id: row.id, slug: row.slug, status: row.status, posterKey: row.poster_key, content, rev: row.updated_at } };
}

// ---------- the poster design the sender picked (no private data; handover "Persist versioned design settings") ----------
// Same names as events/poster-studio/renderer.mjs (a test checks they match). The server never draws; it only keeps them.
export const DESIGN = Object.freeze({
  theme: ["minimal", "editorial", "grid", "date", "notes", "split", "frame", "stamp"],
  format: ["post", "story", "overlay"],
  background: ["auto", "paper", "ink", "terrain", "motion", "grid"],
  palette: ["auto", "paper", "ink", "stone", "white", "ember", "forest", "moss", "clay", "sand", "sky", "navy", "plum", "lemon"],
  textColor: ["auto", "white", "black", "ember", "lime", "ice", "sand", "clay"],
  font: ["auto", "grotesk", "condensed", "speed", "pixel", "mono", "editorial", "space"],
  ink: ["white", "black"],
  presetId: ["", "road-morning", "river", "rice-field", "motion", "forest", "ridge", "tea", "red-earth"],
  photoKind: ["none", "preset", "upload"],
});
/** Clean design settings, or null when none were given. Unknown names fall back to the default; nothing else is kept. */
export function cleanDesign(raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) throw new cat.EventInputError("ข้อมูลดีไซน์โปสเตอร์ไม่ถูกต้อง");
  const d = { v: 1 };
  for (const [k, list] of Object.entries(DESIGN)) d[k] = list.includes(raw[k]) ? raw[k] : list[0];
  const f = Number(raw.focus);
  d.focus = Number.isFinite(f) ? Math.round(Math.min(1, Math.max(0, f)) * 100) / 100 : 0.5;
  if (d.photoKind === "preset" && !d.presetId) d.photoKind = "none";
  if (d.photoKind !== "preset") d.presetId = "";
  return d;
}

// ---------- what the sender sees ----------
/** pending | returned | rejected | revision | approved | cancelled | closed */
export function ownerState(ev) {
  const s = ev.content.submission || {};
  if (s.cancelledAt) return "cancelled";
  if (ev.status === "published") return "approved";
  if (ev.status === "archived") return "closed";
  if (s.review?.state === "returned" || s.review?.state === "rejected") return s.review.state;
  return s.revision ? "revision" : "pending";
}
export const OWNER_FACTS = ["title", "organizer", "date", "startTime", "distanceKm", "kind", "place", "area", "sourceUrl"];
function ownerView(ev, origin) {
  const c = ev.content, s = c.submission, state = ownerState(ev);
  const facts = {}; for (const k of OWNER_FACTS) facts[k] = c[k] ?? (k === "distanceKm" ? null : "");
  return { state, facts, design: s.design || null, note: ["returned", "rejected"].includes(state) ? s.review?.note || "" : "", rev: ev.rev, hasPhoto: !!s.photoKey, hasPoster: !!ev.posterKey,
    posterFrom: ev.posterKey ? s.posterFrom || "studio" : null, posterHidden: !ev.posterKey && !!s.posterHidden,
    // The public address exists only while NORX shows the run: before that, or after a change or a cancel, there is none.
    publicUrl: state === "approved" ? origin + "/events/c/" + ev.slug + "/" : null, sentAt: s.at || null };
}

// ---------- changes by the sender ----------
/** Facts the sender may change, cleaned by the same rules as the send form (catalog cleanContent, type "other"). */
export function cleanOwnerFacts(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new cat.EventInputError("ข้อมูลนัดไม่ถูกต้อง");
  if (!body.place || !String(body.place).trim()) throw new cat.EventInputError("ใส่จุดนัดพบ");
  if (!body.startTime) throw new cat.EventInputError("ใส่เวลาเริ่ม");
  return cat.cleanContent({ type: "other", source: body.sourceUrl ? "post" : "chat", title: body.title, organizer: body.organizer, sourceUrl: body.sourceUrl || "",
    kind: body.kind === "trail" || body.kind === "road" ? body.kind : "", date: body.date, startTime: body.startTime,
    distanceKm: body.distanceKm === "" ? null : body.distanceKm, place: body.place, area: body.area || "" });
}
const sameFacts = (a, b) => OWNER_FACTS.every((k) => (a[k] ?? null) === (b[k] ?? null)) && (a.source || "post") === (b.source || "post");
/** Facts printed on the poster and the link picture. A change to any of them makes the old artwork wrong. */
export const POSTER_FACTS = OWNER_FACTS.filter((k) => k !== "sourceUrl");
const posterFactsChanged = (a, b) => POSTER_FACTS.some((k) => (a[k] ?? null) !== (b[k] ?? null));

/** Save a change only if nobody else changed the run since the sender loaded it (rev = updated_at they saw).
 *  posterKey (optional, may be null) replaces poster_key in the same statement. The run's working link follows the new
 *  date in the same transaction, so the stored end never lags behind the run (Luna review, item 4). */
async function save(db, ev, content, status, now, { posterKey } = {}) {
  const t = isoNow(now), setPoster = posterKey !== undefined;
  const upd = db.prepare(`UPDATE events SET content=?2,starts_at=?3,status=?4,registration_open=0,updated_at=?5,updated_by='sender'${setPoster ? ",poster_key=?7" : ""}
    WHERE id=?1 AND updated_at=?6`).bind(ev.id, JSON.stringify(content), cat.startsAt(content), status, t, ev.rev, ...(setPoster ? [posterKey] : []));
  const link = db.prepare(`UPDATE event_manage_links SET expires_at=?2 WHERE event_id=?1 AND revoked_at IS NULL
    AND EXISTS (SELECT 1 FROM events WHERE id=?1 AND updated_at=?3 AND updated_by='sender')`).bind(ev.id, expiresFor(content), t);
  const out = await runBatch(db, [upd, link]);
  return (out?.[0]?.meta?.changes ?? 0) === 1;
}
/** putPoster(): uploads the sender's redrawn poster and returns its key (called only when the poster's facts changed). */
export async function ownerEdit(db, ev, facts, now = Date.now(), { putPoster = null } = {}) {
  const state = ownerState(ev);
  if (["cancelled", "closed"].includes(state)) throw new cat.EventInputError("นัดนี้ปิดแล้ว แก้ไม่ได้");
  const clean = cleanOwnerFacts(facts);
  if (Date.parse(cat.showUntil(clean)) <= now) throw new cat.EventInputError("วันที่ของนัดผ่านไปแล้ว");
  if (sameFacts(clean, ev.content)) return { changed: false };
  // Keep what NORX added (checked day, join note, club page, end time, fee note). Only the facts the sender can edit
  // (and where they came from) replace NORX's: the cleaned form also carries empty club page, end time, join note,
  // fee and note, which must not erase what NORX filled in (Codex review on #149).
  const content = { ...ev.content, submission: { ...ev.content.submission } };
  for (const k of [...OWNER_FACTS, "source"]) content[k] = clean[k];
  const sub = content.submission;
  delete sub.review; // a returned or rejected run goes back to the queue once the sender changes it
  let status = ev.status;
  // Handover: a change to a run already on the website needs a new check, and old details must not stay up as if
  // confirmed. So it leaves the website at once (status back to draft) and waits in the queue marked as a change.
  if (ev.status === "published") { status = "draft"; sub.revision = isoNow(now); }
  sub.editedAt = isoNow(now);
  // Luna review, item 1: the old poster shows the old date and place. When those change, the poster is either replaced by
  // the same Poster Studio look drawn with the new facts (it goes through NORX's check with the rest), or taken off the
  // run. The old link picture (1200x630, drawn from the old facts) stops being served (factsAt, and the caller deletes it).
  let posterKey, oldPoster = null, newPoster = null;
  const material = posterFactsChanged(clean, ev.content);
  if (material) {
    sub.factsAt = isoNow(now);
    if (ev.posterKey) {
      newPoster = putPoster && (sub.posterFrom || "studio") === "studio" ? await putPoster() : null;
      posterKey = newPoster; oldPoster = ev.posterKey;
      if (newPoster) { delete sub.posterHidden; sub.posterSaved = true; sub.posterFrom = "studio"; }
      else { sub.posterHidden = { key: ev.posterKey, at: isoNow(now) }; sub.posterSaved = false; }
    }
  }
  const ok = await save(db, ev, content, status, now, posterKey === undefined ? {} : { posterKey });
  return { changed: ok || null, oldPoster: ok && newPoster ? oldPoster : null, newPoster, factsChanged: material };
}
/** photoKey: a new private background picture the sender just chose (already uploaded). Returns { ok, oldPhoto }. */
export async function ownerDesign(db, ev, design, now = Date.now(), { photoKey } = {}) {
  const sub = { ...ev.content.submission, design: cleanDesign(design) };
  if (photoKey) sub.photoKey = photoKey;
  // A look that says "own photo" with no photo kept anywhere would open blank on another device (Luna review, item 5).
  if (sub.design?.photoKind === "upload" && !sub.photoKey) sub.design.photoKind = "none";
  const ok = await save(db, ev, { ...ev.content, submission: sub }, ev.status, now);
  return { ok, oldPhoto: ok && photoKey && ev.content.submission.photoKey !== photoKey ? ev.content.submission.photoKey || null : null };
}
export async function ownerCancel(db, ev, now = Date.now()) {
  if (ownerState(ev) === "cancelled") return true;
  if (ev.status === "archived") throw new cat.EventInputError("นัดนี้ปิดแล้ว");
  // Off the website at once (archived), and marked so NORX sees who called it off and when.
  const content = { ...ev.content, submission: { ...ev.content.submission, cancelledAt: isoNow(now) } };
  return save(db, ev, content, "archived", now);
}
const del = async (env, key) => { if (key && env.MEDIA_BUCKET?.delete) { try { await env.MEDIA_BUCKET.delete(key); } catch { /* left for the weekly clean-up */ } } };

// ---------- the route ----------
/** JSON body, or multipart with field "data" (the JSON) and picture files. Returns { body, pics } or null. */
async function readRequest(request) {
  const type = request.headers.get("content-type") || "";
  if (type.startsWith("multipart/form-data")) {
    const bytes = await readLimited(request, MAX_PICTURE + 32768); if (!bytes) return { tooLarge: true };
    let form; try { form = await new Response(bytes, { headers: { "Content-Type": type } }).formData(); } catch { return null; }
    let body; try { body = JSON.parse(String(form.get("data") || "")); } catch { return null; }
    if (!body || typeof body !== "object" || Array.isArray(body)) return null;
    const read = await readPictures(form, [["poster", "โปสเตอร์"], ["photo", "รูปพื้นหลัง"]]);
    return read.error ? { badPicture: read.error } : { body, pics: read.pics };
  }
  if (Number(request.headers.get("content-length")) > 8192) return null;
  const t = await request.text(); if (t.length > 8192) return null;
  try { const b = JSON.parse(t); return b && typeof b === "object" && !Array.isArray(b) ? { body: b, pics: {} } : null; } catch { return null; }
}
const MESSAGES = {
  LINK: "ลิงก์นี้ใช้ไม่ได้ ตรวจว่าคัดลอกลิงก์มาครบ หรือทักเพจ NORX เพื่อขอลิงก์ใหม่",
  REVOKED: "ลิงก์นี้ถูกเปลี่ยนแล้ว ใช้ลิงก์ล่าสุดที่ได้จาก NORX",
  EXPIRED: "ลิงก์นี้หมดอายุแล้ว (30 วันหลังวันนัด)",
};
export async function manageFetch(request, env, { now = Date.now() } = {}) {
  const url = new URL(request.url);
  if (url.pathname !== PATH) return null;
  if (request.method !== "POST") return json({ error: "METHOD" }, 405);
  const mode = writeMode(url, env);
  if (!mode) return json({ error: "PREVIEW", message: "หน้านี้เป็นหน้าทดลอง เปิดลิงก์ส่วนตัวได้ที่เว็บ norxcraftingmovement.com" }, 403);
  if (request.headers.get("Origin") !== url.origin) return json({ error: "ORIGIN" }, 403);
  const auth = request.headers.get("Authorization") || "";
  const secret = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  try {
    if (mode === "production") {
      const ip = request.headers.get("CF-Connecting-IP");
      if (!ip) return json({ error: "UNAVAILABLE" }, 503);
      const { success } = await env.REGISTRATION_LIMITER.limit({ key: "manage:" + ip });
      if (!success) return json({ error: "RATE_LIMIT", message: "เปิดถี่เกินไป รอสักครู่แล้วลองใหม่" }, 429);
    }
    const req = await readRequest(request);
    if (req?.tooLarge) return json({ error: "TOO_LARGE", message: "รูปใหญ่เกิน 4 MB" }, 413);
    if (req?.badPicture) return json({ error: "BAD_POSTER", message: "ใช้" + req.badPicture + "เป็นรูป JPG, PNG หรือ WebP ขนาดไม่เกิน 4 MB" }, 400);
    const body = req?.body, pics = req?.pics || {};
    if (!body || typeof body.action !== "string") return json({ error: "BAD_REQUEST" }, 400);
    const opened = await openLink(env.EVENTS_DB, secret, now);
    if (opened.error) return json({ error: opened.error, message: MESSAGES[opened.error] }, opened.error === "LINK" ? 404 : 410);
    const ev = opened.ev, origin = mode === "production" ? PROD : url.origin;
    const stale = () => json({ error: "STALE", message: "ข้อมูลนัดเพิ่งเปลี่ยนจากอีกเครื่อง โหลดหน้าใหม่แล้วลองอีกครั้ง" }, 409);
    const fresh = async () => { const o = await openLink(env.EVENTS_DB, secret, now); return o.ev ? json({ ok: true, run: ownerView(o.ev, origin) }) : json({ error: o.error }, 410); };
    switch (body.action) {
      case "view": return json({ ok: true, run: ownerView(ev, origin) });
      case "edit": {
        if (body.rev !== ev.rev) return stale();
        const putPoster = pics.poster && env.MEDIA_BUCKET ? async () => {
          const key = "event-system/" + ev.slug + "/poster-" + crypto.randomUUID() + "." + pics.poster.ext;
          try { await env.MEDIA_BUCKET.put(key, pics.poster.b, { httpMetadata: { contentType: pics.poster.type }, customMetadata: { purpose: "event-poster-sent" } }); return key; }
          catch { return null; } // the change still saves; the old poster is taken off instead
        } : null;
        const r = await ownerEdit(env.EVENTS_DB, ev, body.facts, now, { putPoster });
        if (r.changed === null) { await del(env, r.newPoster); return stale(); }
        if (r.changed) { await del(env, r.oldPoster); if (r.factsChanged) await del(env, shareKey(ev.slug)); }
        return fresh();
      }
      case "design": {
        if (body.rev !== ev.rev) return stale();
        let photoKey = null;
        if (pics.photo) {
          if (!env.MEDIA_BUCKET) return json({ error: "UNAVAILABLE" }, 503);
          // The sender's own picture: private (only their link fetches it), never on the website, never the public poster.
          photoKey = "event-system/" + ev.slug + "/source-" + crypto.randomUUID() + "." + pics.photo.ext;
          await env.MEDIA_BUCKET.put(photoKey, pics.photo.b, { httpMetadata: { contentType: pics.photo.type }, customMetadata: { purpose: "event-photo-private" } });
        }
        const r = await ownerDesign(env.EVENTS_DB, ev, body.design, now, { photoKey });
        if (!r.ok) { await del(env, photoKey); return stale(); }
        await del(env, r.oldPhoto);
        return fresh();
      }
      case "cancel": {
        // No rev check: calling a run off must work even from a page opened before another change.
        if (!(await ownerCancel(env.EVENTS_DB, ev, now))) return stale();
        return fresh();
      }
      case "photo": {
        const key = ev.content.submission.photoKey;
        const obj = key && env.MEDIA_BUCKET ? await env.MEDIA_BUCKET.get(key) : null;
        if (!obj) return json({ error: "NOT_FOUND" }, 404);
        return new Response(obj.body, { headers: { ...HEADERS, "Content-Type": obj.httpMetadata?.contentType || "image/jpeg", "Cache-Control": "private, no-store" } });
      }
      default: return json({ error: "BAD_REQUEST" }, 400);
    }
  } catch (e) {
    if (e instanceof cat.EventInputError) return json({ error: "INPUT", message: e.message }, 400);
    return json({ error: "UNAVAILABLE", message: "ระบบมีปัญหาชั่วคราว ลองใหม่อีกครั้ง" }, 503);
  }
}
