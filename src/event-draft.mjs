// [Claude] Draft preview for the owner (แมน, "ทำเลย" 22 Dec 2026; mockup approved 19 Dec 2026).
//   GET /admin/events/preview/<id>/   one meetup's page as it will look, whatever its status, with a bar that says so.
// Only norx-admin-access answers this on the real site, after the admin sign-in (Cloudflare Access) is checked.
// The public Worker answers one sample (/admin/events/preview/demo/) on preview sites only, so แมน can look without data.
import * as cat from "./event-catalog.mjs";
import { renderEventPage } from "./event-page.mjs";
import { PLACES } from "./places-library.mjs";
import { addedPlaces } from "./event-public.mjs";

export const DRAFT_PATH = /^\/admin\/events\/preview\/(\d{1,12}|demo)\/?$/;
const PROD = "https://norxcraftingmovement.com";
const headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "SAMEORIGIN" };
const text = (t, status) => new Response(t, { status, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });

async function hidden(db) {
  try { return new Set(((await db.prepare("SELECT place_id FROM place_hidden").all()).results || []).map((r) => r.place_id)); }
  catch { return new Set(); }
}
const page = (ev, origin, places, method) => new Response(method === "HEAD" ? null : renderEventPage(ev, origin, places, null, { draft: true }), { headers });

/** Real preview, for the admin Worker. The caller has already checked the owner's sign-in. */
export async function draftPreviewFetch(request, env, now = Date.now()) {
  const url = new URL(request.url), m = DRAFT_PATH.exec(url.pathname);
  if (!m || m[1] === "demo") return null;
  if (request.method !== "GET" && request.method !== "HEAD") return text("METHOD", 405);
  if (!url.pathname.endsWith("/")) return Response.redirect(url.origin + url.pathname + "/", 301);
  if (!env.EVENTS_DB) return text("ยังเปิดหน้าตัวอย่างไม่ได้ ระบบยังไม่ได้ต่อฐานข้อมูลกิจกรรม", 503);
  let ev;
  try { ev = await cat.adminPreview(env.EVENTS_DB, +m[1], now); } catch { return text("ยังเปิดหน้าตัวอย่างไม่ได้ ลองใหม่อีกครั้ง", 503); }
  if (!ev) return text("ไม่พบนัดนี้", 404);
  if (cat.isOther(ev.content)) return text("Community Run ไม่มีหน้าของ NORX ดูโพสต์ของคลับแทน", 404);
  const off = await hidden(env.EVENTS_DB);
  // Same places as the public page: the library plus the ones แมน added (table 0011), hidden ones left out.
  const added = await addedPlaces(env.EVENTS_DB);
  return page(ev, PROD, [...PLACES, ...added].filter((p) => !off.has(p.id)), request.method);
}

// Sample for preview sites (workers.dev / localhost) only. Facts are made up and say so; no database is read.
export const DEMO_EVENT = Object.freeze({
  id: 0, slug: "demo-draft-run", status: "draft", url: "/events/demo-draft-run/", poster: null, cover: null, past: false,
  startsAt: "2027-02-07T06:30:00+07:00", showUntil: "2027-02-07T23:59:59+07:00",
  registration: { open: false, full: false, closesAt: "2027-02-07T06:30:00+07:00", spotsLeft: null, signedUp: 0 },
  content: { type: "practice", title: "ตัวอย่าง GROUP RUN (ข้อมูลสมมติ)", kind: "trail", date: "2027-02-07", meetTime: "06:00", startTime: "06:30",
    distanceKm: 12, elevationM: 450, place: "จุดนัดตัวอย่าง", area: "เทิง เชียงราย", fit: "คนที่วิ่งเทรลได้ 10 กม. ขึ้นไป",
    description: "หน้านี้เป็นตัวอย่างบนเว็บทดสอบ ข้อมูลทั้งหมดเป็นข้อมูลสมมติ", bringItems: ["water", "food", "medicine"], schedule: [],
    nearbyNote: "ตัวอย่างการจัดวาง Local Guide ไม่ใช่ร้านจริงหรือพิกัดที่แนะนำ",
    meetPoint: "19.9, 99.6",
    nearby: [{ kind: "cafe", name: "คาเฟ่ตัวอย่าง", point: "19.903, 99.6", where: "พื้นที่ตัวอย่าง", source: "https://example.com/cafe", checked: "2027-01-02" },
      { kind: "food", name: "ร้านอาหารตัวอย่าง", point: "19.91, 99.6", where: "พื้นที่ตัวอย่าง" },
      { kind: "stay", name: "ที่พักตัวอย่าง", point: "19.901, 99.6", where: "พื้นที่ตัวอย่าง", source: "https://example.com/stay", checked: "2027-01-02" },
      { kind: "stay", name: "ที่พักตัวอย่าง (ยังไม่ทราบพิกัด)" }] },
});
export async function draftDemoFetch(request, env) {
  const url = new URL(request.url), m = DRAFT_PATH.exec(url.pathname);
  if (!m || m[1] !== "demo" || url.origin === PROD || env.EVENT_ADMIN_DEMO !== "1") return null;
  if (request.method !== "GET" && request.method !== "HEAD") return text("METHOD", 405);
  return page(DEMO_EVENT, url.origin, [], request.method);
}
