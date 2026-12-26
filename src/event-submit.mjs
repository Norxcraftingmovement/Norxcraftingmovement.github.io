// [Claude] "ส่งนัดวิ่ง": anyone may send in a Chiang Rai run (แมน approved the mockup on 26 Dec 2026, "โอเคเลย").
//   GET  /api/events/submit   { open, turnstileSiteKey? }  whether the form takes sends here (production site, or local test mode)
//   POST /api/events/submit   multipart/form-data: data (JSON of the run's facts) and an optional poster (JPG, PNG or WebP)
// The run is saved as a Community Run draft. Nothing reaches the website until แมน publishes it in /admin/event-manager/.
// Locks: same-origin only, the sign-up rate limiter per IP, a hidden field that people leave empty, a cap on waiting drafts
// (cat.SUBMIT_PENDING_MAX), and Cloudflare Turnstile once both TURNSTILE_SITE_KEY and TURNSTILE_SECRET are set (free).
import * as cat from "./event-catalog.mjs";
import { writeMode } from "./event-public.mjs";

const PATH = "/api/events/submit";
const MAX_POSTER = 4 * 1024 * 1024, MAX_BODY = MAX_POSTER + 32768;
const TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const json = (b, s = 200) => Response.json(b, { status: s, headers: { "Cache-Control": "no-store" } });
const turnstileOn = (env) => Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET);

/** The file really is the picture type it says it is. Returns the file ending, or null. */
export function posterType(bytes, type) {
  if (!TYPES[type] || !bytes.length || bytes.length > MAX_POSTER) return null;
  const ascii = (a, b) => String.fromCharCode(...bytes.slice(a, b));
  const ok = type === "image/jpeg" ? bytes.length > 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    : type === "image/png" ? bytes.length > 24 && [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v)
    : bytes.length > 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
  return ok ? TYPES[type] : null;
}

async function readBody(request) {
  if (!request.body || Number(request.headers.get("content-length")) > MAX_BODY) return null;
  const reader = request.body.getReader(), chunks = []; let size = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > MAX_BODY) { await reader.cancel(); return null; } chunks.push(value); }
  const out = new Uint8Array(size); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } return out;
}

async function turnstileOk(env, token, request, fetchImpl) {
  if (!turnstileOn(env)) return true;
  if (typeof token !== "string" || token.length < 10 || token.length > 2048) return false;
  const form = new FormData(); form.append("secret", String(env.TURNSTILE_SECRET)); form.append("response", token);
  const ip = request.headers.get("CF-Connecting-IP"); if (ip) form.append("remoteip", ip);
  try { const r = await fetchImpl(SITEVERIFY, { method: "POST", body: form, signal: AbortSignal.timeout(8000) }); return r.ok && (await r.json()).success === true; }
  catch { return false; }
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
    const bytes = await readBody(request);
    if (!bytes) return json({ error: "TOO_LARGE", message: "ไฟล์โปสเตอร์ใหญ่เกิน 4 MB" }, 413);
    let form; try { form = await new Response(bytes, { headers: { "Content-Type": request.headers.get("content-type") } }).formData(); } catch { return json({ error: "BAD_REQUEST" }, 400); }
    let data; try { data = JSON.parse(String(form.get("data") || "")); } catch { return json({ error: "BAD_REQUEST" }, 400); }
    if (!data || typeof data !== "object") return json({ error: "BAD_REQUEST" }, 400);
    if (data.website) return json({ ok: true }, 201); // the hidden field people never see: a bot filled it, keep nothing
    if (!(await turnstileOk(env, data.turnstile, request, fetchImpl))) return json({ error: "BOT", message: "ยังยืนยันไม่ได้ว่าเป็นคน ข้อมูลที่กรอกยังอยู่ครบ ลองใหม่อีกครั้ง" }, 403);
    if (data.agree !== true) return json({ error: "BAD_REQUEST", message: "ติ๊กยืนยันว่าเป็นนัดจริงก่อนส่ง" }, 400);
    const file = form.get("poster");
    let poster = null;
    if (file && typeof file.arrayBuffer === "function" && file.size > 0) {
      const b = new Uint8Array(await file.arrayBuffer()), ext = posterType(b, file.type);
      if (!ext) return json({ error: "BAD_POSTER", message: "ใช้รูป JPG, PNG หรือ WebP ขนาดไม่เกิน 4 MB" }, 400);
      if (!env.MEDIA_BUCKET) return json({ error: "UNAVAILABLE" }, 503);
      poster = { b, ext, type: file.type };
    }
    let made;
    try { made = await cat.publicSubmit(env.EVENTS_DB, data, now); }
    catch (e) { if (e instanceof cat.EventInputError) return json({ error: "INPUT", message: e.message }, 400); throw e; }
    if (poster) {
      const key = "event-system/" + made.slug + "/poster-" + crypto.randomUUID() + "." + poster.ext;
      try { await env.MEDIA_BUCKET.put(key, poster.b, { httpMetadata: { contentType: poster.type }, customMetadata: { purpose: "event-poster-sent" } }); await cat.adminSetImage(env.EVENTS_DB, "public-form", made.id, "poster", key, now); }
      catch { /* the run is saved; แมน can add the poster himself */ }
    }
    return json({ ok: true }, 201);
  } catch { return json({ error: "UNAVAILABLE", message: "ระบบมีปัญหาชั่วคราว ข้อมูลที่กรอกยังอยู่ครบ ลองใหม่อีกครั้ง" }, 503); }
}
