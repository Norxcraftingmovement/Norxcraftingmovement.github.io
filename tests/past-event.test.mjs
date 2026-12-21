// A meetup whose day has ended (Thai time) says so on its page (แมน, 21 Dec 2026, first case: Doi Pang Khon 20 Dec).
// Same day rule as the Events list: over at the end of its day, 23:59:59 +07:00. Nothing here is special to one meetup.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "../src/events-worker.mjs";
import * as cat from "../src/event-catalog.mjs";

const PROD = "https://norxcraftingmovement.com";
const MADE = Date.parse("2027-01-01T08:00:00+07:00");
let clock = MADE;
const realNow = Date.now; test.before(() => { Date.now = () => clock; }); test.after(() => { Date.now = realNow; });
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
  const env = { EVENTS_DB: d1(s), EVENTS_TEST_MODE: "1", EVENTS_REGISTRATION_OPEN: "0", REGISTRATION_LIMITER: { limit: async () => ({ success: true }) },
    MEDIA_BUCKET: { get: async () => null }, ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } };
  return { env, db: env.EVENTS_DB };
}
const content = (o = {}) => ({ title: "ทดสอบ นัดซ้อมสมมติ", kind: "trail", date: "2027-01-10", meetTime: "06:00", startTime: "06:30", distanceKm: 12, elevationM: 450,
  place: "จุดนัดสมมติ", area: "เมืองเชียงราย", mapUrl: "https://maps.app.goo.gl/test", chatUrl: "https://m.me/j/test", type: "practice", ...o });
async function make(db, o = {}, { open = true, capacity = null } = {}) {
  const ev = await cat.adminCreate(db, "tester", { slug: o.slug || "past-run", content: content(o), capacity }, MADE);
  await cat.adminSetStatus(db, "tester", ev.id, { status: "published", registrationOpen: open }, MADE);
  return ev;
}
const req = (env, path, init) => worker.fetch(new Request(PROD + path, init), env);
const page = async (env, slug) => (await req(env, "/events/" + slug + "/")).text();
const state = async (env, slug) => (await req(env, "/api/events/e/" + slug + "/registration")).json();
const signUp = (env, slug) => req(env, "/api/events/e/" + slug + "/registration", { method: "POST", headers: { Origin: PROD, "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.1" },
  body: JSON.stringify({ key: crypto.randomUUID(), fullName: "ทดสอบ สมมติ", phone: "0800000000", emergencyName: "ผู้ติดต่อ สมมติ", emergencyPhone: "0800000001", safetyAccepted: true }) });

test("over at the end of its day, Thai time: 23:59 still the old page, 00:00 says it is over", async () => {
  const { env, db } = setup();
  await make(db);
  assert.equal((await signUp(env, "past-run")).status, 201);
  clock = Date.parse("2027-01-10T23:59:00+07:00");
  let html = await page(env, "past-run");
  assert.doesNotMatch(html, /นัดนี้ผ่านไปแล้ว/);
  assert.match(html, /<p class="reg-state">ตอนนี้ปิดลงชื่อ<\/p>/, "on the day, after the start: closed, as before");
  assert.equal((await state(env, "past-run")).reason, "CLOSED");
  clock = Date.parse("2027-01-11T00:00:00+07:00"); // = 2027-01-10T17:00Z, so a UTC date would still say the 10th
  html = await page(env, "past-run");
  assert.match(html, /<p class="reg-state past">นัดนี้ผ่านไปแล้ว<\/p>/);
  assert.match(html, /<dt>สถานะ<\/dt><dd>นัดนี้ผ่านไปแล้ว<\/dd>/);
  assert.match(html, /<h2 id="past-title">นัดนี้ผ่านไปแล้ว<\/h2>/);
  const s = await state(env, "past-run");
  assert.equal(s.reason, "PAST"); assert.equal(s.open, false); assert.equal(s.past, true);
});

test("a page that is over: no sign-up form, button or 'wait for sign-ups' words; details, map and chat stay", async () => {
  const { env, db } = setup();
  await make(db);
  await signUp(env, "past-run");
  clock = Date.parse("2027-01-12T09:00:00+07:00");
  const html = await page(env, "past-run");
  for (const gone of [/registration-form/, /event-register\.mjs/, /jump-register/, /href="#register"/, /ติดตามประกาศเปิด/, /ลงชื่อไปซ้อม</, /ตอนนี้ปิดลงชื่อ/, /class="reg-count"/, /คนลงชื่อแล้ว/])
    assert.doesNotMatch(html, gone, String(gone));
  assert.match(html, /เปิดแผนที่จุดนัด/); assert.match(html, /href="https:\/\/maps\.app\.goo\.gl\/test"/);
  assert.match(html, /เข้าห้องพูดคุยของนัดนี้/);
  assert.match(html, /<dt>จุดนัด<\/dt><dd>จุดนัดสมมติ · เมืองเชียงราย<\/dd>/);
  assert.match(html, /<a class="button" href="\/events\/#upcoming">ดูนัดถัดไป<\/a>/, "no next meetup in the list: open the Events page");
});

test("the way to the next meetup: the soonest one still on the Events list", async () => {
  const { env, db } = setup();
  await make(db);
  await make(db, { slug: "later-run", title: "ทดสอบ นัดหลัง", date: "2027-02-07" });
  await make(db, { slug: "next-run", title: "ทดสอบ นัดถัดไป", date: "2027-01-17" });
  clock = Date.parse("2027-01-11T00:00:00+07:00");
  const html = await page(env, "past-run");
  assert.equal((html.match(/href="\/events\/next-run\/">ดูนัดถัดไป</g) || []).length, 2, "header button and the section below");
  assert.match(html, /นัดถัดไป <b>ทดสอบ นัดถัดไป<\/b> · อาทิตย์ 17 มกราคม 2027/);
});

test("over wins over full and over a cut-off set after the day; sign-ups are refused", async () => {
  const { env, db } = setup();
  await make(db, { slug: "full-run" }, { capacity: 1 });
  await signUp(env, "full-run");
  await make(db, { slug: "late-cutoff", cutoff: "2027-01-12T12:00" });
  clock = Date.parse("2027-01-11T08:00:00+07:00");
  assert.equal((await state(env, "full-run")).reason, "PAST");
  assert.doesNotMatch(await page(env, "full-run"), /เต็มแล้ว/);
  const s = await state(env, "late-cutoff");
  assert.equal(s.reason, "PAST"); assert.equal(s.open, false);
  assert.equal((await signUp(env, "late-cutoff")).status, 409);
});

test("meetups not over yet keep the same page, and the Events list rule is the same moment", async () => {
  const { env, db } = setup();
  await make(db, { slug: "open-run" });
  await make(db, { slug: "closed-run", type: "event", fee: 100 }, { open: false });
  for (const slug of ["open-run", "closed-run"]) {
    const html = await page(env, slug);
    assert.doesNotMatch(html, /นัดนี้ผ่านไปแล้ว|ดูนัดถัดไป|past-run/, slug);
    assert.match(html, /<section class="section registration" id="register"/, slug);
    assert.match(html, /event-register\.mjs/, slug);
    assert.notEqual((await state(env, slug)).reason, "PAST");
  }
  assert.match(await page(env, "open-run"), /<a class="button" href="#register">ลงชื่อไปซ้อม<\/a>/);
  const list = async () => (await (await req(env, "/api/events/list")).json()).events.map((e) => e.slug);
  clock = Date.parse("2027-01-10T23:59:58+07:00");
  assert.deepEqual(await list(), ["open-run", "closed-run"]);
  assert.doesNotMatch(await page(env, "open-run"), /นัดนี้ผ่านไปแล้ว/);
  clock = Date.parse("2027-01-10T23:59:59+07:00");
  assert.deepEqual(await list(), [], "leaves the Events list ...");
  assert.match(await page(env, "open-run"), /นัดนี้ผ่านไปแล้ว/, "... at the same moment the page says it is over");
});

test("a page made before the end of the day and read after it: the script says it is over too", () => {
  const js = readFileSync(new URL("../events/event-register.mjs", import.meta.url), "utf8");
  assert.match(js, /s\.reason === "PAST"\) showPast\(\)/);
  assert.match(js, /"\/events\/#upcoming"/);
  assert.match(js, /\.reg-count"\)\?\.remove\(\)/);
});
