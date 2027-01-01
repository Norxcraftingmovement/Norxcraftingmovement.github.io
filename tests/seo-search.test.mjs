// [Claude] 1 Jan 2027, SEO task (Luna's audit; แมน "ส่ง + ใช้ 2027"): Race Calendar and Run Clubs carry their list and
// schema.org data in the first HTML; titles follow search words (Chiang Rai), no "จัด", no noindex. Everything here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { listPageFetch, renderRacesPage } from "../src/list-pages.mjs";
import { eventPublicFetch } from "../src/event-public.mjs";
import { raceListHtml, cleanRaces } from "../events/races/race-card.mjs";
import { clubListHtml, cleanClubs } from "../events/clubs/club-card.mjs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
function d1(s) {
  const stmt = (sql, a = []) => ({ bind: (...b) => stmt(sql, b), first: async () => s.prepare(sql).get(...a) ?? null,
    all: async () => ({ results: s.prepare(sql).all(...a) }), run: async () => ({ success: true, meta: { changes: s.prepare(sql).run(...a).changes } }) });
  return { prepare: (sql) => stmt(sql) };
}
const NOW = Date.parse("2027-01-05T10:00:00+07:00");
const ORIGIN = "https://norxcraftingmovement.com";
const PAGES = { "/events/races/": read("events/races/index.html"), "/events/clubs/": read("events/clubs/index.html") };
function setup({ clubs = true } = {}) {
  const s = new DatabaseSync(":memory:");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql") && !f.startsWith("0007")).sort())
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  const add = (slug, content, poster = null) => s.prepare("INSERT INTO events(slug,status,registration_open,starts_at,content,poster_key,created_at,updated_at) VALUES (?,'published',0,?,?,?,'t','t')")
    .run(slug, content.date + "T06:00:00+07:00", JSON.stringify(content), poster);
  const race = (o) => ({ type: "race", raceType: "road", distances: [21.1, 10], registrationUrl: "https://example.com/r", area: "อ.เมือง", province: "เชียงราย", ...o });
  add("race-a", race({ title: "ฮาล์ฟสมมติ </script><b>x</b>", date: "2027-02-07", organizer: "ทีมสมมติ", posterOk: true }), "event-system/race-a/poster-1.jpg");
  add("race-b", race({ title: "เทรลสมมติ", raceType: "trail", date: "2027-01-20", eventStatus: "postponed", previousDate: "2027-01-10" }));
  if (clubs) s.prepare("INSERT INTO run_clubs (slug,name,data,visible,logo_key,sort_name,created_at,updated_at) VALUES (?,?,?,?,?,?,'t','t')")
    .run("club-a", "คลับสมมติ A", JSON.stringify({ district: "เทิง", kinds: ["trail"], beginners: true, schedule: [{ day: "sat", time: "06:00", place: "จุดสมมติ" }], facebook: "https://www.facebook.com/a", checkedOn: "2026-12-28" }), 1, null, "คลับสมมติ A");
  const ASSETS = { fetch: async (r) => { const p = new URL(r.url).pathname; return PAGES[p] ? new Response(PAGES[p], { headers: { "Content-Type": "text/html; charset=utf-8", ETag: "x" } }) : new Response("nf", { status: 404 }); } };
  return { env: { EVENTS_DB: d1(s), ASSETS } };
}
const get = (env, path, now = NOW) => listPageFetch(new Request(ORIGIN + path), env, now);
const lds = (h) => [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));

test("Race Calendar: races in the first HTML, filters shown, no loading line, same cards as the browser draws", async () => {
  const { env } = setup();
  const r = await get(env, "/events/races/"); assert.equal(r.status, 200);
  assert.equal(r.headers.get("Cache-Control"), "public, max-age=60"); assert.equal(r.headers.get("ETag"), null);
  const h = await r.text();
  assert.match(h, /<div class="rc-filters" id="rc-filters">/); assert.match(h, /<p class="rc-state" id="rc-state" role="status" hidden><\/p>/);
  assert.match(h, /เทรลสมมติ/); assert.match(h, /ดูหน้าสมัคร/); assert.match(h, /เลื่อนวัน/);
  assert.doesNotMatch(h, /<\/script><b>x/, "a race title can't end a script or add tags");
  const api = (await (await eventPublicFetch(new Request(ORIGIN + "/api/events/races"), env, NOW)).json()).races;
  const same = raceListHtml(cleanRaces(api)).html;
  assert.ok(h.includes(same), "server cards = the cards races-live.mjs draws from the API");
  const data = JSON.parse(h.match(/<script type="application\/json" id="rc-data">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(data.races.map((x) => x.slug), ["race-b", "race-a"]);
});
test("Race Calendar: one SportsEvent per race from the calendar's own facts", async () => {
  const { env } = setup();
  const [events] = lds(await (await get(env, "/events/races/")).text());
  assert.equal(events.length, 2);
  const b = events[0], a = events[1];
  assert.equal(b["@type"], "SportsEvent"); assert.equal(b.startDate, "2027-01-20"); assert.equal(b.eventStatus, "https://schema.org/EventRescheduled");
  assert.equal(b.previousStartDate, "2027-01-10"); assert.equal(b.location.address.addressRegion, "เชียงราย"); assert.equal(b.url, "https://example.com/r");
  assert.equal(a.image[0], ORIGIN + "/media/events/e/race-a/poster"); assert.equal(a.organizer.name, "ทีมสมมติ");
  assert.equal(b.image, undefined, "no poster, no image");
});
test("Race Calendar title year follows Thai time, and the static file says 2027", async () => {
  assert.match(PAGES["/events/races/"], /<title>ปฏิทินงานวิ่งเชียงราย 2027 · Race Calendar — NORX<\/title>/);
  assert.match(renderRacesPage(PAGES["/events/races/"], [], Date.parse("2027-12-31T17:30:00Z")), /ปฏิทินงานวิ่งเชียงราย 2028 ·/);
  assert.match(renderRacesPage(PAGES["/events/races/"], [], Date.parse("2027-12-31T16:30:00Z")), /ปฏิทินงานวิ่งเชียงราย 2027 ·/);
});
test("database can't be read: the static page goes out unchanged (the script asks the API), not an empty calendar", async () => {
  const { env } = setup();
  env.EVENTS_DB = { prepare: () => { throw new Error("down"); } };
  for (const p of ["/events/races/", "/events/clubs/"]) {
    const r = await get(env, p); assert.equal(r.status, 200); assert.equal(r.headers.get("Cache-Control"), "no-store");
    assert.equal(await r.text(), PAGES[p]);
  }
  delete env.EVENTS_DB;
  assert.equal(await (await get(env, "/events/races/")).text(), PAGES["/events/races/"]);
});
test("Run Clubs: clubs in the first HTML with count, data and SportsOrganization; none = the empty line, no loading", async () => {
  const { env } = setup();
  const h = await (await get(env, "/events/clubs/")).text();
  assert.match(h, /<p class="cb-count" id="cb-count">1 คลับ<\/p>/); assert.match(h, /คลับสมมติ A/); assert.match(h, /ทุกวันเสาร์/);
  const api = (await (await eventPublicFetch(new Request(ORIGIN + "/api/events/clubs"), env, NOW)).json()).clubs;
  assert.ok(h.includes(clubListHtml(cleanClubs(api), ORIGIN)), "server cards = the cards clubs-live.mjs draws");
  const [org] = lds(h); assert.equal(org["@type"], "SportsOrganization"); assert.equal(org.address.addressLocality, "เทิง");
  assert.deepEqual(org.sameAs, ["https://www.facebook.com/a"]);
  const none = await (await get(setup({ clubs: false }).env, "/events/clubs/")).text();
  assert.match(none, /ตอนนี้ยังไม่มีคลับในหน้านี้/); assert.doesNotMatch(none, /กำลังโหลดรายชื่อคลับ/); assert.doesNotMatch(none, /application\/ld\+json/);
});
test("other paths and methods pass through", async () => {
  const { env } = setup();
  assert.equal(await listPageFetch(new Request(ORIGIN + "/events/"), env, NOW), null);
  const head = await listPageFetch(new Request(ORIGIN + "/events/races/", { method: "HEAD" }), env, NOW);
  assert.equal(head.status, 200);
});
test("the Worker runs first on both list pages", () => {
  const w = read("wrangler.jsonc");
  for (const p of ['"/events/races/"', '"/events/clubs/"']) assert.ok(w.includes(p), p);
  assert.match(read("src/events-worker.mjs"), /listPageFetch\(request, env\)/);
});
test("search titles and descriptions: Chiang Rai words, one of each, canonical, no noindex, no จัด", () => {
  const want = {
    "index.html": "NORX : Crafting Movement · คอมมูนิตี้วิ่งเชียงราย",
    "events/index.html": "นัดวิ่งเชียงราย ถนนและเทรล · Events — NORX",
    "events/races/index.html": "ปฏิทินงานวิ่งเชียงราย 2027 · Race Calendar — NORX",
    "events/clubs/index.html": "กลุ่มวิ่งเชียงราย · Run Clubs — NORX",
  };
  for (const [f, title] of Object.entries(want)) {
    const h = read(f), head = h.slice(0, h.indexOf("</head>"));
    assert.equal((head.match(/<title>/g) || []).length, 1, f); assert.ok(head.includes("<title>" + title + "</title>"), f);
    assert.equal((head.match(/<meta name="description"/g) || []).length, 1, f);
    assert.match(head, /<link rel="canonical" href="https:\/\/norxcraftingmovement\.com\//, f);
    assert.doesNotMatch(head, /noindex/i, f);
    assert.doesNotMatch(head.match(/<meta name="description" content="([^"]*)"/)[1], /จัด/, f);
  }
  assert.match(read("src/journal-public.mjs"), /title: "เรื่องวิ่งถนนและเทรลเชียงราย · Journal — NORX"/);
});
test("homepage: Organization + WebSite data; Community shares as itself", () => {
  const [g] = lds(read("index.html"));
  const org = g["@graph"].find((x) => x["@type"] === "Organization");
  assert.equal(org.name, "NORX : Crafting Movement"); assert.equal(org.url, ORIGIN + "/");
  assert.ok(org.sameAs.every((u) => u.startsWith("https://")));
  const c = read("community/index.html");
  assert.match(c, /<meta property="og:title" content="Community — NORX : Crafting Movement">/);
  assert.match(c, /<meta property="og:url" content="https:\/\/norxcraftingmovement\.com\/community\/">/);
});
