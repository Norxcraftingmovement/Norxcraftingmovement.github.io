// [Claude] First HTML of "/" and "/events/" shows the current back-office run (18 Dec 2026). All event data made up.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderHome, renderEvents, livePageFetch } from "../src/home-next-run.mjs";

const HOME = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const EVENTS = readFileSync(new URL("../events/index.html", import.meta.url), "utf8");
const NOW = Date.parse("2026-12-18T15:00:00+07:00"); // after the hand-written MOVE KIDS run (13 Dec)
const ev = (o = {}, c = {}) => ({ slug: "test-run-1220", url: "/events/test-run-1220/", poster: "/media/events/e/test-run-1220/poster", cover: null,
  startsAt: "2026-12-20T06:30:00+07:00", showUntil: "2026-12-20T23:59:59+07:00",
  registration: { open: true, full: false, signedUp: 3 },
  content: { type: "practice", title: "ทดสอบ <นัดซ้อม> 12K", kind: "trail", date: "2026-12-20", meetTime: "06:00", startTime: "06:30", distanceKm: 12, elevationM: 450,
    route: "ทางดินสมมติ", fit: "คนที่ซ้อมเทรล", place: "จุดนัดสมมติ", area: "เชียงราย", partner: "", fee: 0, mapUrl: "https://maps.example.test/x", ...c }, ...o });
const next = (html) => html.slice(html.indexOf('<section id="next"'), html.indexOf("</section>", html.indexOf('<section id="next"')));
const upcoming = (html) => html.slice(html.indexOf('<section id="upcoming"'), html.indexOf("</section>", html.indexOf('<section id="upcoming"')));

test("homepage: the static page still has the anchors this code needs", () => {
  assert.ok(renderHome(HOME, [ev()], NOW, null) !== HOME, "homepage markup changed: update src/home-next-run.mjs");
  assert.ok(renderEvents(EVENTS, [ev()], NOW, null) !== EVENTS, "events markup changed: update src/home-next-run.mjs");
});

test("homepage: a run with a poster replaces the ended hand-written run in the first HTML", () => {
  const s = next(renderHome(HOME, [ev()], NOW, null));
  assert.doesNotMatch(s, /Move<br>Kids|13 ธันวาคม|move-kids-2026/);
  assert.match(s, /data-until="2026-12-20T23:59:59\+07:00"/);
  assert.match(s, /<h2 id="next-h" class="disp2 x" style="[^"]*">ทดสอบ &lt;นัดซ้อม&gt; 12K<\/h2><div class="im"><img src="\/media\/events\/e\/test-run-1220\/poster" alt="โปสเตอร์ ทดสอบ &lt;นัดซ้อม&gt; 12K"/);
  assert.match(s, /class="pic has-poster poster-only"/);
  assert.match(s, /<p class="when">อาทิตย์ 20 ธันวาคม 2026<\/p>/);
  assert.match(s, /<dt>เข้าร่วม<\/dt><dd>Group Run · เปิดลงชื่อ<\/dd>/);
  assert.match(s, /<a class="btn solid" href="\/events\/test-run-1220\/" data-internal>ดูรายละเอียดและลงชื่อ<\/a>/);
  assert.match(s, /<a class="arrow" href="https:\/\/maps.example.test\/x"/);
  assert.match(s, /<div class="fn-none pad" hidden>/);
  assert.doesNotMatch(s, /srcset/);
  assert.equal((renderHome(HOME, [ev()], NOW, null).match(/id="next-h"/g) || []).length, 1);
});

test("homepage: no poster puts the name above the details; no map link when none is set", () => {
  const s = next(renderHome(HOME, [ev({ poster: null }, { mapUrl: "" })], NOW, null));
  assert.match(s, /<h2 id="next-h"[^>]*>ทดสอบ/);
  assert.match(s, /<div class="pic no-poster" style="display:none"><\/div>/);
  assert.match(s, /<div class="info" style="grid-row:3">/);
  assert.doesNotMatch(s, /class="arrow"/);
});

test("homepage: a link that is not http(s) never goes in", () => {
  const s = next(renderHome(HOME, [ev({}, { mapUrl: "javascript:alert(1)" })], NOW, null));
  assert.doesNotMatch(s, /javascript:/);
});

test("homepage: no run on shows the no-next-run message instead of the ended run", () => {
  const s = next(renderHome(HOME, [], NOW, null));
  assert.match(s, /class="fn sec is-empty"/);
  assert.match(s, /aria-labelledby="next-none-h"/);
  assert.match(s, /<div class="fn-none pad">/);
  assert.equal(next(renderHome(HOME, [], NOW, "open")), next(HOME), "?show=open keeps the static run");
  assert.match(next(renderHome(HOME, [ev()], NOW, "none")), /is-empty/);
});

test("homepage: before the hand-written run ends, a later back-office run does not replace it", () => {
  const before = Date.parse("2026-12-10T08:00:00+07:00");
  assert.equal(renderHome(HOME, [ev()], before, null), HOME);
});

test("events page: back-office card first, the ended MOVE KIDS card hidden, no duplicate", () => {
  const s = upcoming(renderEvents(EVENTS, [ev()], NOW, null));
  const at = s.indexOf('data-slug="test-run-1220"'), mk = s.indexOf("move-kids-2026");
  assert.ok(at > 0 && at < mk);
  assert.match(s, /<article class="event next" data-until="2026-12-13T23:59:59\+07:00" hidden>/);
  assert.match(s, /ลงชื่อแล้ว 3 คน/);
  assert.match(s, /<div class="ev-none" hidden>/);
  assert.equal((s.match(/data-slug=/g) || []).length, 1);
  assert.match(s, /ทดสอบ &lt;นัดซ้อม&gt; 12K/);
});

test("events page: nothing on shows the no-run message", () => {
  const s = upcoming(renderEvents(EVENTS, [], NOW, null));
  assert.match(s, /<div class="ev-none">/);
  assert.match(s, /class="section is-empty"/);
});

const env = (list, fail = false) => ({
  ASSETS: { fetch: async (r) => new Response(new URL(r.url).pathname === "/" ? HOME : EVENTS, { headers: { "Content-Type": "text/html; charset=utf-8", ETag: '"x"' } }) },
  EVENTS_DB: { prepare: () => ({ all: async () => { if (fail) throw new Error("db down"); return { results: list }; }, bind() { return this; } }) },
});

test("worker: only / and /events/ are handled; database trouble sends the static page", async () => {
  assert.equal(await livePageFetch(new Request("https://x.test/story/"), env([])), null);
  const r = await livePageFetch(new Request("https://x.test/", { headers: { "If-None-Match": '"x"' } }), env([], true), NOW);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("ETag"), null);
  // Data Contract P0-02 (23 Dec 2026; SSR fix after Codex QA on a8b57d2): the page as the empty state would draw it
  // (the hand-written MOVE KIDS run ended on 13 Dec), its "no next run" box saying the list could not be loaded.
  // Checked from the markup itself, not by rebuilding the expected page with the same helper.
  const { NONE_TEXT, UNAVAILABLE_TEXT } = await import("../events/event-view.mjs");
  const body = await r.text();
  assert.equal(r.headers.get("Cache-Control"), "no-store");
  const head = next(body).slice(0, next(body).indexOf(">") + 1);
  assert.match(head, /^<section id="next" data-events="unavailable"/);
  assert.match(head, /\sclass="[^"]*\bis-empty\b/, "the ended run card is hidden by the empty state");
  assert.match(head, /aria-labelledby="next-none-h"/);
  const boxTag = next(body).match(/<div class="fn-none[^"]*"[^>]*>/)[0];
  assert.doesNotMatch(boxTag, /\shidden/);
  const box = body.slice(body.indexOf('<div class="fn-none'), body.indexOf("</div>", body.indexOf('<div class="fn-none')));
  assert.match(box, new RegExp(UNAVAILABLE_TEXT)); assert.doesNotMatch(box, new RegExp(NONE_TEXT));
  const r2 = await livePageFetch(new Request("https://x.test/"), env([]), NOW);
  assert.match(await r2.text(), /is-empty/);
});

test("homepage: a long run name gets size numbers so it never breaks mid-word on a computer (19 Dec 2026)", async () => {
  const { titleFit } = await import("../events/event-view.mjs");
  assert.equal(titleFit("RUNNING TOGETHER – DOI PANG KHON 12K"), "--fit-w:8;--fit-t:36;--fit-lh:.86");
  assert.match(titleFit("วิ่งเทรลดอยปางขอนด้วยกัน"), /--fit-w:6;.*--fit-lh:1\.15/);
  const s = next(renderHome(HOME, [ev({}, { title: "RUNNING TOGETHER – DOI PANG KHON 12K" })], NOW, null));
  assert.match(s, /<h2 id="next-h" class="disp2 x" style="[^"]*--fit-w:8;--fit-t:36;--fit-lh:\.86">/);
  assert.match(s, /data-slug="test-run-1220"/);
  assert.match(HOME, /#next\[data-slug\] \.row\{container-type:inline-size\}/, "the homepage sheet uses the size numbers");
});
