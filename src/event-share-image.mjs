// [Claude] Link picture for each NORX meetup page (แมน, 25 Dec 2026: "ระบบทำรูปให้เอง", on the mockup
// "ลิงก์หน้านัด NORX ตอนแชร์และตอนค้นเจอ"). Chats, Facebook and Google show a landscape picture when a link is pasted.
// The meetup's poster is portrait, so they cut off its title. The owner's browser draws a 1200x630 picture from the
// page's facts (/events/share-og.mjs) and saves it here. Free: R2 bucket the events already use, no new service,
// no database change.
//
//   GET/HEAD /media/events/e/<slug>/share        public: the saved picture of a meetup on the website. With none saved
//                                                yet, a redirect to the poster (the old behaviour). X-Share-V says which
//                                                facts the picture was drawn from, so a page can tell if it is old.
//   GET      /admin/events/share-image/<slug>    owner only (norx-admin-access, behind the admin sign-in): {v}
//   PUT      /admin/events/share-image/<slug>    owner only: saves a JPEG (header X-Share-V)
import { publicAfterPhotoKey, isRace, shareRev } from "./event-catalog.mjs";

const PROD = "https://norxcraftingmovement.com";
const PUBLIC = /^\/media\/events\/e\/([a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9]))\/share$/; // same slug rule as event-catalog
const ADMIN = /^\/admin\/events\/share-image\/([a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9]))$/;
const V = /^[a-f0-9]{64}$/;
export const MAX_BYTES = 1_500_000;
export const shareKey = (slug) => "events/share/" + slug + ".jpg";
const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow" } });

async function eventRow(db, slug) {
  const r = await db.prepare("SELECT status, poster_key, content FROM events WHERE slug=?1").bind(slug).first();
  if (!r) return null;
  let content = {};
  try { content = JSON.parse(r.content || "{}"); } catch { /* treated as no content */ }
  return { status: r.status, hasPoster: !!r.poster_key, content, rev: shareRev({ content, poster_key: r.poster_key }) };
}

const REV = /^[a-z0-9]{2,32}$/;
function stillCurrent(object, ev) {
  const rev = object.customMetadata?.rev;
  if (rev) return rev === ev.rev;
  const factsAt = Date.parse(ev.content?.submission?.factsAt || "");
  return !Number.isFinite(factsAt) || (object.uploaded instanceof Date && object.uploaded.getTime() > factsAt);
}
/** Public picture route, for the website Worker. Returns null for any other path. */
export async function shareMediaFetch(request, env) {
  const url = new URL(request.url), m = PUBLIC.exec(url.pathname);
  if (!m) return null;
  if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "METHOD" }, 405);
  if (!env.EVENTS_DB || !env.MEDIA_BUCKET) return json({ error: "NOT_FOUND" }, 404);
  try {
    const ev = await eventRow(env.EVENTS_DB, m[1]);
    // Club runs too (26 Dec 2026, แมน "ลิงก์ขึ้นรูปของนัด"): their share link /events/c/<slug>/ shows this picture.
    if (!ev || ev.status !== "published") return json({ error: "NOT_FOUND" }, 404);
    // A race has no NORX page, so no link picture of ours; its poster is served only by the poster route, with the OK (review P1).
    if (isRace(ev.content)) return json({ error: "NOT_FOUND" }, 404);
    let object = await (request.method === "HEAD" ? env.MEDIA_BUCKET.head(shareKey(m[1])) : env.MEDIA_BUCKET.get(shareKey(m[1])));
    // Drawn from a Community photo that has since been hidden or removed: not shown any more (Codex review on #111).
    if (object?.customMetadata?.photo && !(await publicAfterPhotoKey(env.EVENTS_DB, m[1], object.customMetadata.photo))) object = null;
    // Drawn from other facts than the run has now (Luna review 2 Jan 2027, round 2): a picture carries the version (rev)
    // of the facts it was drawn from, and is served only while that is still the run's version. A picture saved before
    // versions existed is served unless the sender changed the facts after it was saved (round 1 rule).
    if (object && !stillCurrent(object, ev)) object = null;
    if (!object) {
      if (!ev.hasPoster) return json({ error: "NOT_FOUND" }, 404);
      return new Response(null, { status: 302, headers: { Location: "/media/events/e/" + m[1] + "/poster", "Cache-Control": "public, max-age=300" } });
    }
    return new Response(request.method === "HEAD" ? null : object.body, { headers: {
      "Content-Type": "image/jpeg", "Content-Length": String(object.size), "Cache-Control": "public, max-age=300",
      "X-Share-V": object.customMetadata?.v || "", "X-Content-Type-Options": "nosniff" } });
  } catch { return json({ error: "UNAVAILABLE" }, 503); }
}

/** Owner route, for norx-admin-access. The caller has already checked the owner's sign-in. */
export async function shareAdminFetch(request, env) {
  const url = new URL(request.url), m = ADMIN.exec(url.pathname);
  if (!m) return null;
  if (!env.EVENTS_DB || !env.MEDIA_BUCKET) return json({ error: "UNAVAILABLE" }, 503);
  const slug = m[1];
  try {
    if (request.method === "GET") {
      const [object, ev] = await Promise.all([env.MEDIA_BUCKET.head(shareKey(slug)), eventRow(env.EVENTS_DB, slug)]);
      // An old picture (other facts) counts as none, so the owner's browser draws it again.
      return json({ v: object && ev && stillCurrent(object, ev) ? object.customMetadata?.v || null : null, rev: ev?.rev || null });
    }
    if (request.method !== "PUT") return json({ error: "METHOD" }, 405);
    if (request.headers.get("Origin") !== PROD) return json({ error: "ORIGIN" }, 403);
    const v = request.headers.get("X-Share-V") || "";
    const photo = request.headers.get("X-Share-Photo") || "";
    const rev = request.headers.get("X-Share-Rev") || "";
    if (!V.test(v) || !REV.test(rev) || !/^[a-z0-9-]{0,64}$/i.test(photo) || request.headers.get("Content-Type") !== "image/jpeg") return json({ error: "BAD_REQUEST" }, 400);
    if (Number(request.headers.get("Content-Length") || 0) > MAX_BYTES) return json({ error: "TOO_LARGE" }, 413);
    const ev = await eventRow(env.EVENTS_DB, slug);
    if (!ev || isRace(ev.content)) return json({ error: "NOT_FOUND" }, 404); // no link picture for a race (review P1)
    // Drawn from a page opened before the facts changed: refused, so an old picture never replaces a current one.
    if (rev !== ev.rev) return json({ error: "STALE", rev: ev.rev }, 409);
    const body = new Uint8Array(await request.arrayBuffer());
    if (body.length > MAX_BYTES) return json({ error: "TOO_LARGE" }, 413);
    if (body.length < 4 || body[0] !== 0xff || body[1] !== 0xd8 || body[2] !== 0xff) return json({ error: "NOT_JPEG" }, 400);
    await env.MEDIA_BUCKET.put(shareKey(slug), body, { httpMetadata: { contentType: "image/jpeg" }, customMetadata: photo ? { v, rev, photo } : { v, rev } });
    return json({ ok: true, v });
  } catch { return json({ error: "UNAVAILABLE" }, 503); }
}
