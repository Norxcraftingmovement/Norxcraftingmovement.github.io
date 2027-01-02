// [Claude] Private management link for a run sent in from the public form (Poster Studio handover from ลูน่า; design and
// Home Terrain pictures approved by แมน on 2 Jan 2027). No account: whoever sent the run gets one secret link.
//
//   POST /api/events/manage        JSON { action, ... }  with the secret in the header  Authorization: Bearer <secret>
//     view    the run as its sender may see it: status, facts, saved poster design, public link once approved
//     edit    { facts, rev }        change the facts. A run already on the website goes back for review at once.
//     design  { design, rev }       keep the sender's own poster settings (never changes the poster on the website)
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

const PATH = "/api/events/manage";
export const LINK_DAYS_AFTER = 30;
const SECRET = /^[A-Za-z0-9_-]{43}$/;
const PROD = "https://norxcraftingmovement.com";
const HEADERS = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow" };
const json = (b, s = 200) => Response.json(b, { status: s, headers: HEADERS });
const isoNow = (now) => new Date(now).toISOString();

// ---------- the secret ----------
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const newSecret = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
export async function sha256(s) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}
/** The address the sender keeps. The secret sits after "#", which browsers never send to a server. */
export const manageUrl = (origin, secret) => origin + "/events/manage/#k=" + secret;
const expiresFor = (content) => new Date(Date.parse(cat.showUntil(content)) + LINK_DAYS_AFTER * 86400e3).toISOString();

/** A new link for a run. Every older link of the same run stops working (lost link: NORX issues a new one). */
export async function issueLink(db, eventId, content, now = Date.now()) {
  const secret = newSecret(), t = isoNow(now);
  await db.prepare("UPDATE event_manage_links SET revoked_at=?2 WHERE event_id=?1 AND revoked_at IS NULL").bind(eventId, t).run();
  await db.prepare("INSERT INTO event_manage_links(token_hash,event_id,created_at,expires_at) VALUES (?1,?2,?3,?4)")
    .bind(await sha256(secret), eventId, t, expiresFor(content)).run();
  return secret;
}
/** Stop every link of a run (used by NORX when a link leaked and no new one is wanted). */
export async function revokeLinks(db, eventId, now = Date.now()) {
  await db.prepare("UPDATE event_manage_links SET revoked_at=?2 WHERE event_id=?1 AND revoked_at IS NULL").bind(eventId, isoNow(now)).run();
}
/** The run a secret opens, or an error code. The secret is compared by its hash, in the database. */
export async function openLink(db, secret, now = Date.now()) {
  if (typeof secret !== "string" || !SECRET.test(secret)) return { error: "LINK" };
  const row = await db.prepare(`SELECT l.event_id,l.expires_at,l.revoked_at,e.id,e.slug,e.status,e.poster_key,e.content,e.updated_at
    FROM event_manage_links l JOIN events e ON e.id=l.event_id WHERE l.token_hash=?1`).bind(await sha256(secret)).first();
  if (!row) return { error: "LINK" };
  if (row.revoked_at) return { error: "REVOKED" };
  if (Date.parse(row.expires_at) <= now) return { error: "EXPIRED" };
  const content = JSON.parse(row.content);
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
  return { state, facts, design: s.design || null, note: s.review?.note || "", rev: ev.rev, hasPhoto: !!s.photoKey, hasPoster: !!ev.posterKey,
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

/** Save a change only if nobody else changed the run since the sender loaded it (rev = updated_at they saw). */
async function save(db, ev, content, status, now) {
  const r = await db.prepare("UPDATE events SET content=?2,starts_at=?3,status=?4,registration_open=0,updated_at=?5,updated_by='sender' WHERE id=?1 AND updated_at=?6")
    .bind(ev.id, JSON.stringify(content), cat.startsAt(content), status, isoNow(now), ev.rev).run();
  return (r?.meta?.changes ?? 0) === 1;
}
export async function ownerEdit(db, ev, facts, now = Date.now()) {
  const state = ownerState(ev);
  if (["cancelled", "closed"].includes(state)) throw new cat.EventInputError("นัดนี้ปิดแล้ว แก้ไม่ได้");
  const clean = cleanOwnerFacts(facts);
  if (Date.parse(cat.showUntil(clean)) <= now) throw new cat.EventInputError("วันที่ของนัดผ่านไปแล้ว");
  if (sameFacts(clean, ev.content)) return { changed: false };
  // Keep what NORX added (checked day, join note, club page, end time, fee note). The sender's facts replace theirs.
  const content = { ...ev.content, ...clean, submission: { ...ev.content.submission } };
  const sub = content.submission;
  delete sub.review; // a returned or rejected run goes back to the queue once the sender changes it
  let status = ev.status;
  // Handover: a change to a run already on the website needs a new check, and old details must not stay up as if
  // confirmed. So it leaves the website at once (status back to draft) and waits in the queue marked as a change.
  if (ev.status === "published") { status = "draft"; sub.revision = isoNow(now); }
  sub.editedAt = isoNow(now);
  return { changed: await save(db, ev, content, status, now) || null };
}
export async function ownerDesign(db, ev, design, now = Date.now()) {
  const content = { ...ev.content, submission: { ...ev.content.submission, design: cleanDesign(design) } };
  return save(db, ev, content, ev.status, now);
}
export async function ownerCancel(db, ev, now = Date.now()) {
  if (ownerState(ev) === "cancelled") return true;
  if (ev.status === "archived") throw new cat.EventInputError("นัดนี้ปิดแล้ว");
  // Off the website at once (archived), and marked so NORX sees who called it off and when.
  const content = { ...ev.content, submission: { ...ev.content.submission, cancelledAt: isoNow(now) } };
  return save(db, ev, content, "archived", now);
}

// ---------- the route ----------
async function readJson(request) {
  if (Number(request.headers.get("content-length")) > 8192) return null;
  const t = await request.text(); if (t.length > 8192) return null;
  try { const b = JSON.parse(t); return b && typeof b === "object" && !Array.isArray(b) ? b : null; } catch { return null; }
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
    const body = await readJson(request);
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
        const r = await ownerEdit(env.EVENTS_DB, ev, body.facts, now);
        if (r.changed === null) return stale();
        return fresh();
      }
      case "design": {
        if (body.rev !== ev.rev) return stale();
        if (!(await ownerDesign(env.EVENTS_DB, ev, body.design, now))) return stale();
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
