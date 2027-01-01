// [Claude] Runs by other Chiang Rai groups (Jira KAN-20 / LM-1, layout A picked by แมน 21 Dec 2026). All data made up.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanContent, EventInputError, thaiDay, typeOf } from "../src/event-catalog.mjs";
import { renderHome, renderEvents, livePageFetch } from "../src/home-next-run.mjs";
import { eventPublicFetch } from "../src/event-public.mjs";
import { otherCard, UNKNOWN } from "../events/event-view.mjs";
import { hs } from "../src/home-next-run.mjs";

const HOME = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const EVENTS = readFileSync(new URL("../events/index.html", import.meta.url), "utf8");
const NOW = Date.parse("2026-12-21T09:00:00+07:00");
const raw = (o = {}) => ({ type: "other", title: "ทดสอบวิ่งเช้า 5K", organizer: "กลุ่มสมมติ", sourceUrl: "https://www.facebook.com/example/posts/1",
  date: "2027-01-10", startTime: "06:30", endTime: "08:15", distanceKm: "5", place: "จุดนัดสมมติ", joinHow: "ลงทะเบียนผ่าน QR", ...o });
const other = (c = {}) => ({ slug: "other-run", url: "https://www.facebook.com/example/posts/1", poster: null, cover: null,
  startsAt: "2027-01-10T06:30:00+07:00", showUntil: "2027-01-10T23:59:59+07:00", registration: { open: false, full: false, signedUp: 0 },
  content: { ...cleanContent(raw()), checked: "2026-12-21", ...c } });
const norx = { slug: "norx-run", url: "/events/norx-run/", poster: null, cover: null, startsAt: "2027-02-07T06:30:00+07:00", showUntil: "2027-02-07T23:59:59+07:00",
  registration: { open: true, full: false, signedUp: 0 },
  content: { type: "practice", title: "นัด NORX สมมติ", kind: "trail", date: "2027-02-07", startTime: "06:30", place: "จุดนัด NORX", area: "เชียงราย", fee: 0 } };
const part = (html, id) => html.slice(html.indexOf('<section id="' + id + '"'), html.indexOf("</section>", html.indexOf('<section id="' + id + '"')));

test("catalog: another group's run needs the organiser and a https link to their post", () => {
  const c = cleanContent(raw());
  assert.equal(typeOf(c), "other");
  assert.equal(c.kind, ""); assert.equal(c.fee, null); assert.equal(c.distanceKm, 5);
  assert.equal(c.organizerUrl, "");
  assert.throws(() => cleanContent(raw({ sourceUrl: "" })), EventInputError);
  assert.throws(() => cleanContent(raw({ sourceUrl: "http://x.test/" })), EventInputError);
  assert.throws(() => cleanContent(raw({ organizer: "" })), EventInputError);
  assert.throws(() => cleanContent(raw({ kind: "swim" })), EventInputError);
  assert.equal(cleanContent(raw({ fee: "0" })).fee, 0, "0 is a real answer (free), unlike an empty box");
  assert.equal(thaiDay(Date.parse("2026-12-20T18:00:00Z")), "2026-12-21", "the check date is the Thai day");
});

test("card: Local Run Clubs wording (แมน 22 Dec), the club's own name from its data, short card (แมน 24 Dec), links only to the club", () => {
  const html = otherCard(other(), hs).html;
  for (const word of ["กลุ่มอื่น", "คลับอื่น", "จัดโดย", "ผู้จัด", "NORX ไม่ได้เป็นผู้จัด"]) assert.ok(!html.includes(word), "no " + word);
  assert.match(html, /<p class="meta">COMMUNITY RUN · อาทิตย์ 10 มกราคม 2027<\/p><p class="club">กลุ่มสมมติ<\/p><h3/);
  assert.match(html, /06:30–08:15 น\./); assert.match(html, /<dd>5 กม\.<\/dd>/);
  // 24 Dec 2026 (แมน): only name, club, date and time, distance and meet point; fee, how to join and terrain stay in the club's post.
  assert.equal(html.split(UNKNOWN).length - 1, 0, "no ไม่ระบุในประกาศ rows for fee, how to join or terrain");
  for (const label of ["วิธีเข้าร่วม", "ค่าสมัคร", "ประเภท", "ลงทะเบียนผ่าน QR"]) assert.ok(!html.includes(label), "no " + label);
  assert.match(html, /data-field="time"[\s\S]*data-field="distance"[\s\S]*data-field="place"/);
  assert.match(otherCard(other({ distanceKm: null }), hs).html, new RegExp('data-field="distance"><dt>ระยะ</dt><dd class="unk">' + UNKNOWN), "a missing date, time, distance or place still says so");
  assert.match(html, /ข้อมูลจากโพสต์ของ กลุ่มสมมติ · ตรวจล่าสุด 21 ธ\.ค\. 2026/);
  assert.match(html, /href="https:\/\/www\.facebook\.com\/example\/posts\/1"[^>]*>ดูรายละเอียดจาก กลุ่มสมมติ</);
  const other2 = otherCard(other({ organizer: "Chiang Rai Morning Runners" }), hs).html;
  assert.match(other2, /<p class="club">Chiang Rai Morning Runners<\/p>/, "club name comes from the data, not a fixed word");
  assert.match(other2, />ดูรายละเอียดจาก Chiang Rai Morning Runners</);
  assert.doesNotMatch(html, /\/events\/other-run\//, "no NORX page for another group's run");
  assert.doesNotMatch(html, /[→←↗↓]/, "no arrows (แมน)");
  assert.doesNotMatch(otherCard(other({ title: "<b>x</b>" }), hs).html, /<b>x<\/b>/, "text is escaped");
});

test("events page: NORX runs stay in #upcoming, other groups go in #others; homepage ignores other groups", () => {
  const out = renderEvents(EVENTS, [other(), norx], NOW, null);
  assert.match(part(out, "upcoming"), /นัด NORX สมมติ/);
  assert.doesNotMatch(part(out, "upcoming"), /ทดสอบวิ่งเช้า 5K/);
  assert.match(part(out, "others"), /<section id="others" class="section others" aria-labelledby="others-h">/);
  assert.match(part(out, "others"), /ทดสอบวิ่งเช้า 5K/);
  // 1 Jan 2027 (mockup E): the Run Clubs shortcut to #others became the Upcoming Runs tab, which shows #upcoming and #others.
  assert.match(out, /<a href="#upcoming" data-tab="upcoming" aria-current="page">Upcoming Runs<\/a>/);
  assert.doesNotMatch(out, /data-others/);
  assert.match(part(out, "others"), /<p class="others-label">RUNNING TOGETHER<\/p>\s*<h2 id="others-h">Local Run Clubs<\/h2>/);
  assert.match(part(out, "others"), /รวมนัดวิ่งจากรันคลับและคอมมูนิตี้ทั่วเชียงราย ค้นหานัดวิ่งที่ใช่ แล้วออกไปวิ่งด้วยกัน/);
  // 24 Dec 2026 (แมน "ทำตามเอกสาร"): the separate contact line is gone; each card's own button goes to the club.
  assert.doesNotMatch(part(out, "others"), /others-contact/);
  assert.ok(!/กลุ่มอื่น|NORX ไม่ได้เป็นผู้จัด/.test(out), "no dividing words anywhere on the Events page");
  assert.match(part(out, "others"), /<p class="others-none" hidden>/, "club runs on the page: the empty line is hidden");
  // 24 Dec 2026 (แมน "เริ่มรอบข้อ 3"): with no club runs the section still shows and says so, so "Run Clubs" links land on it.
  const none = renderEvents(EVENTS, [norx], NOW, null);
  assert.match(none, /<a href="#upcoming" data-tab="upcoming"/);
  assert.match(part(none, "others"), /aria-labelledby="others-h">/, "no other runs: section still shows");
  assert.match(part(none, "others"), /<p class="others-none">ตอนนี้ยังไม่มีนัดวิ่งจากรันคลับในเชียงราย<\/p>/);
  const ended = part(renderEvents(EVENTS, [other()], Date.parse("2027-01-11T09:00:00+07:00"), null), "others");
  assert.doesNotMatch(ended, /ทดสอบวิ่งเช้า 5K/, "ended run drops off");
  assert.match(ended, /<p class="others-none">/);
  // Batch 2 (23 Dec 2026): the homepage shows club runs only in their own Local Run Clubs strip, never as Next Run.
  const home = renderHome(HOME, [other()], NOW, null);
  assert.doesNotMatch(part(home, "next"), /ทดสอบวิ่งเช้า 5K/);
  assert.match(part(home, "clubs"), /ทดสอบวิ่งเช้า 5K/);
});

test("preview sample shows only on a preview host with ?demo=others", async () => {
  const assets = { fetch: async () => new Response(EVENTS, { headers: { "Content-Type": "text/html" } }) };
  const db = { prepare: () => ({ all: async () => ({ results: [] }), bind() { return this; }, first: async () => null }) };
  const get = (u) => livePageFetch(new Request(u), { ASSETS: assets, EVENTS_DB: db }, NOW).then((r) => r.text());
  assert.match(await get("https://candidate-x.workers.dev/events/?demo=others"), /DOITUNG 5K MORNING RUN/);
  assert.doesNotMatch(await get("https://norxcraftingmovement.com/events/?demo=others"), /DOITUNG 5K/);
  assert.doesNotMatch(await get("https://candidate-x.workers.dev/events/"), /DOITUNG 5K/);
  const api = await eventPublicFetch(new Request("https://norxcraftingmovement.com/api/events/list?demo=others"), { EVENTS_DB: db }, NOW);
  assert.deepEqual((await api.json()).events, []);
});

test("browser refresh: a failed list request keeps the club cards the Worker wrote (Codex review on #97)", async () => {
  const { readFileSync } = await import("node:fs");
  const js = readFileSync(new URL("../events/events-live.mjs", import.meta.url), "utf8");
  const a = js.indexOf("if (!r.ok) throw"), b = js.indexOf("othersPage(all.filter(isOther))");
  assert.ok(a > 0 && b > a, "a bad answer stops before othersPage can clear #others");
});
