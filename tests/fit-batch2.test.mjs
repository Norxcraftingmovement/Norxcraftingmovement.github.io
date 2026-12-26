// [Claude] รอบเก็บความเข้ากัน ชุด 2 "นัด 1 ครั้งมีหน้าเดียว" (แมน "ตามที่แนะนำทั้ง 7 ข้อ", 23 Dec 2026). All event data here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import worker from "../src/events-worker.mjs";
import * as cat from "../src/event-catalog.mjs";
import { renderHome, renderFieldNotes, renderClubs } from "../src/home-next-run.mjs";
import { renderCommunity } from "../src/event-community.mjs";

const PROD = "https://norxcraftingmovement.com";
const MADE = Date.parse("2027-01-01T08:00:00+07:00");
const AFTER = Date.parse("2027-01-12T09:00:00+07:00");
let clock = MADE;
const realNow = Date.now; test.before(() => { Date.now = () => clock; }); test.after(() => { Date.now = realNow; });
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const HOME = read("index.html"), EVENTS = read("events/index.html"), COMMUNITY = read("community/index.html");
function d1(s) {
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), first: async () => s.prepare(sql).get(...a) ?? null, all: async () => ({ results: s.prepare(sql).all(...a) }), run: async () => ({ meta: { changes: s.prepare(sql).run(...a).changes } }) });
  return { prepare: (sql) => st(sql) };
}
function setup() {
  clock = MADE;
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) {
    if (f.startsWith("0007")) continue;
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  }
  const env = { EVENTS_DB: d1(s), EVENTS_REGISTRATION_OPEN: "0", MEDIA_BUCKET: { get: async () => null }, ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } };
  return { env, db: env.EVENTS_DB, raw: s };
}
const content = (o = {}) => ({ title: "ทดสอบ นัดสมมติ", subtitle: "คำชวนสมมติ", kind: "trail", date: "2027-01-10", meetTime: "06:00", startTime: "06:30", distanceKm: 12, place: "จุดนัดสมมติ", area: "เมืองเชียงราย", chatUrl: "https://m.me/j/test", type: "practice", ...o });
async function make(t, slug, o = {}) {
  const ev = await cat.adminCreate(t.db, "tester", { slug, content: content(o) }, MADE);
  await cat.adminSetStatus(t.db, "tester", ev.id, { status: "published" }, MADE);
  return ev;
}
const pid = (n) => String(n).padStart(32, "a");
async function story(t, ev, shown = true) {
  await cat.adminAddAfterPhoto(t.db, "a", ev.id, { id: pid(1), key: "k1" }, AFTER);
  await cat.adminAddAfterPhoto(t.db, "a", ev.id, { id: pid(2), key: "k2" }, AFTER);
  await cat.adminSetAfter(t.db, "a", ev.id, { story: "เรื่องเล่าสมมติ", tags: ["12K", "Trail"], fbUrl: "https://www.facebook.com/share/p/test/", credit: "ช่างภาพสมมติ", shown }, AFTER);
}
const get = (env, path) => worker.fetch(new Request(PROD + path), env);
const NO_ARROWS = (html) => { for (const w of ["→", "←", "↗", "↓"]) assert.ok(!html.includes(w), "no arrows in the UI"); };

test("over page with its card on Community: photos and story first, the day's details (and chat room) folded", async () => {
  const t = setup();
  const ev = await make(t, "past-run");
  await story(t, ev);
  clock = AFTER;
  const html = await (await get(t.env, "/events/past-run/")).text();
  const at = (s) => html.indexOf(s);
  assert.ok(at('<section class="past-story"') > 0 && at('<section class="past-story"') < at('<details class="past-details"'), "story comes before the details");
  assert.ok(at('<details class="past-details"') < at("เข้าห้องพูดคุย") && at("เข้าห้องพูดคุย") < at("</details>"), "chat room kept, inside the folded part");
  assert.ok(at('<details class="past-details"') < at('<p class="past-subtitle">คำชวนสมมติ</p>'), "the old invitation line sits in the folded part");
  assert.ok(!html.slice(at("<main"), at('<details class="past-details"')).includes("คำชวนสมมติ"), "not above the fold");
  assert.match(html, /<summary>รายละเอียดนัดวันนั้น<\/summary>/);
  assert.match(html, /<ul class="past-tags"><li>12K<\/li><li>Trail<\/li><\/ul>/);
  assert.match(html, new RegExp('<a class="zoom" href="/media/events/e/past-run/p/' + pid(1) + '"'));
  assert.match(html, /<div class="story-text"><p>เรื่องเล่าสมมติ<\/p><\/div>/);
  assert.match(html, /<p class="story-credit">ภาพ: ช่างภาพสมมติ<\/p>/);
  assert.match(html, /<a class="button" href="\/community\/#run-past-run">ดูรูปทั้งหมดใน Community<\/a><a class="button outline" href="https:\/\/www.facebook.com\/share\/p\/test\/"/);
  assert.ok(!html.includes("ดูรูปและเรื่องเล่า"), "batch 1 button gone: the story is on the page");
  NO_ARROWS(html);
  // the public JSON does not carry the card
  const j = await (await get(t.env, "/api/events/e/past-run")).json();
  assert.ok(!("card" in j.event));
});

test("over page with its card switched off: no photos leak, page as batch 1", async () => {
  const t = setup();
  const ev = await make(t, "past-run");
  await story(t, ev, false);
  clock = AFTER;
  const html = await (await get(t.env, "/events/past-run/")).text();
  assert.ok(!html.includes("past-story") && !html.includes("/p/" + pid(1)) && !html.includes("<details class=\"past-details\""));
  assert.match(html, /<p>คำชวนสมมติ<\/p>/);
});

test("MOVE KIDS link opens the new system's meetup page once the old static page is gone", async () => {
  assert.ok(!existsSync(new URL("../events/move-kids-2026/index.html", import.meta.url)), "old static page removed (แมน 23 Dec 2026)");
  const t = setup();
  t.raw.prepare("INSERT INTO events (slug,status,registration_open,starts_at,content,created_at,updated_at,updated_by) VALUES ('move-kids-2026','published',0,'2026-12-13T06:30:00+07:00',?,'2026-12-13T00:00:00Z','2026-12-13T00:00:00Z','t')")
    .run(JSON.stringify(content({ title: "MOVE KIDS", date: "2026-12-13", type: "event" })));
  clock = AFTER;
  const r = await get(t.env, "/events/move-kids-2026/");
  assert.equal(r.status, 200);
  assert.match(await r.text(), /<h1>MOVE KIDS<\/h1>[\s\S]*Past Run/);
  assert.throws(() => cat.cleanSlug("move-kids-2026"), "the name still can't be reused for a new meetup");
});

test("homepage Field notes: Community cards from /admin and the hand-written ones, newest first, 5 cards", () => {
  const card = (slug, date) => ({ slug, url: "/events/" + slug + "/", title: "RUN " + slug.toUpperCase(), date, area: "เมืองเชียงราย", tags: ["12K", "Trail"], photos: [{ url: "/media/events/e/" + slug + "/p/" + pid(1), w: 800, h: 1000 }, { url: "/x" }] });
  const out = renderFieldNotes(HOME, [card("run-new", "2026-12-20"), card("run-old", "2026-12-13")]);
  const rail = out.slice(out.indexOf('<div class="rail"'), out.indexOf('<div class="more">'));
  const ids = [...rail.matchAll(/<div role="listitem" id="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, ["field-run-new", "field-run-old", "mae-mon-17k", "teaw-waed-thoeng-ep5", "sunday-coffee-run"]);
  assert.match(rail, /<a class="rc" href="\/events\/run-new\/"[^>]*><span class="im"><img width="800" height="1000"[^>]*src="\/media\/events\/e\/run-new\/p\//);
  assert.match(rail, /<span class="badge">2 รูป<\/span>/);
  assert.match(rail, /<span class="d">20 ธ.ค. · เมืองเชียงราย<\/span>/);
  assert.match(out, /aria-label="นัดวิ่งที่ผ่านมา 5 ครั้ง"/);
  assert.equal(renderFieldNotes(HOME, []), HOME, "no cards: static rail as it is");
  assert.match(HOME, /<a class="lnk" href="\/community\/" data-internal>ดูรูปทั้งหมดใน Community<\/a>/);
  NO_ARROWS(out);
});

test("homepage Local Run Clubs strip: up to 2 club runs, real facts only, hidden when none", () => {
  const club = (slug, date) => ({ slug, url: "https://www.facebook.com/x", showUntil: date + "T23:59:59+07:00", content: { type: "other", title: "วิ่งเช้า " + slug, organizer: "คลับสมมติ", date, startTime: "06:30", distanceKm: 5, place: "สวนสมมติ", area: "เชียงราย" } });
  const sec = (html) => html.slice(html.indexOf('<section id="clubs"'), html.indexOf("</section>", html.indexOf('<section id="clubs"')));
  assert.match(sec(HOME), /<section id="clubs"[^>]*hidden>/, "static page: hidden");
  const out = renderClubs(HOME, [club("a", "2027-01-10"), club("b", "2027-01-17"), club("c", "2027-01-24")]);
  assert.doesNotMatch(sec(out), /<section id="clubs"[^>]*hidden>/);
  assert.equal((sec(out).match(/class="club-card"/g) || []).length, 2);
  // C2 (26 Dec 2026): date block, then labelled distance and start, the name, the club with the area; the count moved into
  // the heading (filled by events-live.mjs), so the link beside it always reads "ดูนัดวิ่งทั้งหมด".
  assert.match(sec(out), /<span class="dow">อาทิตย์<\/span><span class="num ds-date-num">10<\/span><span class="mon">ม\.ค\. 2027<\/span><\/span><span class="cc-body"><span class="cc-stats"><span class="cc-stat"><span class="l">ระยะ<\/span><span class="v"><span class="n">5<\/span><span class="u">กม\.<\/span><\/span><\/span><span class="cc-stat"><span class="l">เริ่ม<\/span><span class="v"><span class="n">06:30<\/span><span class="u">น\.<\/span><\/span><\/span><\/span><h3>วิ่งเช้า a<\/h3><span class="club-name">คลับสมมติ · <span class="cc-area">เชียงราย<\/span><\/span>/);
  assert.match(sec(out), /<a class="clubs-all ds-link" href="\/events\/#others" data-internal>ดูนัดวิ่งทั้งหมด<\/a>/);
  assert.match(sec(renderClubs(HOME, [club("a", "2027-01-10")])), /data-internal>ดูนัดวิ่งทั้งหมด<\/a>/, "one run: same link words");
  assert.ok(!/จัดโดย|สมัคร/.test(sec(out)), "no organiser words, no NORX sign-up");
  const home = renderHome(HOME, [club("a", "2027-01-10")], Date.parse("2027-01-05T09:00:00+07:00"), null);
  // Codex QA round 1 (P3-01, 26 Dec 2026): with no NORX run the strip now comes first in the page itself, so Tab follows
  // the screen. With a NORX run it still sits under Next Run (tests/design-system.test.mjs).
  assert.ok(home.indexOf('<section id="clubs"') < home.indexOf('<section id="next"'), "no NORX run: strip first");
  NO_ARROWS(out);
});

test("Events: Upcoming Runs heading always shows; first-time box moved under Past Runs", () => {
  const css = read("assets/editorial/v9-events.css");
  assert.ok(!/#upcoming\.is-empty>h2\{display:none\}|#upcoming\.is-empty>\.sec-label\{display:none\}/.test(css));
  assert.ok(EVENTS.indexOf('<section id="past"') < EVENTS.indexOf('<div class="first-time">'));
  assert.match(EVENTS, /<a class="button ghost all" href="\/community\/">ดูรูปทั้งหมดใน Community<\/a>/);
});

test("Community: big heading COMMUNITY., a RUNS WE HOSTED heading the jump lands on, cards right under it", () => {
  assert.match(COMMUNITY, /<h1>COMMUNITY\.<\/h1>/);
  assert.match(COMMUNITY, /<div class="raced-head hosted-head" id="hosted"[^>]*><span class="mono">OUR RUNS<\/span><h3>นัดวิ่งของ NORX<\/h3>/);
  assert.match(COMMUNITY, /<a href="#hosted">Our Runs<\/a>/);
  assert.match(COMMUNITY, /<ul class="run-facts"><li>Coffee Run<\/li><\/ul>/, "Sunday Coffee Run label (แมน 23 Dec 2026)");
  const out = renderCommunity(COMMUNITY, [{ slug: "run-z", url: "/events/run-z/", title: "RUN Z", date: "2027-01-10", story: "s", photos: [{ url: "/p" }] }]);
  const head = out.indexOf('id="hosted"'), mine = out.indexOf('id="run-run-z"');
  assert.ok(head > 0 && mine > head && out.indexOf("</div>", head) < mine);
});
