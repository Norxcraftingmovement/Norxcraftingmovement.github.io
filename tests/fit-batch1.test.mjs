// [Claude] รอบเก็บความเข้ากัน ชุด 1 (แมน "เริ่มชุด 1", 23 Dec 2026). All event data here is made up.
// 1. A NORX meetup page that is over never shows a club's Community Run as its "Next Run" (Brand Voice 5).
// 2. The meetup page, its Past Runs row and its Community card point to each other.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "../src/events-worker.mjs";
import * as cat from "../src/event-catalog.mjs";
import { renderPast } from "../src/home-next-run.mjs";
import { communityCard } from "../src/event-community.mjs";

const PROD = "https://norxcraftingmovement.com";
const MADE = Date.parse("2027-01-01T08:00:00+07:00");
const AFTER = Date.parse("2027-01-12T09:00:00+07:00");
let clock = MADE;
const realNow = Date.now; test.before(() => { Date.now = () => clock; }); test.after(() => { Date.now = realNow; });
const EVENTS = readFileSync(new URL("../events/index.html", import.meta.url), "utf8");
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
const content = (o = {}) => ({ title: "ทดสอบ นัดสมมติ", kind: "trail", date: "2027-01-10", meetTime: "06:00", startTime: "06:30", distanceKm: 12, place: "จุดนัดสมมติ", area: "เมืองเชียงราย", chatUrl: "https://m.me/j/test", type: "practice", ...o });
async function make(t, slug, o = {}) {
  const ev = await cat.adminCreate(t.db, "tester", { slug, content: content(o) }, MADE);
  await cat.adminSetStatus(t.db, "tester", ev.id, { status: "published" }, MADE);
  return ev;
}
const club = (t, slug) => t.raw.prepare("UPDATE events SET content=json_set(content,'$.type','other','$.organizer','คลับสมมติ','$.sourceUrl','https://www.facebook.com/share/p/test/') WHERE slug=?").run(slug);
const pid = (n) => String(n).padStart(32, "a");
async function story(t, ev) {
  await cat.adminAddAfterPhoto(t.db, "a", ev.id, { id: pid(1), key: "k1" }, AFTER);
  await cat.adminSetAfter(t.db, "a", ev.id, { story: "เรื่องเล่าสมมติ", shown: true }, AFTER);
}
const page = async (env, slug) => (await worker.fetch(new Request(PROD + "/events/" + slug + "/"), env)).text();

test("over page: a club's Community Run is never its Next Run; a line points to Local Run Clubs instead", async () => {
  const t = setup();
  await make(t, "past-run");
  await make(t, "club-run", { title: "ทดสอบ นัดคลับ", date: "2027-01-17" }); club(t, "club-run");
  clock = AFTER;
  const html = await page(t.env, "past-run");
  assert.ok(!html.includes("ทดสอบ นัดคลับ"), "the club run's name is not on the NORX page");
  assert.ok(!html.includes("facebook.com/share/p/test"), "no button to the club's post");
  assert.match(html, /<p class="past-next">ตอนนี้ NORX ยังไม่มีนัดวิ่งครั้งถัดไป<\/p>/);
  assert.match(html, /<p class="past-clubs">นัดจากรันคลับในเชียงราย ดูได้ที่ <a href="\/events\/#others">Local Run Clubs<\/a><\/p>/);
  assert.match(html, /<a class="button" href="\/events\/">All Runs<\/a>/);
});

test("over page: a NORX run after a sooner club run is the Next Run, and no club line", async () => {
  const t = setup();
  await make(t, "past-run");
  await make(t, "club-run", { title: "ทดสอบ นัดคลับ", date: "2027-01-14" }); club(t, "club-run");
  await make(t, "norx-next", { title: "ทดสอบ นัด NORX ถัดไป", date: "2027-01-24" });
  clock = AFTER;
  const html = await page(t.env, "past-run");
  assert.match(html, /Next Run <b>ทดสอบ นัด NORX ถัดไป<\/b>/);
  assert.match(html, /href="\/events\/norx-next\/">ดูรายละเอียด</);
  assert.ok(!html.includes("past-clubs") && !html.includes("ทดสอบ นัดคลับ"));
});

test("over page with its Community card on: the story is on the page (batch 2); without the card: page as batch 1", async () => {
  const t = setup();
  const ev = await make(t, "past-run");
  clock = AFTER;
  let html = await page(t.env, "past-run");
  assert.ok(!html.includes("past-story") && !html.includes("past-details"));
  await story(t, ev);
  html = await page(t.env, "past-run");
  assert.match(html, /<a class="button" href="\/community\/#run-past-run">ดูรูปทั้งหมดใน Community<\/a>/);
  assert.match(html, /<a class="button" href="\/events\/">All Runs<\/a>/);
  for (const w of ["→", "←", "↗", "↓"]) assert.ok(!html.includes(w), "no arrows in the UI");
});

test("Past Runs row: one button to the meetup page, with or without a card (batch 2)", async () => {
  const t = setup();
  const a = await make(t, "run-a", { title: "ทดสอบ หนึ่ง" });
  await make(t, "run-b", { title: "ทดสอบ สอง", date: "2027-01-09" });
  await story(t, a);
  const past = await cat.publicPast(t.db, AFTER);
  assert.deepEqual(past.map((e) => [e.slug, e.story]), [["run-a", true], ["run-b", false]]);
  const html = renderPast(EVENTS, past);
  assert.match(html, /<\/div><a class="button ghost" href="\/events\/run-a\/" aria-label="ดูรายละเอียด ทดสอบ หนึ่ง">ดูรายละเอียด<\/a><\/article>/);
  assert.ok(!html.includes("past-acts") && !html.includes("ดูรูปและเรื่องเล่า"));
  assert.match(html, /<\/div><a class="button ghost" href="\/events\/run-b\/" aria-label="ดูรายละเอียด ทดสอบ สอง">ดูรายละเอียด<\/a><\/article>/);
});

test("Community card: a link back to the meetup's own page, only for a NORX page address", () => {
  const base = { slug: "run-x", title: "RUN X 12K", date: "2027-01-10", story: "สนุก", photos: [{ url: "/p1", alt: "" }] };
  assert.match(communityCard({ ...base, url: "/events/run-x/" }), /<a class="run-link" href="\/events\/run-x\/" aria-label="ดูรายละเอียด RUN X 12K">ดูรายละเอียด<\/a>/);
  assert.ok(!communityCard({ ...base, url: "https://evil.example/" }).includes("ดูรายละเอียด"));
  assert.ok(!communityCard(base).includes("ดูรายละเอียด"));
});

test("Past Runs: the first story photo comes first, only while the card is on Community", async () => {
  const t = setup();
  const ev = await make(t, "no-poster");
  clock = AFTER;
  let [row] = await cat.publicPast(t.db, AFTER);
  assert.equal(row.picture, null, "no poster, no story: gray box");
  await story(t, ev);
  await cat.adminAddAfterPhoto(t.db, "a", ev.id, { id: pid(2), key: "k2" }, AFTER);
  [row] = await cat.publicPast(t.db, AFTER);
  assert.equal(row.picture, "/media/events/e/no-poster/p/" + pid(1), "the first photo of the card");
  await cat.adminSetAfter(t.db, "a", ev.id, { story: "เรื่องเล่าสมมติ", shown: false }, AFTER);
  [row] = await cat.publicPast(t.db, AFTER);
  assert.equal(row.picture, null, "hidden card keeps its photos private");
  await cat.adminSetAfter(t.db, "a", ev.id, { story: "เรื่องเล่าสมมติ", shown: true }, AFTER);
  await cat.adminSetPoster(t.db, "a", ev.id, "poster-key", AFTER);
  [row] = await cat.publicPast(t.db, AFTER);
  assert.equal(row.picture, "/media/events/e/no-poster/p/" + pid(1), "the photo from that day wins over the poster");
  await cat.adminSetAfter(t.db, "a", ev.id, { story: "เรื่องเล่าสมมติ", shown: false }, AFTER);
  [row] = await cat.publicPast(t.db, AFTER);
  assert.equal(row.picture, "/media/events/e/no-poster/poster", "card hidden again: the poster");
});
