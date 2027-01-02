// Public side of the NORX event system (round 1). Reads the central `events` table that /admin/event-manager writes.
//   GET  /api/events/list                     upcoming published events (Events page + homepage Next Run)
//   GET  /api/events/e/<slug>                 one published event
//   GET  /api/events/e/<slug>/registration    { open, full, reason }
//   POST /api/events/e/<slug>/registration    sign up (production site only, like MOVE KIDS)
//   GET  /media/events/e/<slug>/poster        poster from R2 MEDIA_BUCKET
//   GET  /media/events/e/<slug>/cover         homepage picture (optional) from R2 MEDIA_BUCKET
//   GET  /media/events/e/<slug>/p/<id>        a photo on the meetup's Community card (round 3), only while the card is on
//   GET  /api/events/places                   the NORX place library, with the hide switch from /admin/places/
//   GET  /events/<slug>/                      the page, only when no static page has that path (MOVE KIDS keeps its own)
// Until migration 0006 is applied every read answers "no events", so the live site looks exactly as today.
import * as cat from "./event-catalog.mjs";
import { renderEventPage } from "./event-page.mjs";
import { PLACES } from "./places-library.mjs";
import { OTHERS_DEMO, wantsOthersDemo } from "./others-demo.mjs";
import { RACES_DEMO, wantsRacesDemo } from "./races-demo.mjs";
import { publicClubs, publicLogoKey } from "./run-clubs-public.mjs";
import { CLUBS_DEMO, wantsClubsDemo } from "./clubs-demo.mjs";
import { shareKey } from "./event-share-image.mjs";
import { longDate, clubShareUrl, clubAnchor } from "../events/event-view.mjs";

const PROD = "https://norxcraftingmovement.com";
const json = (b, s = 200, extra = {}) => Response.json(b, { status: s, headers: { "Cache-Control": "no-store", ...extra } });
const noTable = (e) => /no such table/i.test(String(e?.message));
const unavailable = () => json({ error: "UNAVAILABLE" }, 503, { "Retry-After": "60" });
const LIST = /^\/api\/events\/list$/, ONE = /^\/api\/events\/e\/([a-z0-9-]{3,60})$/, REG = /^\/api\/events\/e\/([a-z0-9-]{3,60})\/registration$/;
const PLACES_API = /^\/api\/events\/places$/;
const PHOTO = /^\/media\/events\/e\/([a-z0-9-]{3,60})\/p\/([a-f0-9]{32})$/;
const POSTER = /^\/media\/events\/e\/([a-z0-9-]{3,60})\/(poster|cover)$/, PAGE = /^\/events\/([a-z0-9-]{3,60})\/?$/;
const CLUB = /^\/events\/c\/([a-z0-9-]{3,60})\/?$/;
const RACES = /^\/api\/events\/races$/; // Race Calendar list (30 Dec 2026)
const CLUBS_LIST = /^\/api\/events\/clubs$/, CLUB_LOGO = /^\/media\/events\/clubs\/([a-z0-9][a-z0-9-]{1,59})\/logo$/; // Run Clubs directory (30 Dec 2026)

/** Who may write sign-ups: the real site (with rate limiter), or localhost in explicit test mode. */
export function writeMode(url, env) {
  if (!env.EVENTS_DB) return null;
  if (url.origin === PROD && env.REGISTRATION_LIMITER) return "production";
  if (["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && env.EVENTS_TEST_MODE === "1") return "test";
  return null;
}

// Places แมน hid in /admin/places/ (table place_hidden, migration 0010). No table yet: nothing hidden.
export async function hiddenPlaces(db) {
  if (!db) return new Set();
  try { return new Set(((await db.prepare("SELECT place_id FROM place_hidden").all()).results || []).map((r) => r.place_id)); }
  catch (e) { if (noTable(e)) return new Set(); throw e; }
}
// Places แมน added himself in /admin/places/add/ (table places_added, migration 0011, 25 Dec 2026). No table yet: none.
// Shaped like a library place: open, his own map link as the source, the day he added it as the check date.
export const addedPlace = (r) => ({ id: r.id, kind: r.kind, name: r.name, point: r.point, district: "", area: "", sources: [r.map_url],
  status: "open", why: "แมนเพิ่มเองจากหลังบ้าน", norx: r.norx === 1, norxNote: r.norx === 1 ? r.note : "", note: r.norx === 1 ? "" : r.note,
  checked: String(r.added_at || "").slice(0, 10), added: true });
export async function addedPlaces(db) {
  if (!db) return [];
  try { return ((await db.prepare("SELECT id,kind,name,point,map_url,note,norx,added_at FROM places_added ORDER BY added_at").all()).results || []).map(addedPlace); }
  catch (e) { if (/no such table: places_added/i.test(String(e?.message))) return []; throw e; }
}
export async function eventPublicFetch(request, env, now = Date.now()) {
  const url = new URL(request.url), p = url.pathname;
  let m;
  if (LIST.test(p)) {
    if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "METHOD" }, 405);
    // Data Contract P0-02 (Phase 3 handover, 23 Dec 2026): only a database that answered may say "no runs" (200 with an
    // empty list). No binding, no table or any other read error answers 503, so no page takes it for an empty calendar.
    // [Luna] UX review only: reuse our preview fixtures, never query a database or show this on a public site.
    if (url.searchParams.get("demo") === "ux" && env.EVENT_ADMIN_DEMO === "1" &&
        (url.hostname.endsWith(".workers.dev") || ["localhost","127.0.0.1"].includes(url.hostname))) {
      const d = new Date(now + 31 * 3600e3).toISOString().slice(0, 10); // tomorrow in Chiang Rai (UTC+7)
      const ev = { ...OTHERS_DEMO, slug: "demo-ux-run", startsAt: d + "T05:30:00+07:00", showUntil: d + "T23:59:59+07:00",
        url: "https://example.com/run", content: { ...OTHERS_DEMO.content, title: "Sunday Long Run 12K (ตัวอย่าง)", organizer: "คลับตัวอย่าง A",
          sourceUrl: "https://example.com/run", organizerUrl: "https://example.com/club-a", date: d, startTime: "05:30", endTime: "", distanceKm: 12,
          place: "จุดนัดตัวอย่าง", area: "เชียงราย", joinHow: "", fee: null, note: "ข้อมูลสมมติสำหรับดูหน้าตาเท่านั้น" } };
      return json({ events: [ev] }, 200, { "Cache-Control": "no-store" });
    }
    if (!env.EVENTS_DB) return unavailable();
    try {
      const events = await cat.publicList(env.EVENTS_DB, now);
      if (wantsOthersDemo(url)) events.push(OTHERS_DEMO);
      return json({ events }, 200, { "Cache-Control": "public, max-age=60" });
    }
    catch { return unavailable(); }
  }
  if (RACES.test(p)) {
    if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "METHOD" }, 405);
    if (wantsRacesDemo(url)) return json({ races: RACES_DEMO }, 200, { "Cache-Control": "no-store" }); // preview only
    // Same contract as the run list: only a database that answered may say "no races" (200, empty list).
    if (!env.EVENTS_DB) return unavailable();
    try { return json({ races: await cat.publicRaces(env.EVENTS_DB, now) }, 200, { "Cache-Control": "public, max-age=60" }); }
    catch { return unavailable(); }
  }
  if (CLUBS_LIST.test(p)) {
    if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "METHOD" }, 405);
    if (wantsClubsDemo(url)) return json({ clubs: CLUBS_DEMO }, 200, { "Cache-Control": "no-store" }); // preview only
    // Same contract as the run list: only a database that answered may say "no clubs" (200, empty list).
    if (!env.EVENTS_DB) return unavailable();
    try { return json({ clubs: await publicClubs(env.EVENTS_DB, now) }, 200, { "Cache-Control": "public, max-age=60" }); }
    catch { return unavailable(); }
  }
  if ((m = CLUB_LOGO.exec(p))) {
    if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "METHOD" }, 405);
    try {
      // A club's logo is theirs: served only while the owner's tick says the club allowed NORX to use it.
      const key = env.EVENTS_DB && (await publicLogoKey(env.EVENTS_DB, m[1]));
      const obj = key && env.MEDIA_BUCKET && (await env.MEDIA_BUCKET.get(key));
      if (!obj) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
      // Codex r3: no-cache, so browsers and Cloudflare ask again each time and a withdrawn logo stops showing at once.
      const etag = obj.httpEtag || (obj.etag ? '"' + obj.etag + '"' : "");
      const h = { "Content-Type": obj.httpMetadata?.contentType || "image/png", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff", ...(etag ? { ETag: etag } : {}) };
      if (etag && request.headers.get("If-None-Match") === etag) return new Response(null, { status: 304, headers: h });
      return new Response(request.method === "HEAD" ? null : obj.body, { headers: h });
    } catch { return new Response(null, { status: 404 }); }
  }
  if ((m = ONE.exec(p))) {
    if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "METHOD" }, 405);
    // Same contract for one event: 404 only when the database answered that it has no such published event.
    if (!env.EVENTS_DB) return unavailable();
    // A race has no NORX page; it is read only through the Race Calendar list (review P1, 30 Dec 2026).
    try { const ev = await cat.publicGet(env.EVENTS_DB, m[1], now); return ev && !cat.isRace(ev.content) ? json({ event: strip(ev) }) : json({ error: "NOT_FOUND" }, 404); }
    catch { return unavailable(); }
  }
  if (PLACES_API.test(p)) {
    if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "METHOD" }, 405);
    let hidden, added;
    try { [hidden, added] = await Promise.all([hiddenPlaces(env.EVENTS_DB), addedPlaces(env.EVENTS_DB)]); } catch { return json({ error: "UNAVAILABLE" }, 503); }
    return json({ places: [...PLACES, ...added].map((pl) => ({ ...pl, hidden: hidden.has(pl.id) })) });
  }
  if ((m = REG.exec(p))) return registration(request, env, url, m[1], now);
  if ((m = PHOTO.exec(p))) {
    if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "METHOD" }, 405);
    try {
      const key = env.EVENTS_DB && (await cat.publicAfterPhotoKey(env.EVENTS_DB, m[1], m[2], now));
      const obj = key && env.MEDIA_BUCKET && (await env.MEDIA_BUCKET.get(key));
      if (!obj) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
      return new Response(request.method === "HEAD" ? null : obj.body, { headers: { "Content-Type": obj.httpMetadata?.contentType || "image/jpeg", "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" } });
    } catch { return new Response(null, { status: 404 }); }
  }
  if ((m = POSTER.exec(p))) {
    if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "METHOD" }, 405);
    try {
      const ev = env.EVENTS_DB && (await cat.publicGet(env.EVENTS_DB, m[1], now));
      // A race's poster belongs to its organiser: served only while the owner's tick says they allowed it (30 Dec 2026).
      const key = cat.isRace(ev?.content) ? (m[2] === "poster" && ev.content.posterOk === true ? ev.posterKey : null) : m[2] === "cover" ? ev?.coverKey : ev?.posterKey;
      const obj = key && env.MEDIA_BUCKET && (await env.MEDIA_BUCKET.get(key));
      if (!obj) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
      return new Response(obj.body, { headers: { "Content-Type": obj.httpMetadata?.contentType || "image/jpeg", "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" } });
    } catch { return new Response(null, { status: 404 }); }
  }
  // [Claude] 26 Dec 2026 (แมน picked "ลิงก์ขึ้นรูปของนัด", layout A): the share link of a club's run. Chats and Facebook
  // read its title and picture; a person who opens it goes on to the run's card on the Events page. Kept out of Google
  // (noindex, not in the sitemap), because a club's run has no NORX page (Brand Voice 5).
  if ((m = CLUB.exec(p)) && (request.method === "GET" || request.method === "HEAD")) {
    if (!env.EVENTS_DB) return pageUnavailable(request);
    let ev = null;
    try { ev = await cat.publicGet(env.EVENTS_DB, m[1], now); } catch { return pageUnavailable(request); }
    if (!ev || !cat.isOther(ev.content)) return env.ASSETS.fetch(request); // the site's own "page not found"
    if (!p.endsWith("/")) return Response.redirect(url.origin + p + "/" + url.search, 301);
    let saved = false;
    try { saved = !!(env.MEDIA_BUCKET && (await env.MEDIA_BUCKET.head(shareKey(ev.slug)))); } catch { /* no picture line then */ }
    return new Response(request.method === "HEAD" ? null : clubSharePage(ev, url.origin === PROD ? PROD : url.origin, saved),
      { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=60", "X-Robots-Tag": "noindex" } });
  }
  if ((m = PAGE.exec(p)) && (request.method === "GET" || request.method === "HEAD")) {
    // MOVE KIDS 2026: the old static page was taken out (แมน 23 Dec 2026: "ไม่ต้องเอามาใช้แล้วนะ มันเป็นระบบเก่า ให้มันจบไปเถอะ ใช้อันใหม่"),
    // so its link opens the meetup page from the new system. The old sign-up tables and API stay as they are.
    if (cat.RESERVED_SLUGS.has(m[1]) && m[1] !== "move-kids-2026") return null;
    const asset = await env.ASSETS.fetch(request);
    if (asset.status !== 404) return asset;
    let ev = null;
    // The database could not be read: say so with a 503 (search engines come back later), not the "page not found" page.
    // Codex QA P3 (26 Dec 2026): a missing database binding or a missing events table is "can't read" too, so also 503.
    // Only a database that answers and has no such run gives the 404 page.
    if (!env.EVENTS_DB) return pageUnavailable(request);
    try { ev = await cat.publicGet(env.EVENTS_DB, m[1], now); } catch { return pageUnavailable(request); }
    if (!ev || cat.isOther(ev.content) || cat.isRace(ev.content)) return asset; // another group's run or a race has no NORX page: its card links to the organiser's post
    if (!p.endsWith("/")) return Response.redirect(url.origin + p + "/" + url.search, 301);
    let hidden = new Set(), added = [];
    try { hidden = await hiddenPlaces(env.EVENTS_DB); } catch { /* the page still shows; a hidden place may show until the database answers */ }
    try { added = await addedPlaces(env.EVENTS_DB); } catch { /* the page still shows the checked library */ }
    // A meetup that is over points to the next one on the Events list (soonest first). If the list can't be read,
    // its button opens the Events page instead.
    let next = null;
    // Only a NORX run can be this page's Next Run: a club's Community Run is not ours (Brand Voice 5, fixed 23 Dec 2026 after the
    // DoiTung 5K club run showed up as "Next Run" under Doi Pang Khon). Club runs get their own line pointing to Local Run Clubs.
    if (ev.past) try {
      const list = (await cat.publicList(env.EVENTS_DB, now)).filter((e) => e.slug !== ev.slug);
      next = list.find((e) => !cat.isOther(e.content)) || null;
      if (!next && list.some((e) => cat.isOther(e.content))) ev = { ...ev, clubRuns: true };
    } catch { /* button opens /events/ */ }
    return new Response(request.method === "HEAD" ? null : renderEventPage(ev, url.origin === PROD ? PROD : url.origin, [...PLACES, ...added].filter((pl) => !hidden.has(pl.id)), next),
      { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=60" } });
  }
  return null;
}
const strip = ({ id, posterKey, coverKey, card, ...ev }) => ev;
const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** The share link page of a club's run: words and picture for chats and Facebook, then on to the card on the Events page.
 *  saved: a link picture has been drawn (1200x630). Without one the picture address falls back to the poster, if any. */
export function clubSharePage(ev, origin = PROD, saved = false) {
  const c = ev.content, url = origin + clubShareUrl(ev.slug), to = ev.past ? "/events/#others" : clubAnchor(ev.slug);
  const title = c.title + (c.organizer ? " · " + c.organizer : "");
  const time = c.startTime ? c.startTime + (c.endTime ? "–" + c.endTime : "") + " น." : "";
  const desc = ["COMMUNITY RUN", [c.date ? longDate(c.date) : "", time].filter(Boolean).join(" "), c.distanceKm ? c.distanceKm + " กม." : "",
    [c.place, c.area].filter(Boolean).join(" "), c.organizer ? "ข้อมูลจาก " + c.organizer : ""].filter(Boolean).join(" · ");
  const pic = saved || ev.poster ? origin + "/media/events/e/" + ev.slug + "/share" : "";
  const img = pic ? `<meta property="og:image" content="${esc(pic)}">${saved ? '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">' : ""}<meta property="og:image:alt" content="${esc(c.title)}"><meta name="twitter:image" content="${esc(pic)}">` : "";
  return `<!doctype html>
<html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)} | NORX</title><meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="NORX : Crafting Movement"><meta property="og:url" content="${esc(url)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">${img}
<meta name="twitter:card" content="${pic ? "summary_large_image" : "summary"}"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}">
<link rel="stylesheet" href="/events/events.css"></head>
<body><main id="main" style="max-width:640px;margin:0 auto;padding:72px 20px"><p class="registration-eyebrow">COMMUNITY RUN</p>
<h1 style="font-size:32px;line-height:1.15;margin:8px 0 12px;overflow-wrap:anywhere">${esc(c.title)}</h1>
<p>${esc(desc)}</p>
<p style="margin-top:20px"><a class="button" href="${esc(to)}">ดูนัดนี้ในหน้า Events</a></p></main>
<script>location.replace(${JSON.stringify(to).replace(/</g, "\\u003c")});</script></body></html>`;
}
/** A run page while the database can't be read (Phase 3 handover: 503, not 404). Plain words, a way on, no guesses. */
export const pageUnavailable = (request) => new Response(request.method === "HEAD" ? null : `<!doctype html>
<html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>เปิดหน้านัดไม่ได้ชั่วคราว | NORX</title><link rel="stylesheet" href="/events/events.css"></head>
<body><main id="main" style="max-width:640px;margin:0 auto;padding:72px 20px"><p class="registration-eyebrow">NORX : CRAFTING MOVEMENT</p>
<h1 style="font-size:32px;line-height:1.15;margin:8px 0 12px">เปิดหน้านัดนี้ไม่ได้ชั่วคราว</h1>
<p>ระบบมีปัญหาชั่วคราว ลองเปิดใหม่อีกครั้งในอีกสักครู่</p>
<p style="margin-top:20px"><a class="button" href="/events/">ดูนัดทั้งหมดที่หน้า Events</a></p></main></body></html>`,
  { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "60" } });

async function registration(request, env, url, slug, now) {
  const mode = writeMode(url, env);
  let ev;
  try { ev = env.EVENTS_DB && (await cat.publicGet(env.EVENTS_DB, slug, now)); }
  catch (e) { return noTable(e) ? json({ error: "NOT_FOUND" }, 404) : json({ error: "UNAVAILABLE" }, 503); }
  if (!ev) return json({ error: "NOT_FOUND" }, 404);
  if (request.method === "GET" || request.method === "HEAD") {
    const r = ev.registration;
    return json({ open: r.open && !!mode, full: r.full, closesAt: r.closesAt, spotsLeft: r.spotsLeft, preview: !mode, test: mode === "test",
      reason: ev.past ? "PAST" : r.full ? "FULL" : !r.open ? "CLOSED" : !mode ? "PREVIEW" : null, ...(ev.past ? { past: true } : {}) });
  }
  if (request.method !== "POST") return json({ error: "METHOD" }, 405);
  if (!mode) return json({ error: "PREVIEW" }, 403);
  if (request.headers.get("Origin") !== url.origin) return json({ error: "ORIGIN" }, 403);
  try {
    if (mode === "production") {
      const ip = request.headers.get("CF-Connecting-IP");
      if (!ip) return json({ error: "UNAVAILABLE" }, 503);
      const { success } = await env.REGISTRATION_LIMITER.limit({ key: "event:" + ip });
      if (!success) return json({ error: "RATE_LIMIT" }, 429);
    }
    const text = await request.text();
    if (text.length > 4096) return json({ error: "TOO_LARGE" }, 413);
    let body; try { body = JSON.parse(text); } catch { return json({ error: "BAD_REQUEST" }, 400); }
    const data = cat.cleanRegistration(body, cat.typeOf(ev.content));
    if (!data) return json({ error: "BAD_REQUEST" }, 400);
    const r = await cat.register(env.EVENTS_DB, slug, data, now);
    if (r.error) return json({ error: r.error }, r.error === "NOT_FOUND" ? 404 : r.error === "UNAVAILABLE" ? 503 : 409);
    return json({ reference: r.reference, again: !!r.again, test: mode === "test" }, r.again ? 200 : 201);
  } catch { return json({ error: "UNAVAILABLE" }, 503); }
}
