// [Claude] "ส่งนัดวิ่ง": anyone may send in a Chiang Rai run (แมน approved the mockup on 26 Dec 2026, "โอเคเลย").
//   GET  /api/events/submit   { open, turnstileSiteKey? }  whether the form takes sends here (production site, or local test mode)
//   POST /api/events/submit   multipart/form-data: data (JSON of the run's facts), an optional poster (JPG, PNG or WebP)
//                             and, from Poster Studio (2 Jan 2027), an optional photo: the sender's own background picture.
// The run is saved as a Community Run draft. Nothing reaches the website until แมน publishes it in /admin/event-manager/.
// The answer (201) carries the sender's private management link once (src/event-manage.mjs) and whether the poster and
// photo were saved, so the page can tell "run saved, poster not" apart from a failed send.
// data.key: a random key the browser makes once per run. A send repeated with the same key (the first answer was lost)
// makes no second draft; it answers with a new link for the same run, and the older link stops working.
// Locks: same-origin only, the sign-up rate limiter per IP, a hidden field that people leave empty, a cap on waiting drafts
// (cat.SUBMIT_PENDING_MAX), and Cloudflare Turnstile once both TURNSTILE_SITE_KEY and TURNSTILE_SECRET are set (free).
import * as cat from "./event-catalog.mjs";
import { writeMode } from "./event-public.mjs";
import { cleanDesign, issueLink, retryLink, manageUrl, sha256 } from "./event-manage.mjs";
import { MAX_PICTURE, posterType, readLimited, readPictures } from "./event-picture.mjs";
export { posterType };

const PATH = "/api/events/submit";
const MAX_BODY = 2 * MAX_PICTURE + 32768;
const SEND_KEY = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const KEY_HOURS = 24;
const PROD = "https://norxcraftingmovement.com";
// Until migration 0017 is in the database, the form works as before: the run is saved, no private link is given.
const noLinkTables = (e) => /no such table: event_(manage_links|submit_keys)/i.test(String(e?.message));
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const json = (b, s = 200) => Response.json(b, { status: s, headers: { "Cache-Control": "no-store" } });
const turnstileOn = (env) => Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET);

async function turnstileOk(env, token, request, fetchImpl) {
  if (!turnstileOn(env)) return true;
  if (typeof token !== "string" || token.length < 10 || token.length > 2048) return false;
  const form = new FormData(); form.append("secret", String(env.TURNSTILE_SECRET)); form.append("response", token);
  const ip = request.headers.get("CF-Connecting-IP"); if (ip) form.append("remoteip", ip);
  try { const r = await fetchImpl(SITEVERIFY, { method: "POST", body: form, signal: AbortSignal.timeout(8000) }); return r.ok && (await r.json()).success === true; }
  catch { return false; }
}

const STUCK_MS = 2 * 60e3; // a claim still empty after this: the first send stopped half way (Luna review, item 3)
/** A send key that was used before. Returns the answer, or null when the key was free again and the run should be made. */
async function sendAgain(db, keyHash, now, origin) {
  let k = await db.prepare("SELECT event_id,created_at,link_hash FROM event_submit_keys WHERE key_hash=?1").bind(keyHash).first();
  if (!k || Date.parse(k.created_at) < now - KEY_HOURS * 3600e3) return json({ error: "INPUT", message: "ลิงก์ส่งนัดนี้ใช้ไปแล้ว โหลดหน้าใหม่แล้วส่งอีกครั้ง" }, 400);
  if (!k.event_id) {
    const busy = json({ error: "BUSY", message: "กำลังบันทึกนัดนี้อยู่ รอสักครู่แล้วกดส่งอีกครั้ง" }, 409);
    if (Date.parse(k.created_at) > now - STUCK_MS) return busy;
    // The first send stopped between keeping the key and finishing. If its run was saved (it carries the key's hash), tie
    // the key to it; if not, take the key over and make the run now.
    const ev = await db.prepare("SELECT id FROM events WHERE json_extract(content,'$.submission.sendKey')=?1 ORDER BY id LIMIT 1").bind(keyHash).first();
    if (!ev) {
      const r = await db.prepare("UPDATE event_submit_keys SET created_at=?2 WHERE key_hash=?1 AND event_id IS NULL AND created_at=?3").bind(keyHash, new Date(now).toISOString(), k.created_at).run();
      return (r?.meta?.changes ?? 0) === 1 ? null : busy;
    }
    await db.prepare("UPDATE event_submit_keys SET event_id=?2 WHERE key_hash=?1 AND event_id IS NULL").bind(keyHash, ev.id).run();
    k = await db.prepare("SELECT event_id,created_at,link_hash FROM event_submit_keys WHERE key_hash=?1").bind(keyHash).first();
  }
  // The first send is still finishing (saving pictures, handing out its link): wait for it rather than race it.
  if (!k.link_hash && Date.parse(k.created_at) > now - STUCK_MS) return json({ error: "BUSY", message: "กำลังบันทึกนัดนี้อยู่ รอสักครู่แล้วกดส่งอีกครั้ง" }, 409);
  const row = await db.prepare("SELECT content FROM events WHERE id=?1").bind(k.event_id).first();
  if (!row) return json({ error: "INPUT", message: "ลิงก์ส่งนัดนี้ใช้ไปแล้ว โหลดหน้าใหม่แล้วส่งอีกครั้ง" }, 400);
  const content = JSON.parse(row.content), poster = content.submission?.posterSaved ? "saved" : "none";
  const secret = await retryLink(db, keyHash, k.event_id, k.link_hash, content, now);
  if (secret) return json({ ok: true, again: true, manage: manageUrl(origin, secret), poster }, 201);
  // No new link: either the same send just got one a moment ago (ask to wait), or NORX has given the run a new link since
  // (a lost-link request). Then this old send gets none: the run is in, and the link is with whoever asked NORX.
  const now2 = await db.prepare("SELECT link_hash FROM event_submit_keys WHERE key_hash=?1").bind(keyHash).first();
  if (now2?.link_hash && now2.link_hash !== k.link_hash) return json({ error: "BUSY", message: "กำลังบันทึกนัดนี้อยู่ รอสักครู่แล้วกดส่งอีกครั้ง" }, 409);
  return json({ ok: true, again: true, poster, linkMoved: true }, 201);
}

export async function submitFetch(request, env, { now = Date.now(), fetchImpl = fetch } = {}) {
  const url = new URL(request.url);
  if (url.pathname !== PATH) return null;
  const mode = writeMode(url, env);
  if (request.method === "GET" || request.method === "HEAD") return json({ open: !!mode, ...(mode && turnstileOn(env) ? { turnstileSiteKey: String(env.TURNSTILE_SITE_KEY) } : {}) });
  if (request.method !== "POST") return json({ error: "METHOD" }, 405);
  if (!mode) return json({ error: "PREVIEW" }, 403);
  if (request.headers.get("Origin") !== url.origin) return json({ error: "ORIGIN" }, 403);
  if (!(request.headers.get("content-type") || "").startsWith("multipart/form-data")) return json({ error: "BAD_REQUEST" }, 415);
  try {
    if (mode === "production") {
      const ip = request.headers.get("CF-Connecting-IP");
      if (!ip) return json({ error: "UNAVAILABLE" }, 503);
      const { success } = await env.REGISTRATION_LIMITER.limit({ key: "submit:" + ip });
      if (!success) return json({ error: "RATE_LIMIT", message: "ส่งถี่เกินไป รอสักครู่แล้วลองใหม่" }, 429);
    }
    const bytes = await readLimited(request, MAX_BODY);
    if (!bytes) return json({ error: "TOO_LARGE", message: "ไฟล์โปสเตอร์ใหญ่เกิน 4 MB" }, 413);
    let form; try { form = await new Response(bytes, { headers: { "Content-Type": request.headers.get("content-type") } }).formData(); } catch { return json({ error: "BAD_REQUEST" }, 400); }
    let data; try { data = JSON.parse(String(form.get("data") || "")); } catch { return json({ error: "BAD_REQUEST" }, 400); }
    if (!data || typeof data !== "object") return json({ error: "BAD_REQUEST" }, 400);
    if (data.website) return json({ ok: true }, 201); // the hidden field people never see: a bot filled it, keep nothing
    if (!(await turnstileOk(env, data.turnstile, request, fetchImpl))) return json({ error: "BOT", message: "ยังยืนยันไม่ได้ว่าเป็นคน ข้อมูลที่กรอกยังอยู่ครบ ลองใหม่อีกครั้ง" }, 403);
    if (data.agree !== true) return json({ error: "BAD_REQUEST", message: "ติ๊กยืนยันว่าเป็นนัดจริงก่อนส่ง" }, 400);
    if (data.key !== undefined && (typeof data.key !== "string" || !SEND_KEY.test(data.key))) return json({ error: "BAD_REQUEST" }, 400);
    let design;
    try { design = cleanDesign(data.design); } catch (e) { if (e instanceof cat.EventInputError) return json({ error: "INPUT", message: e.message }, 400); throw e; }
    const read = await readPictures(form, [["poster", "โปสเตอร์"], ["photo", "รูปพื้นหลัง"]]);
    if (read.error) return json({ error: "BAD_POSTER", message: "ใช้" + read.error + "เป็นรูป JPG, PNG หรือ WebP ขนาดไม่เกิน 4 MB" }, 400);
    const pics = read.pics;
    if ((pics.poster || pics.photo) && !env.MEDIA_BUCKET) return json({ error: "UNAVAILABLE" }, 503);
    const db = env.EVENTS_DB, origin = mode === "production" ? PROD : url.origin;
    // Same key sent again: the first send was saved but its answer never arrived. No second draft.
    const keyHash = data.key ? await sha256("send:" + data.key.toLowerCase()) : null;
    let linkTables = true;
    if (keyHash) {
      let claimed;
      try { claimed = await db.prepare("INSERT OR IGNORE INTO event_submit_keys(key_hash,event_id,created_at) VALUES (?1,NULL,?2)").bind(keyHash, new Date(now).toISOString()).run(); }
      catch (e) { if (!noLinkTables(e)) throw e; linkTables = false; }
      if (linkTables && (claimed?.meta?.changes ?? 0) === 0) {
        const again = await sendAgain(db, keyHash, now, origin);
        if (again) return again;
      }
    }
    let made;
    try { made = await cat.publicSubmit(db, data, now, { sendKey: keyHash && linkTables ? keyHash : null }); }
    catch (e) {
      if (keyHash && linkTables) await db.prepare("DELETE FROM event_submit_keys WHERE key_hash=?1 AND event_id IS NULL").bind(keyHash).run();
      if (e instanceof cat.EventInputError) return json({ error: "INPUT", message: e.message }, 400);
      throw e;
    }
    if (keyHash && linkTables) await db.prepare("UPDATE event_submit_keys SET event_id=?2 WHERE key_hash=?1").bind(keyHash, made.id).run();
    const row = await db.prepare("SELECT content FROM events WHERE id=?1").bind(made.id).first();
    const content = JSON.parse(row.content), saved = {};
    for (const field of ["poster", "photo"]) {
      const p = pics[field]; if (!p) continue;
      // The photo is the sender's original picture: kept private (only their link can fetch it), never on the website.
      const key = "event-system/" + made.slug + "/" + (field === "poster" ? "poster-" : "source-") + crypto.randomUUID() + "." + p.ext;
      try {
        await env.MEDIA_BUCKET.put(key, p.b, { httpMetadata: { contentType: p.type }, customMetadata: { purpose: field === "poster" ? "event-poster-sent" : "event-photo-private" } });
        if (field === "poster") { await cat.adminSetImage(db, "public-form", made.id, "poster", key, now); content.submission.posterFrom = data.posterFrom === "own" ? "own" : "studio"; }
        else content.submission.photoKey = key;
        saved[field] = true;
      } catch { saved[field] = false; /* the run is saved; the page says which picture did not go through */ }
    }
    if (design || saved.photo || saved.poster) {
      if (design) content.submission.design = design;
      if (saved.poster) content.submission.posterSaved = true;
      await db.prepare("UPDATE events SET content=?2 WHERE id=?1").bind(made.id, JSON.stringify(content)).run();
    }
    const state = (f) => (!pics[f] ? "none" : saved[f] ? "saved" : "failed");
    let manage = null;
    if (linkTables) { try { manage = manageUrl(origin, await issueLink(db, made.id, content, now, { bindKey: keyHash })); } catch (e) { if (!noLinkTables(e)) throw e; } }
    return json({ ok: true, ...(manage ? { manage } : {}), poster: state("poster"), photo: state("photo") }, 201);
  } catch { return json({ error: "UNAVAILABLE", message: "ระบบมีปัญหาชั่วคราว ข้อมูลที่กรอกยังอยู่ครบ ลองใหม่อีกครั้ง" }, 503); }
}
