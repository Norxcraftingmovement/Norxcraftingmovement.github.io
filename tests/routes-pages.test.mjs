// [Claude] 2 Jan 2027: Routes pages (/routes/, /routes/<slug>/), the homepage Running Routes parts, the sitemap entries and
// the event link. Routes are แมน's 12 GPX files; owner data (level, guide, hidden) comes from /admin tables that may not exist yet.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { routesFetch, routeState, mergeRoute, listMain, routeMain, homeSection, startRow, areaDots, ROUTE_SLUGS, LEVELS, routesSitemap } from "../src/routes-public.mjs";
import { ROUTE_LIST } from "../src/routes-data.mjs";
import { liveRoutes } from "../src/home-next-run.mjs";
import { cleanContent } from "../src/event-catalog.mjs";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
function d1(s) {
  const stmt = (sql, a = []) => ({ bind: (...b) => stmt(sql, b), first: async () => s.prepare(sql).get(...a) ?? null,
    all: async () => ({ results: s.prepare(sql).all(...a) }), run: async () => ({ success: true, meta: { changes: s.prepare(sql).run(...a).changes } }) });
  return { prepare: (sql) => stmt(sql) };
}
function setup({ routes = true } = {}) {
  const s = new DatabaseSync(":memory:");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql") && !f.startsWith("0007")).sort()) {
    if (!routes && f.startsWith("0016")) continue;
    s.exec(read("migrations/events/" + f));
  }
  return { s, db: d1(s) };
}
const SHELL = read("assets/routes/shell.html");
const ASSETS = { fetch: async (r) => {
  const u = new URL(r.url);
  if (u.pathname === "/assets/routes/shell.html") return new Response(null, { status: 307, headers: { Location: "/assets/routes/shell" } });
  if (u.pathname === "/assets/routes/shell") return new Response(SHELL, { headers: { "Content-Type": "text/html" } });
  return new Response("no", { status: 404 });
} };
const get = (path, env, method = "GET") => routesFetch(new Request("https://norxcraftingmovement.com" + path, { method }), { ASSETS, ...env });
const NO_ARROWS = (s, m) => assert.doesNotMatch(s, /[→←↗↘↓↑➜➔⟶]/, m);

test("12 routes from แมน's GPX files, each with a map, a clean GPX copy and a level from the approved draft", () => {
  assert.equal(ROUTE_LIST.length, 12);
  for (const r of ROUTE_LIST) {
    assert.ok(existsSync(new URL("../assets/routes/map/" + r.slug + ".svg", import.meta.url)), r.slug + " map");
    const g = read("assets/routes/gpx/" + r.slug + ".gpx");
    assert.doesNotMatch(g, /<time>|hr>|<extensions>|Garmin Connect/, r.slug + " GPX has no time, heart rate or device");
    assert.ok(LEVELS[r.level], r.slug);
    assert.ok(r.km > 1 && r.km < 60 && r.up >= 0, r.slug);
  }
  // guide needed (แมน 2 Jan: ปางขอน 20K แม่สลอง 38K ผาหมี 18K + ลิไข่ 13K)
  assert.deepEqual(ROUTE_LIST.filter((r) => r.guide).map((r) => r.slug).sort(), ["likhai-13k", "maesalong-38k", "pangkhon-20k", "phamee-18k"]);
  assert.deepEqual(LEVELS.easy.text, "ทางเรียบ ไม่มีช่วงชันยาว วิ่งได้เกือบตลอด มือใหม่มาได้");
});

test("list page: without the owner tables every route shows, grouped by area, with both filters and no arrows", async () => {
  const { db } = setup({ routes: false });
  const r = await get("/routes/", { EVENTS_DB: db });
  assert.equal(r.status, 200);
  const h = await r.text();
  assert.equal((h.match(/class="rt-row"/g) || []).length, 12);
  assert.equal((h.match(/class="ra-pin/g) || []).length, 5, "five areas on the map");
  assert.match(h, /data-g="type" data-v="trail"/); assert.match(h, /data-g="level" data-v="hard"/);
  assert.match(h, /<link rel="canonical" href="https:\/\/norxcraftingmovement\.com\/routes\/">/);
  assert.match(h, /"@type":"ItemList"/);
  NO_ARROWS(h.slice(h.indexOf("<main")), "no arrows (แมน)");
  assert.doesNotMatch(h.slice(h.indexOf("<main"), h.indexOf("</main>")), /จัด/, "no จัด (แมน 24 Dec)");
  const sel = await (await get("/routes/?area=theng", { EVENTS_DB: db })).text();
  assert.match(sel, /class="ra-pin is-on"[^>]*data-area="theng"|data-area="theng"[^>]*class="ra-pin is-on"/);
  assert.equal((await get("/routes", { EVENTS_DB: db })).status, 301);
});

test("a hidden route leaves the list, the map counts, the sitemap and its own page (404, noindex)", async () => {
  const { s, db } = setup();
  s.prepare("INSERT INTO route_info(slug,data,visible,updated_at) VALUES (?,?,0,?)").run("khaokhwai", "{}", "2027-01-02T00:00:00Z");
  const h = await (await get("/routes/", { EVENTS_DB: db })).text();
  assert.equal((h.match(/class="rt-row"/g) || []).length, 11);
  assert.doesNotMatch(h, /href="\/routes\/khaokhwai\/"/);
  const one = await get("/routes/khaokhwai/", { EVENTS_DB: db });
  assert.equal(one.status, 404); assert.match(await one.text(), /noindex/);
  assert.ok(!(await routesSitemap(db)).some((x) => x.slug === "khaokhwai"));
});

test("route page: owner data shows (level, guide box, start, stops), text is escaped, GPX and Maps buttons, JSON-LD place", async () => {
  const { s, db } = setup();
  s.prepare("INSERT INTO route_info(slug,data,visible,updated_at) VALUES (?,?,1,?)").run("likhai-13k", JSON.stringify({
    level: "hard", guideNote: "ทักเพจก่อน <script>", startNote: "ลานวัด", parking: "จอดข้างศาลา", checkedOn: "2026-12-20",
    stops: [{ km: 6.2, kind: "water", text: "ร้านค้าหมู่บ้าน" }, { km: 99, kind: "care", text: "เกินระยะ" }] }), "2027-01-02T00:00:00Z");
  const r = await get("/routes/likhai-13k/", { EVENTS_DB: db });
  assert.equal(r.status, 200);
  const h = await r.text(), main = h.slice(h.indexOf("<main"), h.indexOf("</main>"));
  assert.match(main, /<h1>ลิไข่ 13K<\/h1>/);
  assert.match(main, /ยาก/); assert.match(main, /ทักเพจก่อน &lt;script&gt;/); assert.doesNotMatch(main, /<script>/);
  assert.match(main, /ลานวัด/); assert.match(main, /จอดข้างศาลา/); assert.match(main, /ร้านค้าหมู่บ้าน/); assert.doesNotMatch(main, /เกินระยะ/, "a stop past the finish is dropped");
  assert.doesNotMatch(main, /likhai-13k\.gpx/); // guide route: no GPX, contact NORX (แมน 2 Jan 16:02)
  assert.match(main, /ทักเพจ NORX เพื่อขอคนนำทาง/);
  assert.match(main, /href="https:\/\/www\.google\.com\/maps\/dir\/\?api=1&amp;destination=20\.047840,99\.822910"/);
  assert.match(main, /rt-guide/, "guide box on a guide route");
  assert.match(h, /<meta property="og:image" content="https:\/\/norxcraftingmovement\.com\/assets\/routes\/og\/likhai-13k\.jpg\?v=2">/);
  assert.match(h, /"@type":"Place"[^<]*"latitude":20\.04784/);
  NO_ARROWS(main, "no arrows"); assert.doesNotMatch(main, /จัด/);
  assert.equal((await get("/routes/likhai-13k", { EVENTS_DB: db })).status, 301);
  assert.equal((await get("/routes/nope/", { EVENTS_DB: db })).status, 404);
  assert.equal((await get("/routes/likhai-13k/", { EVENTS_DB: db }, "POST")).status, 405);
});

test("area hosts and places: only clubs shown on Run Clubs and library places that are not hidden", async () => {
  const { s, db } = setup();
  s.prepare("INSERT INTO run_clubs(slug,name,sort_name,data,visible,created_at,updated_at) VALUES (?,?,?,?,?,?,?)").run("theng-runners", "Theng Runners", "theng runners", "{}", 1, "x", "x");
  s.prepare("INSERT INTO run_clubs(slug,name,sort_name,data,visible,created_at,updated_at) VALUES (?,?,?,?,?,?,?)").run("hidden-club", "Hidden Club", "hidden club", "{}", 0, "x", "x");
  s.prepare("INSERT INTO route_areas(area,data,updated_at) VALUES (?,?,?)").run("theng", JSON.stringify({ clubs: ["theng-runners", "hidden-club", "../x"], places: [] }), "x");
  const h = await (await get("/routes/theng-10k/", { EVENTS_DB: db })).text();
  assert.match(h, /href="\/events\/clubs\/#club-theng-runners"[^>]*>Theng Runners</);
  assert.doesNotMatch(h, /Hidden Club/);
  const none = await (await get("/routes/pangkhon-12k/", { EVENTS_DB: db })).text();
  assert.doesNotMatch(none, /rt-places/, "no picked places: the section is hidden");
});

test("a NORX run can name a route: checked against the list, shown on the event page and in Run with us", async () => {
  const base = { type: "event", title: "ทดสอบ", kind: "trail", date: "2027-02-07", distanceKm: 12.9 };
  assert.equal(cleanContent({ ...base, routeSlug: "likhai-13k" }).routeSlug, "likhai-13k");
  assert.throws(() => cleanContent({ ...base, routeSlug: "made-up" }), /เลือกเส้นทางจากรายการ/);
  assert.equal(cleanContent(base).routeSlug, "");
  assert.match(read("src/event-page.mjs"), /ดูแผนที่ \$\{esc\(ROUTE_NAMES\[c\.routeSlug\]\.name\)\} และโหลด GPX/);
});

test("homepage: Running Routes after Local Run Clubs and before Race Calendar, Start here 01, live counts follow hidden routes", () => {
  const s = read("index.html");
  const clubs = s.indexOf('<section id="clubs"'), routes = s.indexOf('<section id="routes"'), races = s.indexOf('<section id="races"');
  assert.ok(clubs > 0 && clubs < routes && routes < races);
  const sec = s.slice(routes, s.indexOf("</section>", routes));
  assert.match(sec, /<b>\(02\)<\/b>\/ Running routes/); assert.match(sec, /<a class="hf-btn" href="\/routes\/" data-internal>ดูเส้นทางทั้งหมด<\/a>/);
  assert.match(sec, /<b>12<\/b><span>Routes<\/span><\/div><div class="cx-st"><b>05<\/b><span>Areas<\/span>/); NO_ARROWS(sec);
  assert.equal((sec.match(/class="ra-pin/g) || []).length, 5); assert.equal((sec.match(/data-pick="/g) || []).length, 5, "area index 01–05 (mockup)");
  assert.equal((sec.match(/data-area-card="/g) || []).length, 5); assert.match(sec, /<a href="\/routes\/likhai-13k\/">/, "area rows link to the route");
  assert.match(s, /<link rel="stylesheet" href="\/assets\/routes\/routes\.css\?v=15">/);
  const rs = ROUTE_LIST.map((r) => mergeRoute(r, null));
  for (const r of rs) if (r.area === "khaokhwai") r.visible = false;
  const live = liveRoutes(s, rs);
  assert.match(live, /<b>11<\/b><span>Routes<\/span><\/div><div class="cx-st"><b>04<\/b><span>Areas<\/span>/); assert.match(live, /data-hf="routes">11 เส้น/);
  const off = liveRoutes(s, rs.map((r) => ({ ...r, visible: false })));
  assert.doesNotMatch(off, /<section id="routes"|href="\/routes\/" data-internal><span class="hf-n"/, "nothing shown: no section, no row");
});

test("map dots: one per area, far enough apart to tap (44px at phone width)", () => {
  const dots = areaDots(ROUTE_LIST.map((r) => mergeRoute(r, null)));
  assert.equal(dots.length, 5);
  for (let i = 0; i < dots.length; i++) for (let j = i + 1; j < dots.length; j++) assert.ok(Math.hypot(dots[i].x - dots[j].x, dots[i].y - dots[j].y) >= 79, dots[i].id + "/" + dots[j].id);
});

test("site wiring: worker route, run_worker_first, menu and footer, club anchors", () => {
  assert.match(read("src/events-worker.mjs"), /const routes = await routesFetch\(request, env\);/);
  const w = read("wrangler.jsonc"); assert.match(w, /"\/routes",\s*"\/routes\/\*"/);
  assert.match(read("events/clubs/club-card.mjs"), /id="club-' \+ c\.slug/);
  assert.match(read("assets/routes/routes.js"), /ใช้สองนิ้วเพื่อเลื่อนแผนที่|ra-hint/);
});

test("guide routes give no GPX file: no download button, the file URL answers 404, other routes still serve it (แมน 2 Jan 16:02)", async () => {
  const { s, db } = setup();
  const served = [];
  const A = { fetch: async (r) => { served.push(new URL(r.url).pathname); return new Response("<gpx/>", { headers: { "content-type": "application/gpx+xml" } }); } };
  const gpx = (slug) => routesFetch(new Request("https://norxcraftingmovement.com/assets/routes/gpx/" + slug + ".gpx"), { ASSETS: A, EVENTS_DB: db });
  for (const slug of ["likhai-13k", "maesalong-38k", "pangkhon-20k", "phamee-18k"]) {
    const r = await gpx(slug);
    assert.equal(r.status, 404, slug);
    const page = await (await get("/routes/" + slug + "/", { EVENTS_DB: db })).text();
    assert.doesNotMatch(page, /\.gpx"/, slug + " page has no GPX link");
    assert.match(page, /ทักเพจ NORX เพื่อขอคนนำทาง/, slug);
  }
  assert.equal(served.length, 0, "no guide GPX reached the file store");
  const ok = await gpx("theng-5k");
  assert.equal(ok.status, 200);
  assert.deepEqual(served, ["/assets/routes/gpx/theng-5k.gpx"]);
  assert.match(await (await get("/routes/theng-5k/", { EVENTS_DB: db })).text(), /theng-5k\.gpx/);
  // the owner turns the guide off in /admin: the file opens; turns it on for an easy route: it closes
  s.prepare("INSERT INTO route_info (slug,data,visible,updated_at) VALUES ('likhai-13k','{\"guide\":false}',1,'x'),('theng-5k','{\"guide\":true}',1,'x')").run();
  assert.equal((await gpx("likhai-13k")).status, 200);
  assert.equal((await gpx("theng-5k")).status, 404);
  assert.equal((await gpx("no-such-route")).status, 404);
  // Codex #148: other spellings of a guide file's address answer 404 too and never reach the file store
  served.length = 0;
  for (const path of ["/assets/routes/gpx/theng-5k%2Egpx", "/assets/routes/gpx/THENG-5K.gpx", "/assets//routes/gpx/theng-5k.gpx", "/assets/routes/gpx%2Ftheng-5k.gpx", "/assets/routes/GPX/theng-5k.gpx"]) {
    const r = await routesFetch(new Request("https://norxcraftingmovement.com" + path), { ASSETS: A, EVENTS_DB: db });
    assert.equal(r && r.status, 404, path);
  }
  assert.equal(served.length, 0);
  assert.match(read("wrangler.jsonc"), /"\/assets\/routes\/gpx\/\*"/);
});

test("routes discovery keeps all 100 dummy paths in SSR and adds search, area, distance, and load-more controls", () => {
  const sample = ROUTE_LIST[0];
  const synthetic = Array.from({ length: 100 }, (_, i) => ({
    ...sample, slug: "qa-route-" + i, name: "เส้นทางทดสอบ " + i, en: "Test route " + i, km: i + 1,
  }));
  const h = listMain(synthetic, {}, new Map(), { sel: sample.area });
  assert.equal((h.match(/class="rt-row"/g) || []).length, 100);
  assert.equal((h.match(/href="\/routes\/qa-route-\d+\//g) || []).length, 200, "both the map preview and directory keep real anchors");
  assert.match(h, /data-route-q/); assert.match(h, /data-route-area/); assert.match(h, /data-route-distance/);
  assert.match(h, /data-route-pages hidden/); assert.match(h, /data-route-more hidden/);
  const folded = listMain(synthetic, {}, new Map());
  assert.match(folded, /<details data-area-fold="[^"]+"><summary/);
  assert.doesNotMatch(folded, /<details data-area-fold="[^"]+" open>/);
  assert.equal((folded.match(/class="rt-row"/g) || []).length, 100);
  assert.match(h, /<details data-area-fold="[^"]+" open><summary/);
  assert.match(h, /data-km="100"/); assert.match(h, /data-search="[^"]*Test route 99/);
  assert.match(h, /data-pick="" aria-label="ทุกพื้นที่"/);
  assert.match(h, /class="cx-more"[^>]+href="#all-h" hidden/);
});
