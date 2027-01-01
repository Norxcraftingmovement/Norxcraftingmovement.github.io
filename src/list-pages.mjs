// [Claude] 1 Jan 2027, SEO task (Luna's audit, แมน "ส่ง + ใช้ 2027"): Race Calendar and Run Clubs go out with their
// list already in the first HTML, plus schema.org data, so Google reads the races and clubs without running the page's
// script. The browser script (races-live.mjs / clubs-live.mjs) reads the same list from the page and only redraws on a
// filter tap. If the database can't be read, the static page goes out as it is and the script asks the API, as before.
// The title's year follows Thai time (แมน chose ค.ศ., "2027"), so it moves on by itself on 1 Jan.
import * as cat from "./event-catalog.mjs";
import { publicClubs } from "./run-clubs-public.mjs";
import { RACES_DEMO, wantsRacesDemo } from "./races-demo.mjs";
import { CLUBS_DEMO, wantsClubsDemo } from "./clubs-demo.mjs";
import { raceListHtml, racesLd, cleanRaces } from "../events/races/race-card.mjs";
import { clubListHtml, clubsLd, cleanClubs } from "../events/clubs/club-card.mjs";

const PROD = "https://norxcraftingmovement.com";
const thaiYear = (now) => new Date(now + 7 * 3600e3).getUTCFullYear();
// JSON inside <script>: no "<" so no "</script>" can end it early.
const safeJson = (v) => JSON.stringify(v).replace(/</g, "\\u003c");
const ld = (items) => (items.length ? '<script type="application/ld+json">' + safeJson(items.length === 1 ? items[0] : items) + "</script>" : "");

/** Race Calendar HTML with the races drawn in. Exported for tests. */
export function renderRacesPage(html, races, now, origin = PROD) {
  let s = html.replace(/(<title>[^<]*?ปฏิทินงานวิ่งเชียงราย )\d{4}/, "$1" + thaiYear(now));
  if (!races.length) return s.replace(/(<p class="rc-state" id="rc-state" role="status">)[^<]*(<\/p>)/, "$1ตอนนี้ยังไม่มีงานแข่งในปฏิทิน$2");
  const { html: list, withPh } = raceListHtml(races);
  s = s.replace('<div class="rc-filters" id="rc-filters" hidden>', '<div class="rc-filters" id="rc-filters">')
    .replace('<p class="rc-state" id="rc-state" role="status">กำลังโหลดปฏิทิน</p>', '<p class="rc-state" id="rc-state" role="status" hidden></p>')
    .replace('<div class="rc-list" id="rc-list"></div>', () => '<div class="rc-list' + (withPh ? " with-ph" : "") + '" id="rc-list">' + list + "</div>"
      + '<script type="application/json" id="rc-data">' + safeJson({ races }) + "</script>" + ld(racesLd(races, origin)));
  return s;
}

/** Run Clubs HTML with the clubs drawn in. Exported for tests. */
export function renderClubsPage(html, clubs, origin = PROD) {
  if (!clubs.length) return html.replace(/(<p class="rc-state" id="cb-state" role="status">)[^<]*(<\/p>)/, "$1ตอนนี้ยังไม่มีคลับในหน้านี้$2");
  return html.replace('<div class="rc-filters" id="cb-filters" hidden>', '<div class="rc-filters" id="cb-filters">')
    .replace('<p class="rc-state" id="cb-state" role="status">กำลังโหลดรายชื่อคลับ</p>', '<p class="rc-state" id="cb-state" role="status" hidden></p>')
    .replace('<p class="cb-count" id="cb-count" hidden></p>', '<p class="cb-count" id="cb-count">' + clubs.length + " คลับ</p>")
    .replace('<div class="cb-list" id="cb-list"></div>', () => '<div class="cb-list" id="cb-list">' + clubListHtml(clubs, origin) + "</div>"
      + '<script type="application/json" id="cb-data">' + safeJson({ clubs }) + "</script>" + ld(clubsLd(clubs, origin)));
}

const PAGES = { "/events/races/": "races", "/events/clubs/": "clubs" };

/** Worker route for /events/races/ and /events/clubs/ (run_worker_first). Returns null for any other path. */
export async function listPageFetch(request, env, now = Date.now()) {
  const url = new URL(request.url), which = PAGES[url.pathname];
  if (!which) return null;
  if (!env.ASSETS) return null;
  if (request.method !== "GET") return env.ASSETS.fetch(request);
  const asset = await env.ASSETS.fetch(new Request(url.toString(), { method: "GET", headers: { Accept: "text/html" } }));
  if (asset.status !== 200 || !(asset.headers.get("Content-Type") || "").includes("text/html")) return env.ASSETS.fetch(request);
  const html = await asset.text();
  let out = html, cache = "public, max-age=60";
  try {
    if (which === "races") {
      const demo = wantsRacesDemo(url);
      if (!demo && !env.EVENTS_DB) throw new Error("no db");
      const races = cleanRaces(demo ? RACES_DEMO : await cat.publicRaces(env.EVENTS_DB, now));
      out = renderRacesPage(html, races, now, url.origin);
      if (demo) cache = "no-store";
    } else {
      const demo = wantsClubsDemo(url);
      if (!demo && !env.EVENTS_DB) throw new Error("no db");
      const clubs = cleanClubs(demo ? CLUBS_DEMO : await publicClubs(env.EVENTS_DB, now));
      out = renderClubsPage(html, clubs, url.origin);
      if (demo) cache = "no-store";
    }
  } catch { out = html; cache = "no-store"; } // unknown, not empty: the page's script asks the API
  const headers = new Headers(asset.headers);
  headers.delete("ETag"); headers.delete("Content-Length");
  headers.set("Cache-Control", cache);
  return new Response(out, { status: 200, headers });
}
