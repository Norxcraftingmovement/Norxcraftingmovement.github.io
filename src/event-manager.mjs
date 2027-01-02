// Admin side of the NORX event system (round 1): /admin/event-manager/ + /api/admin/event-manager/*.
// Not under /admin/events* or /admin/media* — those paths still belong to the older norx-admin-access worker.
// Poster files go to R2 binding EVENT_MEDIA (bucket norx-event-media, the one the website already serves posters from).
import { UserError } from "./orders-core.mjs";
import { imageType, boundedBody } from "./product-images.mjs";
import * as cat from "./event-catalog.mjs";
import { resolvePoint } from "./map-point.mjs";
import * as scout from "./event-scout-intake.mjs";
import * as intake from "./event-intake.mjs";
import * as journal from "./journal.mjs";
import { issueLink, manageUrl } from "./event-manage-link.mjs";

const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff" };
const json = (d, s = 200) => Response.json(d, { status: s, headers });
const db = (env) => { if (!env.EVENTS_DB) throw new UserError("ยังไม่ได้เชื่อมฐานข้อมูลกิจกรรม"); return env.EVENTS_DB; };
const body = async (r) => { try { return await r.json(); } catch { throw new UserError("ข้อมูลไม่ถูกต้อง"); } };
// Turn the shared module's input errors into the admin's normal USER_ERROR reply.
const wrap = (fn) => async (...a) => { try { return await fn(...a); } catch (e) {
  // A run that changed since the page loaded answers 409 STALE, so the page reloads it (Luna review round 2).
  if (e instanceof cat.EventStaleError) throw Object.assign(new UserError(e.message), { status: 409, code: "STALE" });
  if (e instanceof cat.EventInputError) throw new UserError(e.message); throw e; } };
const missingTables = (e) => /no such table: event/i.test(String(e?.message));
const ready = (fn) => async (r, env, a, m) => {
  try { return await fn(r, env, a, m); }
  catch (e) { if (missingTables(e)) throw new UserError("ฐานข้อมูลกิจกรรมยังไม่ได้ตั้งตารางใหม่ (รอติดตั้ง 0006)"); throw e; }
};

export const list = ready(async (r, env) => json({ ok: true, events: await cat.adminList(db(env)), posterReady: !!env.EVENT_MEDIA }));
export const get = ready(wrap(async (r, env, a, m) => json({ ok: true, event: await cat.adminGet(db(env), +m[1]) })));
// Meet point: numbers, or a Google Maps link turned into numbers here (แมน: "ได้นะ ทำวันนี้เลย", 19 Dec 2026).
// Left empty, it is filled from "ลิงก์แผนที่" when that link holds a point; a link that holds none is left to the
// catalog check, which asks for the numbers.
export async function withMeetPoint(b, fetchImpl = fetch) {
  const c = b?.content;
  if (!c || typeof c !== "object" || Array.isArray(c)) return b;
  const typed = String(c.meetPoint ?? "").trim();
  if (typed) { const p = await resolvePoint(typed, fetchImpl); if (p) c.meetPoint = p; }
  else if (String(c.mapUrl ?? "").trim()) c.meetPoint = await resolvePoint(c.mapUrl, fetchImpl);
  return b;
}
export const create = ready(wrap(async (r, env, a) => json({ ok: true, event: await cat.adminCreate(db(env), a, await withMeetPoint(await body(r))) })));
export const update = ready(wrap(async (r, env, a, m) => json({ ok: true, event: await cat.adminUpdate(db(env), a, +m[1], await withMeetPoint(await body(r))) })));
export const status = ready(wrap(async (r, env, a, m) => {
  const b = await body(r), id = +m[1];
  // A run sent in from the form can be changed by its sender at any moment, so its status moves only with the version
  // (rev = updated_at) the page showed. No rev from an old page: reload first.
  if ((await cat.adminGet(db(env), id)).content?.submission && !b?.rev) throw new cat.EventStaleError(cat.STALE_RUN);
  return json({ ok: true, event: await cat.adminSetStatus(db(env), a, id, b) });
}));
export const registrations = ready(wrap(async (r, env, a, m) => { await cat.adminGet(db(env), +m[1]); return json({ ok: true, registrations: await cat.adminRegistrations(db(env), +m[1]) }); }));

export const addMoveKids = ready(wrap(async (r, env, a) => json({ ok: true, event: await cat.adminAddMoveKids(db(env), a) })));

// Pictures: "poster" (event page) and "cover" (homepage card). Same upload rules for both.
const PURPOSE = { poster: "event-poster", cover: "event-cover" };
const uploadImage = (kind, studio = false) => ready(wrap(async (r, env, a, m) => {
  if (!env.EVENT_MEDIA) throw new UserError("ยังไม่ได้เชื่อมพื้นที่เก็บรูปกิจกรรม บันทึกข้อมูลอื่นได้ก่อน");
  const id = +m[1], ev = await cat.adminGet(db(env), id);
  const rev = studio ? r.headers.get("X-Event-Rev") : null;
  if (studio && (!rev || rev !== ev.updatedAt)) throw new cat.EventStaleError(cat.STALE_RUN);
  if (studio && (ev.content?.type === "race" || ev.content?.submission?.cancelledAt)) throw new UserError("ไม่สามารถเปลี่ยนโปสเตอร์ของนัดนี้ผ่าน Studio ได้");
  // A race's poster is someone else's work: only once the owner ticked that the race owner allowed it (30 Dec 2026).
  if (ev.content?.type === "race" && kind === "poster" && ev.content.posterOk !== true) throw new UserError("ติ๊กว่าเจ้าของงานอนุญาตให้ใช้รูปแล้ว และบันทึกก่อน จึงใส่รูปได้");
  const type = (r.headers.get("content-type") || "").split(";")[0].trim();
  const bytes = await boundedBody(r), ext = imageType(bytes, type);
  const key = "event-system/" + ev.slug + "/" + kind + "-" + crypto.randomUUID() + "." + ext;
  await env.EVENT_MEDIA.put(key, bytes, { httpMetadata: { contentType: type }, customMetadata: { purpose: PURPOSE[kind] } });
  let old;
  try { old = await cat.adminSetImage(db(env), a, id, kind, key, Date.now(), rev); }
  catch (e) { try { await env.EVENT_MEDIA.delete(key); } catch { /* keep rather than fail twice */ } throw e; }
  if (old && old !== key && old.startsWith("event-system/")) { try { await env.EVENT_MEDIA.delete(old); } catch { /* an orphan file is harmless */ } }
  return json({ ok: true, event: await cat.adminGet(db(env), id) });
}));
const showImage = (kind) => ready(async (r, env, a, m) => {
  const h = { ...headers, "Cache-Control": "private, no-store", "Content-Security-Policy": "default-src 'none'; sandbox" };
  const key = env.EVENT_MEDIA && (await cat.imageKey(db(env), +m[1], kind));
  const obj = key && (await env.EVENT_MEDIA.get(key));
  if (!obj) return new Response(null, { status: 404, headers: h });
  return new Response(obj.body, { headers: { ...h, "Content-Type": obj.httpMetadata?.contentType || "image/jpeg" } });
});
export const uploadPoster = uploadImage("poster"), uploadCover = uploadImage("cover"), studioPoster = uploadImage("poster", true);
/** Takes a race's poster off (30 Dec 2026, "เอารูปออก"). The website stops showing it at once; the file is deleted. */
export const removePoster = ready(wrap(async (r, env, a, m) => {
  const id = +m[1], ev = await cat.adminGet(db(env), id);
  if (ev.content?.type !== "race") throw new UserError("เอารูปออกจากตรงนี้ได้เฉพาะงานแข่ง");
  const old = await cat.adminSetImage(db(env), a, id, "poster", null);
  if (env.EVENT_MEDIA && old && old.startsWith("event-system/")) { try { await env.EVENT_MEDIA.delete(old); } catch { /* an orphan file is harmless */ } }
  return json({ ok: true, event: await cat.adminGet(db(env), id) });
}));
export const poster = showImage("poster"), cover = showImage("cover");

// After the meetup (round 3, แมน "สร้างตามแบบนี้" 22 Dec 2026): photos, story and links for the Community page card.
// Photos go to the same bucket as posters, one file each; the order, captions and text are saved with adminSetAfter.
const dim = (u, k) => { const v = Number(u.searchParams.get(k)); return Number.isInteger(v) && v > 0 && v <= 10000 ? v : null; };
export const uploadAfterPhoto = ready(wrap(async (r, env, a, m) => {
  if (!env.EVENT_MEDIA) throw new UserError("ยังไม่ได้เชื่อมพื้นที่เก็บรูปกิจกรรม");
  const id = +m[1], ev = await cat.adminGet(db(env), id);
  const type = (r.headers.get("content-type") || "").split(";")[0].trim();
  const bytes = await boundedBody(r), ext = imageType(bytes, type), u = new URL(r.url);
  const pid = crypto.randomUUID().replace(/-/g, "");
  const key = "event-system/" + ev.slug + "/after-" + pid + "." + ext;
  await env.EVENT_MEDIA.put(key, bytes, { httpMetadata: { contentType: type }, customMetadata: { purpose: "event-after" } });
  try { return json({ ok: true, event: await cat.adminAddAfterPhoto(db(env), a, id, { id: pid, key, w: dim(u, "w"), h: dim(u, "h") }) }); }
  catch (e) { try { await env.EVENT_MEDIA.delete(key); } catch { /* keep rather than fail twice */ } throw e; }
}));
export const afterPhoto = ready(async (r, env, a, m) => {
  const h = { ...headers, "Cache-Control": "private, no-store", "Content-Security-Policy": "default-src 'none'; sandbox" };
  const key = env.EVENT_MEDIA && (await cat.afterPhotoKey(db(env), +m[1], m[2]));
  const obj = key && (await env.EVENT_MEDIA.get(key));
  if (!obj) return new Response(null, { status: 404, headers: h });
  return new Response(obj.body, { headers: { ...h, "Content-Type": obj.httpMetadata?.contentType || "image/jpeg" } });
});
export const saveAfter = ready(wrap(async (r, env, a, m) => {
  const { event, removed } = await cat.adminSetAfter(db(env), a, +m[1], await body(r));
  if (env.EVENT_MEDIA) for (const k of removed) if (k && k.startsWith("event-system/")) { try { await env.EVENT_MEDIA.delete(k); } catch { /* an orphan file is harmless */ } }
  return json({ ok: true, event });
}));

// Scout / Steward candidates from Content Staging (28 Dec 2026): the owner pastes them; preview writes nothing,
// commit makes Community Run drafts for the ticked run-club candidates only. See event-scout-intake.mjs.
const scoutBody = async (r) => { const b = await body(r); if (!b || typeof b.text !== "string") throw new UserError("วางข้อมูลจาก Scout ก่อน"); return b; };
export const scoutPreview = ready(wrap(async (r, env) => { const { _ready, ...p } = await scout.plan(db(env), (await scoutBody(r)).text); return json({ ok: true, ...p }); }));
export const scoutCommit = ready(wrap(async (r, env, a) => json({ ok: true, ...(await scout.commit(db(env), a, await scoutBody(r))) })));

// [Claude] 30 Dec 2026 intake v1: one review inbox, owner apply/skip of Scout's news, and the JSON file import (fallback).
/** Reads at most `max` bytes of a JSON body; anything larger is refused before it is parsed. */
export async function readJson(r, max = intake.MAX_BYTES) {
  if (!r.body || Number(r.headers.get("content-length")) > max) throw new intake.IntakeError("TOO_LARGE", 413);
  const reader = r.body.getReader(), chunks = []; let size = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > max) { await reader.cancel(); throw new intake.IntakeError("TOO_LARGE", 413); } chunks.push(value); }
  const all = new Uint8Array(size); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
  try { return JSON.parse(new TextDecoder().decode(all)); } catch { throw new intake.IntakeError("NOT_JSON"); }
}
const intakeJson = readJson;
const intakeWrap = (fn) => wrap(async (...a) => { try { return await fn(...a); } catch (e) { if (e instanceof intake.IntakeError) throw new UserError(e.code === "TOO_LARGE" ? "ไฟล์ใหญ่เกิน 512 KB" : e.code === "NOT_JSON" ? "ไฟล์นี้ไม่ใช่ JSON" : "ไฟล์ไม่ตรงรูปแบบ norx-intake-v1 (" + e.code + ")"); throw e; } });
export const inbox = ready(async (r, env) => json({ ok: true, items: [...(await intake.inbox(db(env))), ...(await journal.inboxArticles(db(env)))] }));
export const fileImport = ready(intakeWrap(async (r, env, a) => {
  const b = await intakeJson(r);
  const dryRun = new URL(r.url).searchParams.get("dry") === "1";
  return json({ ok: true, ...(await intake.runIntake(db(env), b, { actor: a, dryRun, via: "file", media: env.EVENT_MEDIA || null })) });
}));
export const applyNews = ready(wrap(async (r, env, a, m) => json({ ok: true, ...(await intake.applyPending(db(env), a, +m[1])) })));
export const skipNews = ready(wrap(async (r, env, a, m) => json({ ok: true, ...(await intake.dismissPending(db(env), a, +m[1])) })));
export const dismissHeld = ready(wrap(async (r, env) => { const b = await readJson(r, 4096); return json({ ok: true, ...(await intake.dismissHeld(db(env), b?.kind, b?.candidateId)) }); }));

// [Claude] 30 Dec 2026: Run Clubs directory (/events/clubs/), typed in by the owner under the "คลับ" tab.
import * as clubs from "./run-clubs.mjs";
const clubsReady = (fn) => async (r, env, a, m) => {
  try { return await fn(r, env, a, m); }
  catch (e) { if (/no such table: run_clubs/i.test(String(e?.message))) throw new UserError("ฐานข้อมูลกิจกรรมยังไม่ได้ตั้งตารางคลับ (รอติดตั้ง 0013)"); throw e; }
};
const club = (fn) => clubsReady(wrap(fn));
export const clubList = club(async (r, env) => json({ ok: true, clubs: await clubs.adminList(db(env)), districts: clubs.DISTRICTS, logoReady: !!env.EVENT_MEDIA }));
// [Claude] 2 Jan 2027: a meet point's map field takes numbers or a Google Maps link; a link becomes numbers here
// (same free reader as an event's meet point). What cannot be read is left for cleanClub to refuse with a message.
export async function withClubPoints(b, fetchImpl = fetch) {
  if (!b || !Array.isArray(b.schedule)) return b;
  for (const x of b.schedule.slice(0, 7)) if (x && typeof x === "object" && typeof x.point === "string" && x.point.trim()) {
    const p = await resolvePoint(x.point, fetchImpl); if (p) x.point = p;
  }
  return b;
}
export const clubCreate = club(async (r, env, a) => json({ ok: true, club: await clubs.adminSave(db(env), a, await withClubPoints(await body(r)), null) }));
export const clubUpdate = club(async (r, env, a, m) => json({ ok: true, club: await clubs.adminSave(db(env), a, await withClubPoints(await body(r)), m[1]) }));
export const clubLogoUpload = club(async (r, env, a, m) => {
  if (!env.EVENT_MEDIA) throw new UserError("ยังไม่ได้เชื่อมพื้นที่เก็บรูปกิจกรรม บันทึกข้อมูลอื่นได้ก่อน");
  const slug = m[1];
  if ((await clubs.adminGet(db(env), slug)).logoOk !== true) throw new UserError("ติ๊กว่าคลับอนุญาตให้ใช้โลโก้แล้ว และบันทึกก่อน จึงใส่โลโก้ได้");
  const type = (r.headers.get("content-type") || "").split(";")[0].trim();
  const bytes = await boundedBody(r), ext = imageType(bytes, type);
  if (bytes.byteLength > 2 * 1024 * 1024) throw new UserError("โลโก้ใหญ่เกิน 2 MB");
  const key = "run-clubs/" + slug + "/logo-" + crypto.randomUUID() + "." + ext;
  await env.EVENT_MEDIA.put(key, bytes, { httpMetadata: { contentType: type }, customMetadata: { purpose: "club-logo" } });
  let old;
  try { old = await clubs.adminSetLogo(db(env), slug, key); }
  catch (e) { try { await env.EVENT_MEDIA.delete(key); } catch { /* keep rather than fail twice */ } throw e; }
  if (old && old !== key && old.startsWith("run-clubs/")) { try { await env.EVENT_MEDIA.delete(old); } catch { /* orphan is harmless */ } }
  return json({ ok: true, club: await clubs.adminGet(db(env), slug) });
});
export const clubLogoRemove = club(async (r, env, a, m) => {
  const old = await clubs.adminSetLogo(db(env), m[1], null);
  if (env.EVENT_MEDIA && old && old.startsWith("run-clubs/")) { try { await env.EVENT_MEDIA.delete(old); } catch { /* orphan is harmless */ } }
  return json({ ok: true, club: await clubs.adminGet(db(env), m[1]) });
});
export const clubLogo = clubsReady(async (r, env, a, m) => {
  const h = { ...headers, "Cache-Control": "private, no-store", "Content-Security-Policy": "default-src 'none'; sandbox" };
  const key = env.EVENT_MEDIA && (await clubs.logoKey(db(env), m[1]));
  const obj = key && (await env.EVENT_MEDIA.get(key));
  if (!obj) return new Response(null, { status: 404, headers: h });
  return new Response(obj.body, { headers: { ...h, "Content-Type": obj.httpMetadata?.contentType || "image/png" } });
});

// [Claude] 1 Jan 2027. Journal articles (approved mockup): the owner's buttons in the inbox and the list of articles on
// the website. Nothing reaches the website except by "แสดงบนเว็บ" (publish) or "ขึ้นเว็บอีกครั้ง" (show).
const art = (fn) => ready(async (...a) => {
  try { return await fn(...a); }
  catch (e) {
    if (e instanceof journal.JournalError) throw new UserError(e.message);
    if (/no such table: journal_articles/i.test(String(e?.message))) throw new UserError("ฐานข้อมูลกิจกรรมยังไม่ได้ตั้งตารางบทความ (รอติดตั้ง 0014)");
    if (/no such table: journal_ideas/i.test(String(e?.message))) throw new UserError("ฐานข้อมูลกิจกรรมยังไม่ได้ตั้งตารางไอเดียบทความ (รอติดตั้ง 0015)");
    throw e;
  }
});
export const articleList = art(async (r, env) => json({ ok: true, articles: await journal.managedArticles(db(env)) }));
export const articleMove = art(async (r, env, a, m) => {
  const b = await body(r);
  return json({ ok: true, ...(await journal.decide(db(env), a, m[1], m[2], b?.note, Date.now(), b?.revision)) });
});
// The owner edits the article text himself (1 Jan 2027, "เริ่มทำ" 16:58). A published article changes on the website at once.
export const articleEdit = art(async (r, env, a, m) => {
  const b = (await body(r)) || {};
  return json({ ok: true, ...(await journal.editArticle(db(env), m[1], { fields: b.fields, revision: b.revision }, { actor: a })) });
});
// Ideas the owner types for the writer (1 Jan 2027, mockup "ผ่าน" 09:53). They never reach the website by themselves.
export const ideaList = art(async (r, env) => json({ ok: true, ideas: await journal.listIdeas(db(env)) }));
export const ideaAdd = art(async (r, env, a) => json({ ok: true, ...(await journal.addIdea(db(env), a, await body(r))) }));
export const ideaEdit = art(async (r, env, a, m) => json({ ok: true, ...(await journal.editIdea(db(env), m[1], await body(r))) }));
export const ideaRemove = art(async (r, env, a, m) => { const b = await body(r); return json({ ok: true, ...(await journal.removeIdea(db(env), m[1], b?.revision)) }); });
// The owner's cover editor (1 Jan 2027, mockup "ผ่าน" 11:09): check a Commons link, save a choice, or upload NORX's own photo.
export const coverCheck = art(async (r, env, a, m) => json({ ...(await journal.checkCover(db(env), m[1], (await body(r))?.link)) }));
export const coverSet = art(async (r, env, a, m) => {
  const b = (await body(r)) || {};
  return json({ ok: true, ...(await journal.setCover(db(env), m[1], { source: b.source, link: b.link, alt: b.alt, focus: b.focus, crop: b.crop, credit: b.credit, revision: b.revision },
    { media: env.EVENT_MEDIA, actor: a })) });
});
export const coverUpload = art(async (r, env, a, m) => {
  const u = new URL(r.url), q = (k) => u.searchParams.get(k) || "";
  const type = (r.headers.get("content-type") || "").split(";")[0].trim();
  const bytes = await boundedBody(r); imageType(bytes, type);
  return json({ ok: true, ...(await journal.setCover(db(env), m[1], { source: "norx", bytes, mime: type, ok: q("ok") === "1", credit: q("credit"), alt: q("alt"), focus: q("focus"),
    crop: journal.cropFromText(q("crop")), revision: q("revision") }, { media: env.EVENT_MEDIA, actor: a })) });
});
// The 1200x630 share picture the admin draws from the owner's crop (1 Jan 2027). JPEG only; the size is checked from its header.
export const coverShare = art(async (r, env, a, m) => {
  const type = (r.headers.get("content-type") || "").split(";")[0].trim();
  if (type !== "image/jpeg") return json({ ok: false, error: "BAD_IMAGE", message: "ภาพสำหรับแชร์ต้องเป็น JPG" }, 400);
  const bytes = await boundedBody(r); imageType(bytes, type);
  return json({ ok: true, ...(await journal.setCoverShare(db(env), m[1], { bytes, revision: new URL(r.url).searchParams.get("revision") || "" }, { media: env.EVENT_MEDIA, actor: a })) });
});
export const articleCover = art(async (r, env, a, m) => {
  const key = env.EVENT_MEDIA && (await journal.coverKey(db(env), m[1]));
  const obj = key && (await env.EVENT_MEDIA.get(key));
  if (!obj) return new Response(null, { status: 404, headers });
  return new Response(obj.body, { headers: { ...headers, "Content-Type": obj.httpMetadata?.contentType || "image/jpeg" } });
});

// ---------- a run sent in from the form: the sender's private link (Poster Studio, 2 Jan 2027) ----------
// The sender keeps one secret link (website: /events/manage/#k=…). Here NORX can (1) answer the sender in the queue:
// "ขอข้อมูลเพิ่ม" (returned) or "ไม่ผ่าน" (rejected), with a short note the sender sees on their page; the run stays a draft.
// A change by the sender sends it back to the queue. (2) Issue a new link when a sender lost theirs, after checking with
// them through the contact they gave: the old link stops at once, the new one is shown here once. Nothing is sent to anyone.
const SENDER_SITE = "https://norxcraftingmovement.com";
async function sentRun(env, id) {
  const ev = await cat.adminGet(db(env), id);
  if (!ev.content?.submission) throw new UserError("นัดนี้ไม่ได้ส่งมาจากฟอร์มส่งนัดวิ่ง");
  return ev;
}
export const senderReview = ready(wrap(async (r, env, a, m) => {
  const id = +m[1], ev = await sentRun(env, id), b = await body(r);
  if (ev.status !== "draft") throw new UserError("ตอบคนส่งนัดได้เฉพาะนัดที่ยังไม่ขึ้นเว็บ");
  const state = b?.state === "clear" ? null : ["returned", "rejected"].includes(b?.state) ? b.state : undefined;
  if (state === undefined) throw new UserError("เลือก ขอข้อมูลเพิ่ม หรือ ไม่ผ่าน");
  const note = typeof b?.note === "string" ? b.note.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim() : "";
  if (state && !note) throw new UserError("เขียนข้อความถึงคนส่งนัดก่อน");
  if (note.length > 300) throw new UserError("ข้อความถึงคนส่งนัดยาวเกิน 300 ตัวอักษร");
  const content = { ...ev.content, submission: { ...ev.content.submission } };
  if (state) content.submission.review = { state, note, at: new Date().toISOString() }; else delete content.submission.review;
  await db(env).prepare("UPDATE events SET content=?2,updated_at=?3,updated_by=?4 WHERE id=?1").bind(id, JSON.stringify(content), new Date().toISOString(), a || null).run();
  return json({ ok: true, event: await cat.adminGet(db(env), id) });
}));
export const senderLink = ready(wrap(async (r, env, a, m) => {
  const id = +m[1], ev = await sentRun(env, id);
  const secret = await issueLink(db(env), id, ev.content);
  return json({ ok: true, link: manageUrl(SENDER_SITE, secret) });
}));
