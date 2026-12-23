// [Claude] "กิจกรรมที่ผ่านมา" on the Events page (แมน picked layout A, 22 Dec 2026): meetups from /admin whose day has ended,
// newest first, link to each meetup's own page, no sign-up count. All event data here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import * as cat from "../src/event-catalog.mjs";
import { renderPast, livePageFetch } from "../src/home-next-run.mjs";

const EVENTS = readFileSync(new URL("../events/index.html", import.meta.url), "utf8");
const MADE = Date.parse("2026-11-01T08:00:00+07:00");
function d1(s) {
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), first: async () => s.prepare(sql).get(...a) ?? null, all: async () => ({ results: s.prepare(sql).all(...a) }), run: async () => ({ meta: { changes: s.prepare(sql).run(...a).changes } }) });
  return { prepare: (sql) => st(sql) };
}
function db() {
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) {
    if (f.startsWith("0007")) continue;
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  }
  return { raw: s, db: d1(s) };
}
const content = (o = {}) => ({ title: "ทดสอบ นัดสมมติ", kind: "trail", date: "2026-12-20", meetTime: "06:00", startTime: "06:30", distanceKm: 12, area: "เมืองเชียงราย", type: "practice", ...o });
async function make(t, slug, o = {}, status = "published") {
  const ev = await cat.adminCreate(t.db, "tester", { slug, content: content(o) }, MADE);
  if (status !== "draft") await cat.adminSetStatus(t.db, "tester", ev.id, { status }, MADE);
  return ev;
}
const past = (html) => html.slice(html.indexOf('<section id="past"'), html.indexOf("</section>", html.indexOf('<section id="past"')));

test("publicPast: only published meetups whose day has ended (Thai time), newest first, no counts", async () => {
  const t = db();
  await make(t, "run-dec-06", { date: "2026-12-06", title: "นัดหก" });
  await make(t, "run-dec-20", { date: "2026-12-20", title: "นัดยี่สิบ" });
  await make(t, "run-jan-17", { date: "2027-01-17", title: "นัดหน้า" });
  await make(t, "run-draft", { date: "2026-12-10" }, "draft");
  await make(t, "run-archived", { date: "2026-12-11" }, "archived");
  // Another group's run (type "other", from the other branch) is not a NORX meetup: keep it out even if it exists in the table.
  t.raw.prepare("UPDATE events SET content=json_set(content,'$.type','other') WHERE slug='run-dec-06'").run();
  await make(t, "run-dec-13", { date: "2026-12-13", title: "อีเวนต์สิบสาม", type: "event", fee: 100 });
  const list = await cat.publicPast(t.db, Date.parse("2026-12-22T08:00:00+07:00"));
  assert.deepEqual(list.map((e) => e.slug), ["run-dec-20", "run-dec-13"]);
  assert.deepEqual(list[0], { slug: "run-dec-20", url: "/events/run-dec-20/", picture: null, title: "นัดยี่สิบ", date: "2026-12-20", type: "practice", kind: "trail", distanceKm: 12, area: "เมืองเชียงราย", story: false });
  assert.equal(list[1].type, "event");
  for (const e of list) assert.ok(!("registration" in e) && !("signedUp" in e));
});

test("publicPast: same moment as the Events list, the meetup moves at 23:59:59 +07:00", async () => {
  const t = db();
  await make(t, "run-dec-20", { date: "2026-12-20" });
  assert.equal((await cat.publicPast(t.db, Date.parse("2026-12-20T23:59:58+07:00"))).length, 0);
  assert.equal((await cat.publicList(t.db, Date.parse("2026-12-20T23:59:58+07:00"))).length, 1);
  assert.equal((await cat.publicPast(t.db, Date.parse("2026-12-20T23:59:59+07:00"))).length, 1);
  assert.equal((await cat.publicList(t.db, Date.parse("2026-12-20T23:59:59+07:00"))).length, 0);
});

const row = (i, o = {}) => ({ slug: "run-" + i, url: "/events/run-" + i + "/", picture: "/media/events/e/run-" + i + "/poster", title: "นัด <" + i + ">", date: "2026-12-20", type: "practice", kind: "trail", distanceKm: 12, area: "เชียงราย", ...o });

test("renderPast: no past meetups leaves the section exactly as the static page", () => {
  assert.equal(renderPast(EVENTS, []), EVENTS);
  assert.equal(renderPast(EVENTS, null), EVENTS);
});

test("renderPast: one meetup row with picture, date, kind, line and link; Community button kept", () => {
  const s = past(renderPast(EVENTS, [row(1)]));
  assert.match(s, /<h2>Past Runs<\/h2><p class="past-lead">นัดวิ่งที่ NORX จัดไปแล้ว เรียงจากครั้งล่าสุด<\/p><div class="past-list">/);
  assert.match(s, /<article class="event past" data-source="back-office" data-slug="run-1"><img class="ev-ph" src="\/media\/events\/e\/run-1\/poster"/);
  assert.match(s, /<p class="meta">อาทิตย์ 20 ธันวาคม 2026 · Group Run<\/p>/);
  assert.match(s, /<h3[^>]*>นัด &lt;1&gt;<\/h3><p class="ev-line">Trail · ประมาณ 12 กม. · เชียงราย<\/p>/);
  assert.match(s, /<a class="button ghost" href="\/events\/run-1\/" aria-label="ดูรายละเอียด นัด &lt;1&gt;">ดูรายละเอียด<\/a>/);
  assert.match(s, /<a class="button ghost all" href="\/community\/">ดูรูปทั้งหมดใน Community<\/a>/);
  assert.doesNotMatch(s, /past-more|hidden|ลงชื่อแล้ว|สมัครแล้ว|→|←/);
});

test("renderPast: a meetup without a picture gets the plain box; an event says Event; missing facts drop out of the line", () => {
  const s = past(renderPast(EVENTS, [row(2, { picture: null, type: "event", kind: "road", distanceKm: null, area: "" })]));
  assert.match(s, /<article class="event past noph"[^>]*><div class="ev-ph ev-ph-none" aria-hidden="true">NORX<\/div>/);
  assert.match(s, /· Event<\/p>/);
  assert.match(s, /<p class="ev-line">Road<\/p>/);
});

test("renderPast: more than 6 shows 6, hides the rest behind one button", () => {
  const s = past(renderPast(EVENTS, Array.from({ length: 8 }, (_, i) => row(i + 1))));
  assert.equal((s.match(/<article class="event past"/g) || []).length, 8);
  assert.equal((s.match(/<article class="event past"[^>]*hidden=""/g) || []).length, 2);
  assert.match(s, /data-slug="run-6">/);
  assert.match(s, /data-slug="run-7" hidden="">/);
  assert.match(s, /<button type="button" class="button ghost past-more">ดูเพิ่มอีก 2 ครั้ง<\/button>\s*<a class="button ghost all"/);
  assert.equal(past(renderPast(EVENTS, Array.from({ length: 6 }, (_, i) => row(i + 1)))).includes("past-more"), false);
});

test("Events page first HTML from the Worker carries the past list; a database error leaves the page as the static file", async () => {
  const t = db();
  await make(t, "run-dec-20", { date: "2026-12-20", title: "นัดยี่สิบ" });
  const ASSETS = { fetch: async () => new Response(EVENTS, { headers: { "Content-Type": "text/html; charset=utf-8" } }) };
  const now = Date.parse("2026-12-22T08:00:00+07:00");
  const html = await (await livePageFetch(new Request("https://norxcraftingmovement.com/events/"), { EVENTS_DB: t.db, ASSETS }, now)).text();
  assert.match(past(html), /data-slug="run-dec-20"/);
  const broken = { prepare: () => { throw new Error("down"); } };
  const html2 = await (await livePageFetch(new Request("https://norxcraftingmovement.com/events/"), { EVENTS_DB: broken, ASSETS }, now)).text();
  assert.equal(past(html2), past(EVENTS));
  const home = await (await livePageFetch(new Request("https://norxcraftingmovement.com/"), { EVENTS_DB: t.db, ASSETS: { fetch: async () => new Response(readFileSync(new URL("../index.html", import.meta.url), "utf8"), { headers: { "Content-Type": "text/html" } }) } }, now)).text();
  assert.doesNotMatch(home, /past-list/);
});
