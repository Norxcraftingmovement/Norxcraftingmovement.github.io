// [Claude] "ส่งนัดวิ่ง" links (4 places) and sharing a club's run (link with the run's picture, story card).
// แมน approved the mockup "ลิงก์ส่งนัดวิ่งและแชร์นัดคลับ" on 26 Dec 2026 ("ดีเลย เอาแบบ a", homepage card with a poster
// "การ์ดหน้าแรกขึ้นรูปด้วย"). All event data here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "../src/events-worker.mjs";
import * as cat from "../src/event-catalog.mjs";
import { clubSharePage } from "../src/event-public.mjs";
import { shareKey } from "../src/event-share-image.mjs";
import { otherCard, clubCard, clubOg, clubStory, clubShareUrl } from "../events/event-view.mjs";
import { hs, renderEvents, renderClubs } from "../src/home-next-run.mjs";

const PROD = "https://norxcraftingmovement.com";
const NOW = Date.parse("2027-01-01T08:00:00+07:00");
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
function d1(s) {
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), first: async () => s.prepare(sql).get(...a) ?? null, all: async () => ({ results: s.prepare(sql).all(...a) }),
    run: async () => ({ meta: { changes: s.prepare(sql).run(...a).changes } }) });
  return { prepare: (sql) => st(sql) };
}
function setup(o = {}) {
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) {
    if (f.startsWith("0007")) continue;
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  }
  const saved = new Set(o.saved || []);
  return { EVENTS_DB: d1(s), MEDIA_BUCKET: { head: async (k) => (saved.has(k) ? { size: 10 } : null), get: async () => null },
    ASSETS: { fetch: async () => new Response("not found", { status: 404 }) }, ...o.env };
}
const club = (o = {}) => ({ type: "other", source: "chat", title: "ซ้อมดันเนินสมมติ", organizer: "ทีมวิ่งสมมติ", date: "2027-01-10", startTime: "06:30",
  distanceKm: 6, place: "จุดนัดสมมติ", area: "เทิง", ...o });
async function make(db, slug, c, poster = false) {
  const ev = await cat.adminCreate(db, "tester", { slug, content: c, capacity: null }, NOW);
  if (poster) await cat.adminSetPoster(db, "tester", ev.id, "events/" + slug + "/poster-1", NOW);
  await cat.adminSetStatus(db, "tester", ev.id, { status: "published", registrationOpen: false }, NOW);
  return ev;
}
const get = (env, path, init) => worker.fetch(new Request(PROD + path, init), env);

test("club share page: words and picture for chats, kept out of Google, then on to the card on the Events page", async () => {
  const env = setup({ saved: [shareKey("club-a")] });
  await make(env.EVENTS_DB, "club-a", club(), true);
  const r = await get(env, "/events/c/club-a/");
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("X-Robots-Tag"), "noindex");
  const html = await r.text();
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.match(html, /<meta property="og:title" content="ซ้อมดันเนินสมมติ · ทีมวิ่งสมมติ">/);
  assert.match(html, /<meta property="og:image" content="https:\/\/norxcraftingmovement\.com\/media\/events\/e\/club-a\/share"><meta property="og:image:width" content="1200">/);
  assert.match(html, /<meta property="og:url" content="https:\/\/norxcraftingmovement\.com\/events\/c\/club-a\/">/);
  assert.match(html, /COMMUNITY RUN · /); assert.match(html, /ข้อมูลจาก ทีมวิ่งสมมติ/);
  assert.match(html, /location\.replace\("\/events\/#club-club-a"\)/);
  assert.match(html, /href="\/events\/#club-club-a">ดูนัดนี้ในหน้า Events</);
  assert.doesNotMatch(html, /จัด/);
});

test("club share page: poster only, no picture at all, no slash, a NORX run, unknown, and a database that can't be read", async () => {
  const env = setup();
  await make(env.EVENTS_DB, "club-b", club(), true);
  await make(env.EVENTS_DB, "club-c", club({ title: "นัดไม่มีโปสเตอร์" }));
  await make(env.EVENTS_DB, "norx-run", { title: "นัด NORX สมมติ", kind: "road", date: "2027-01-10", startTime: "06:30", type: "practice" });
  const b = await (await get(env, "/events/c/club-b/")).text();
  assert.match(b, /og:image" content="[^"]+\/media\/events\/e\/club-b\/share"><meta property="og:image:alt"/, "poster: picture link, no size until one is drawn");
  const c = await (await get(env, "/events/c/club-c/")).text();
  assert.doesNotMatch(c, /og:image/); assert.match(c, /twitter:card" content="summary"/);
  const slash = await get(env, "/events/c/club-b");
  assert.equal(slash.status, 301); assert.equal(slash.headers.get("Location"), PROD + "/events/c/club-b/");
  assert.equal((await get(env, "/events/c/norx-run/")).status, 404, "a NORX run has its own page, no club link");
  assert.equal((await get(env, "/events/c/no-such-run/")).status, 404);
  const off = await get({ ...env, EVENTS_DB: null }, "/events/c/club-b/");
  assert.equal(off.status, 503); assert.equal(off.headers.get("Retry-After"), "60");
});

test("club share page: everything from the back office is escaped, and a past run goes to Local Run Clubs", () => {
  const html = clubSharePage({ slug: "club-x", past: true, poster: null, content: club({ title: 'a"<script>x</script>', organizer: "<b>o</b>" }) });
  assert.doesNotMatch(html, /<script>x<\/script>|<b>o<\/b>/);
  assert.match(html, /location\.replace\("\/events\/#others"\)/);
});

test("club share link and picture are not in the sitemap", async () => {
  const env = setup();
  await make(env.EVENTS_DB, "club-a", club(), true);
  const xml = await (await get(env, "/sitemap.xml")).text();
  assert.doesNotMatch(xml, /\/events\/c\/|club-a/);
});

test("public list: a club run with a poster carries a short poster mark (for its picture); NORX runs and posterless runs don't", async () => {
  const env = setup();
  await make(env.EVENTS_DB, "club-a", club(), true);
  await make(env.EVENTS_DB, "club-c", club({ title: "นัดไม่มีโปสเตอร์" }));
  const list = await cat.publicList(env.EVENTS_DB, NOW);
  const a = list.find((e) => e.slug === "club-a"), c = list.find((e) => e.slug === "club-c");
  assert.match(a.posterV, /^[a-z0-9]+$/); assert.ok(!a.posterV.includes("events/"), "the mark is not the storage key");
  assert.equal(c.posterV, undefined);
});

const view = (o = {}, poster = "/media/events/e/club-a/poster") => ({ slug: "club-a", poster, posterV: "k1", showUntil: "2027-01-10T23:59:59+07:00",
  registration: { open: false, full: false }, content: { ...club(), checked: "2026-12-26", ...o } });

test("Events card: an id to land on and a share button", () => {
  const html = otherCard(view(), hs).html;
  assert.match(html, /<article class="event other has-poster" id="club-club-a"/);
  assert.match(html, /<button type="button" class="oc-share" data-share-club="club-a">แชร์นัดนี้<\/button><\/div><\/article>$/);
});

test("homepage card: the whole card opens the run on the Events page, with a small poster when there is one", () => {
  const html = clubCard(view(), hs).html;
  assert.match(html, /^<a class="club-card has-poster" href="\/events\/#club-club-a" data-slug="club-a"/);
  // C2 (26 Dec 2026): date block on the left with the poster under it, then two labelled numbers (distance, start),
  // the run's name and the club with the area (no "จัดโดย"); the last line looks like the black button.
  assert.match(html, /<span class="cc-date ds-date"><span class="dow">อาทิตย์<\/span><span class="num ds-date-num">10<\/span><span class="mon">ม\.ค\. 2027<\/span><img class="club-thumb" src="\/media\/events\/e\/club-a\/poster" alt=""/);
  assert.match(html, /<span class="cc-body"><span class="cc-stats"><span class="cc-stat"><span class="l">ระยะ<\/span><span class="v"><span class="n">6<\/span><span class="u">กม\.<\/span><\/span><\/span><span class="cc-stat"><span class="l">เริ่ม<\/span><span class="v"><span class="n">06:30<\/span><span class="u">น\.<\/span><\/span><\/span><\/span><h3>ซ้อมดันเนินสมมติ<\/h3><span class="club-name">ทีมวิ่งสมมติ · <span class="cc-area">เทิง<\/span><\/span><\/span>/);
  // the homepage hero's "Next Run" line comes from the same facts
  assert.match(html, /data-when="อาทิตย์ 10 ม\.ค\. · 06:30 น\. · 6 กม\. · เทิง"/);
  assert.match(html, /<span class="cc-cta ds-btn is-block">ดูรายละเอียดนัดนี้<\/span><\/a>$/);
  assert.doesNotMatch(html, /จัดโดย/);
  const none = clubCard(view({}, null), hs).html;
  assert.doesNotMatch(none, /club-thumb/); assert.match(none, /^<a class="club-card" href="\/events\/#club-club-a"/);
  assert.doesNotMatch(clubCard(view({}, "https://evil.example/p.jpg"), hs).html, /evil\.example/);
  const home = renderClubs(read("index.html"), [view()]);
  assert.match(home, /<section id="clubs" class="fclubs" aria-labelledby="clubs-h">/);
  assert.match(home, /<a class="club-card has-poster" href="\/events\/#club-club-a"/);
});

test("link picture facts (layout A) and story card facts come from the club card only", () => {
  const og = clubOg(view());
  assert.equal(og.label, "COMMUNITY RUN · ทีมวิ่งสมมติ"); assert.equal(og.picture, "/media/events/e/club-a/poster"); assert.equal(og.pic, "k1");
  assert.equal(og.date, "อาทิตย์ 10 ม.ค. 2027"); assert.equal(og.line, "06:30 น. · 6 กม. · เทิง"); assert.equal(og.past, false);
  assert.equal(clubOg(view({}, null)).picture, "");
  const st = clubStory(view());
  assert.equal(st.url, PROD + "/events/c/club-a/"); assert.equal(st.show, "norxcraftingmovement.com/events");
  assert.equal(st.cta, "ข้อมูลจาก ทีมวิ่งสมมติ"); assert.equal(st.label, "COMMUNITY RUN"); assert.equal(st.poster, "/media/events/e/club-a/poster");
  assert.equal(clubShareUrl("club-a"), "/events/c/club-a/");
});

test("ส่งนัดวิ่ง: a link at the top of Local Run Clubs, one in its empty line, in every footer, and on the homepage strip", () => {
  const ev = read("events/index.html");
  assert.match(ev, /<p class="others-send"><a class="send-jump" href="#send-run">มีนัดวิ่งอยากชวนคน\? ส่งนัดวิ่ง<\/a><\/p>/);
  assert.match(ev, /<p class="others-none">[^<]+<\/p>\s*<p class="others-none-send"><a class="send-jump" href="#send-run">มีนัดอยากชวนคน\? ส่งนัดวิ่งมาได้<\/a><\/p>/);
  assert.match(read("index.html"), /<div class="clubs-list"><\/div><a class="clubs-send" href="\/events\/\?send=1#send-run" data-internal>มีนัดวิ่งอยากชวนคน\? ส่งนัดวิ่ง<\/a>/);
  const css = read("assets/editorial/v9-events.css");
  assert.match(css, /#others:has\(\.others-list:empty\) \.others-send\{display:none\}/, "top link only with cards");
  assert.match(css, /\.others-none\[hidden\]\+\.others-none-send/, "empty-line link only with the empty line");
  assert.match(css, /#others\[data-events="unavailable"\] \.others-none-send/, "no link when the list could not be loaded");
  const live = read("events/events-live.mjs");
  assert.match(live, /get\("send"\) === "1"/); assert.match(live, /closest\("a\.send-jump"\)/); assert.match(live, /\[data-share-club\]/);
  const out = renderEvents(ev, [view()], NOW, null);
  assert.match(out, /id="club-club-a"/); assert.match(out, /data-share-club="club-a"/);
});

// [Claude] 26 Dec 2026 (แมน: the phone's share menu "แอบใช้ยากหน่อยนะ"): the story card opens 3 steps in the sheet
// (save the picture, open the IG story camera, paste the copied link) on the NORX run page and the club sheet alike.
test("story card: both sheets open the shared 3-step panel; club band shows the short site address", async () => {
  const card = readFileSync(new URL("../events/share-card.mjs", import.meta.url), "utf8");
  const live = readFileSync(new URL("../events/events-live.mjs", import.meta.url), "utf8");
  assert.match(card, /export function storySteps\(/);
  assert.ok(card.includes('href="instagram://story-camera"'));
  assert.match(card, /hideSteps = storySteps\(/);
  assert.match(live, /sc\.storySteps\(d\.querySelector\("\.cs-in"\)/);
  assert.doesNotMatch(live, /cs-save/);
  for (const w of ["บันทึกรูปลงเครื่อง", "เปิดสตอรี่ IG แล้วเลือกรูปนี้", "แปะสติกเกอร์ลิงก์"]) assert.ok(card.includes(w), w);
  assert.doesNotMatch(card.slice(card.indexOf("STEPS_CSS"), card.indexOf("function init()")), /จัด|→|←/);
});
