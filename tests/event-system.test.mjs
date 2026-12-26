// Event system round 1 — public side. All data made up.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "../src/events-worker.mjs";
import * as cat from "../src/event-catalog.mjs";
import { nearbySection, nearbyPlaces } from "../src/event-page.mjs";
import { PLACES } from "../src/places-library.mjs";

const PROD = "https://norxcraftingmovement.com", LOCAL = "http://localhost:8787", PREVIEW = "https://claude-x-norx-crafting-movement.norx-craftingmovement.workers.dev";
const NOW = Date.parse("2027-01-01T08:00:00+07:00");
function d1(s) {
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), first: async () => s.prepare(sql).get(...a) ?? null, all: async () => ({ results: s.prepare(sql).all(...a) }), run: async () => ({ meta: { changes: s.prepare(sql).run(...a).changes } }) });
  return { prepare: (sql) => st(sql) };
}
function setup({ core = true } = {}) {
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) {
    if (f.startsWith("0007") || (!core && f >= "0006")) continue;
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  }
  const posters = new Map();
  const env = { EVENTS_DB: d1(s), EVENTS_TEST_MODE: "1", EVENTS_REGISTRATION_OPEN: "0", REGISTRATION_LIMITER: { limit: async () => ({ success: true }) },
    MEDIA_BUCKET: { get: async (k) => posters.has(k) ? { body: posters.get(k), httpMetadata: { contentType: "image/jpeg" } } : null },
    ASSETS: { fetch: async (r) => new URL(r.url).pathname.startsWith("/events/move-kids-2026") || new URL(r.url).pathname === "/events/" ? new Response("static page") : new Response("not found", { status: 404 }) } };
  return { s, env, posters, db: env.EVENTS_DB };
}
const content = (o = {}) => ({ title: "ทดสอบ เทรลปีใหม่", kind: "trail", date: "2027-01-10", meetTime: "05:45", startTime: "06:00", distanceKm: 12, elevationM: 400, fee: 0,
  place: "จุดนัดสมมติ", area: "เทิง เชียงราย", fit: "มือใหม่เดินสลับวิ่งได้", partner: "แบรนด์สมมติ", hashtag: "ทดสอบNORX", schedule: [{ time: "05:45", text: "รวมตัว" }], ...o });
async function make(db, o = {}, { publish = true, open = true, capacity = null } = {}) {
  const ev = await cat.adminCreate(db, "tester", { slug: o.slug || "trail-2027-01-10", content: content(o), capacity }, NOW);
  if (publish) await cat.adminSetStatus(db, "tester", ev.id, { status: "published", registrationOpen: open }, NOW);
  return ev;
}
const req = (env, url, init) => worker.fetch(new Request(url, init), env);
const person = (o = {}) => ({ key: crypto.randomUUID(), fullName: "ทดสอบ สมมติ", phone: "0800000000", emergencyName: "ผู้ติดต่อ สมมติ", emergencyPhone: "0800000001", age: 30, experience: "new", termsAccepted: true, safetyAccepted: true, mediaConsent: false, ...o });
const post = (env, base, slug, body) => req(env, base + "/api/events/e/" + slug + "/registration", { method: "POST", headers: { Origin: base, "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.1" }, body: JSON.stringify(body) });

// The worker uses Date.now(); freeze it for these tests.
const realNow = Date.now; test.before(() => { Date.now = () => NOW; }); test.after(() => { Date.now = realNow; });

// Data Contract P0-02 (Phase 3 handover, 23 Dec 2026): without the events table the run list is unknown, not empty, so the
// API answers 503 (it used to answer 200 with an empty list). Static pages still go out as they are.
test("before migration 0006: the run list answers unavailable, static pages as today", async () => {
  const { env } = setup({ core: false });
  const list = await req(env, PROD + "/api/events/list");
  assert.equal(list.status, 503); assert.deepEqual(await list.json(), { error: "UNAVAILABLE" });
  // Codex QA P3 (26 Dec 2026): a run page can't say "no such run" without the table either: 503, like the list.
  assert.equal((await req(env, PROD + "/events/trail-x/")).status, 503);
  assert.equal(await (await req(env, PROD + "/events/move-kids-2026/")).text(), "static page");
});

test("only published events show; list, detail and page", async () => {
  const { env, db } = setup();
  await make(db, { slug: "draft-one", title: "ร่าง ห้ามขึ้น" }, { publish: false });
  await make(db);
  const { events } = await (await req(env, PROD + "/api/events/list")).json();
  assert.equal(events.length, 1); assert.equal(events[0].url, "/events/trail-2027-01-10/"); assert.equal(events[0].registration.open, true);
  assert.equal("posterKey" in events[0], false);
  assert.equal((await req(env, PROD + "/events/draft-one/")).status, 404, "draft is not public");
  const r = await req(env, PROD + "/events/trail-2027-01-10/"); const html = await r.text();
  assert.equal(r.status, 200); assert.match(r.headers.get("content-type"), /text\/html/);
  assert.match(html, /<h1>ทดสอบ เทรลปีใหม่<\/h1>/);
  assert.match(html, /อาทิตย์ 10 มกราคม 2027/, "one year style (ค.ศ.)"); assert.doesNotMatch(html, /2570/);
  assert.match(html, /ยินยอมให้ NORX และ แบรนด์สมมติ ถ่ายภาพและวิดีโอในกิจกรรม ทดสอบ เทรลปีใหม่/);
  assert.match(html, /เคยวิ่งเทรลเป็นประจำ/); assert.match(html, /ชื่อเล่น <span class="optional">ไม่บังคับ<\/span>/);
  assert.doesNotMatch(html, /noindex/); assert.match(html, /rel="canonical" href="https:\/\/norxcraftingmovement.com\/events\/trail-2027-01-10\/"/);
  assert.equal((await req(env, PROD + "/events/trail-2027-01-10")).status, 301);
});

test("road events use road wording; text is escaped", async () => {
  const { env, db } = setup();
  await make(db, { slug: "road-x", kind: "road", title: "วิ่ง <b>ถนน</b>", partner: "" });
  const html = await (await req(env, PROD + "/events/road-x/")).text();
  assert.match(html, /วิ่งเป็นประจำ/); assert.doesNotMatch(html, /เทรลเป็นประจำ/);
  assert.match(html, /วิ่ง &lt;b&gt;ถนน&lt;\/b&gt;/); assert.match(html, /ยินยอมให้ NORX ถ่ายภาพ/);
});

test("sign-up: works on the real site, safe retry, capacity, closed, preview never writes", async () => {
  const { env, db, s } = setup();
  await make(db, {}, { capacity: 2 });
  assert.equal((await (await req(env, PREVIEW + "/api/events/e/trail-2027-01-10/registration")).json()).reason, "PREVIEW");
  assert.equal((await post(env, PREVIEW, "trail-2027-01-10", person())).status, 403);
  assert.equal(s.prepare("SELECT COUNT(*) n FROM event_registrations").get().n, 0);
  const a = person(); let r = await post(env, PROD, "trail-2027-01-10", a); const first = await r.json();
  assert.equal(r.status, 201); assert.match(first.reference, /^NX-[A-Z2-9]{6}$/);
  r = await post(env, PROD, "trail-2027-01-10", a); assert.equal((await r.json()).reference, first.reference, "same key = same reference");
  assert.equal((await post(env, PROD, "trail-2027-01-10", person({ nickname: "เล่น", emergencyRelationship: "เพื่อน" }))).status, 201);
  r = await post(env, PROD, "trail-2027-01-10", person()); assert.equal(r.status, 409); assert.equal((await r.json()).error, "FULL");
  assert.equal(s.prepare("SELECT COUNT(*) n FROM event_registrations").get().n, 2);
  assert.equal((await post(env, PROD, "trail-2027-01-10", person({ termsAccepted: false }))).status, 400);
  assert.equal((await post(env, PROD, "trail-2027-01-10", { ...person(), extra: 1 })).status, 400);
  const cross = await req(env, PROD + "/api/events/e/trail-2027-01-10/registration", { method: "POST", headers: { Origin: "https://evil.example", "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.1" }, body: JSON.stringify(person()) });
  assert.equal(cross.status, 403);
  await make(db, { slug: "closed-x" }, { open: false });
  r = await post(env, PROD, "closed-x", person()); assert.equal((await r.json()).error, "CLOSED");
  const pc = await make(db, { slug: "past-cutoff" });
  await assert.rejects(cat.adminSetStatus(db, "t", (await cat.adminUpdate(db, "t", pc.id, { content: content({ cutoff: "2026-12-31T20:00" }) }, NOW)).id, { registrationOpen: true }, NOW), /เลยเวลาปิดรับ/);
  r = await post(env, PROD, "past-cutoff", person()); assert.equal((await r.json()).error, "CLOSED");
  const payload = JSON.parse(s.prepare("SELECT payload FROM event_registrations LIMIT 1").get().payload);
  assert.equal("key" in payload, false); assert.equal(payload.fullName, "ทดสอบ สมมติ");
});

test("poster is served from the media bucket only for a published event", async () => {
  const { env, db, s, posters } = setup();
  const ev = await make(db);
  await cat.adminSetPoster(db, "tester", ev.id, "event-system/trail-2027-01-10/poster-1.jpg", NOW); posters.set("event-system/trail-2027-01-10/poster-1.jpg", "IMG");
  let r = await req(env, PROD + "/media/events/e/trail-2027-01-10/poster"); assert.equal(r.status, 200); assert.equal(await r.text(), "IMG");
  s.prepare("UPDATE events SET status='draft'").run();
  r = await req(env, PROD + "/media/events/e/trail-2027-01-10/poster"); assert.equal(r.status, 404);
});

test("MOVE KIDS keeps its own page and route", async () => {
  const { env, db } = setup();
  await make(db);
  assert.equal(await (await req(env, PROD + "/events/move-kids-2026/")).text(), "static page");
  const r = await req(env, LOCAL + "/api/events/move-kids-2026/registration"); assert.equal(r.status, 200);
  assert.throws(() => cat.cleanSlug("move-kids-2026"));
});

test("an ended event drops off the list after its day", async () => {
  const { env, db } = setup();
  await make(db, { slug: "old-run", date: "2026-12-20" }, { open: false });
  assert.equal((await (await req(env, PROD + "/api/events/list")).json()).events.length, 0);
});

test("closed sign-up: the page still opens, but nothing invites people to sign up", async () => {
  const { env, db } = setup();
  await make(db, {}, { open: false });
  const { events } = await (await req(env, PROD + "/api/events/list")).json();
  assert.equal(events.length, 1, "a published event with sign-up closed stays listed"); assert.equal(events[0].registration.open, false);
  const r = await req(env, PROD + "/events/trail-2027-01-10/"); const html = await r.text();
  assert.equal(r.status, 200);
  assert.doesNotMatch(html, /<a class="button" href="#register">/, "no sign-up button at the top");
  assert.match(html, /<p class="reg-state">ปิดรับสมัครแล้ว<\/p>/);
  assert.match(html, /<dt>รับสมัคร<\/dt><dd>ปิดรับสมัครแล้ว<\/dd>/, "facts don't promise a closing date");
});

test("chat room link: shown as a button only when set, https only", async () => {
  const { env, db } = setup();
  await make(db, { slug: "with-chat", chatUrl: "https://m.me/ch/TESTROOM/", mapUrl: "https://maps.example.com/meet" });
  await make(db, { slug: "no-chat", mapUrl: "https://maps.example.com/meet" });
  const withChat = await (await req(env, PROD + "/events/with-chat/")).text();
  assert.equal((withChat.match(/href="https:\/\/m\.me\/ch\/TESTROOM\/"[^>]*><svg class="chat-icon"[^]*?<\/svg><span>เข้าห้องพูดคุย</g) || []).length, 2, "info section + after sign-up, each with the Messenger icon");
  const done = withChat.slice(withChat.indexOf('id="registration-success"'));
  assert.ok(done.indexOf("เข้าห้องพูดคุย") < done.indexOf("เปิดแผนที่<"), "after sign-up, the chat room comes first");
  assert.match(done, /<a class="button outline" href="[^"]*"[^>]*>เปิดแผนที่</, "map is the outlined second button when there is a chat room");
  const info = withChat.slice(withChat.indexOf('class="detail-actions"'), withChat.indexOf('id="register"'));
  assert.ok(info.indexOf("เข้าห้องพูดคุย") < info.indexOf("เปิดแผนที่<"), "info section: chat room first, then map");
  assert.match(info, /<a class="button chat"/, "info section: chat room is the main button");
  assert.match(info, /<a class="button outline" href="[^"]*"[^>]*>เปิดแผนที่</, "info section: map is outlined");
  const noChatPage = await (await req(env, PROD + "/events/no-chat/")).text();
  assert.match(noChatPage.slice(noChatPage.indexOf('id="registration-success"')), /<a class="button" href="[^"]*"[^>]*>เปิดแผนที่</, "map stays the main button without a chat room");
  assert.match(withChat, /class="chat-icon"[^>]*><path fill="currentColor"/, "icon takes the button's text colour");
  await make(db, { slug: "line-chat", chatUrl: "https://line.me/R/ti/g/TESTGROUP" });
  await make(db, { slug: "other-chat", chatUrl: "https://chat.example.com/room" });
  const lineChat = await (await req(env, PROD + "/events/line-chat/")).text();
  const otherChat = await (await req(env, PROD + "/events/other-chat/")).text();
  assert.equal((lineChat.match(/class="chat-icon"/g) || []).length, 2, "LINE link gets the LINE icon");
  assert.doesNotMatch(otherChat, /chat-icon/, "other apps: text only");
  assert.match(otherChat, /เข้าห้องพูดคุย/);
  const noChat = await (await req(env, PROD + "/events/no-chat/")).text();
  assert.doesNotMatch(noChat, /เข้าห้องพูดคุย/);
  for (const bad of ["javascript:alert(1)", "http://m.me/ch/x", "https://u:p@m.me/x", "not a link"])
    await assert.rejects(cat.adminCreate(db, "t", { slug: "bad-chat-" + Math.random().toString(36).slice(2, 7), content: content({ chatUrl: bad }) }, NOW), /ห้องพูดคุย/);
});

test("schedule: meet and start times come from their own fields, same times join into one line", async () => {
  const { env, db } = setup();
  await make(db, { slug: "plan-merge", meetTime: "06:00", startTime: "06:30", schedule: [{ time: "06:00", text: "รวมตัวเช็คชื่อ" }, { time: "11:00", text: "จบการซ้อม" }] });
  await make(db, { slug: "plan-none", meetTime: "06:00", startTime: "06:30", schedule: [] });
  const html = await (await req(env, PROD + "/events/plan-merge/")).text();
  const plan = html.slice(html.indexOf('id="schedule"'));
  assert.match(plan, /<dt>06:00<\/dt><dd>นัดพบ · รวมตัวเช็คชื่อ<\/dd>/, "same time joined");
  assert.match(plan, /<dt>06:30<\/dt><dd>ออกวิ่ง<\/dd>[^]*<dt>11:00<\/dt><dd>จบการซ้อม<\/dd>/, "start time added, rows in time order");
  assert.equal((plan.match(/<dt>06:00<\/dt>/g) || []).length, 1, "no second 06:00 row");
  const none = await (await req(env, PROD + "/events/plan-none/")).text();
  assert.doesNotMatch(none, /id="schedule"/, "no extra rows: times stay in the facts only");
});

test("things to bring: ticked items show as a list, the free text follows, unknown items are refused", async () => {
  const { env, db } = setup();
  await make(db, { slug: "bring-list", bringItems: ["water", "headlamp"], bring: "น้ำอย่างน้อย 500 ml" });
  await make(db, { slug: "bring-old", bring: "ข้อความเดิมแบบพิมพ์" });
  const html = await (await req(env, PROD + "/events/bring-list/")).text();
  assert.match(html, /<ul class="bring"><li>เป้น้ำหรือขวดน้ำ<\/li><li>ไฟฉายคาดหัว<\/li><li>น้ำอย่างน้อย 500 ml<\/li><\/ul>/);
  const old = await (await req(env, PROD + "/events/bring-old/")).text();
  assert.match(old, /<h3>What to Bring<\/h3><p>ข้อความเดิมแบบพิมพ์<\/p>/, "older events keep their typed text");
  await assert.rejects(cat.adminCreate(db, "t", { slug: "bring-bad", content: content({ bringItems: ["rocket"] }) }, NOW), /สิ่งที่ต้องเตรียม/);
});

test("practice run: short sign-up form, practice wording, no fee; older events stay full events", async () => {
  const { env, db, s } = setup();
  const ev = await make(db, { slug: "practice-run", type: "practice", fee: 300, feeNote: "ค่าสมัครสมมติ", partner: "แบรนด์สมมติ", bringItems: ["water", "headlamp"], bring: "น้ำอย่างน้อย 500 ml" });
  assert.equal(ev.content.type, "practice"); assert.equal(ev.content.fee, 0); assert.equal(ev.content.feeNote, ""); assert.equal(ev.content.partner, "");
  const old = await make(db, { slug: "old-event" }); assert.equal(old.content.type, "event", "no type = full event");
  await assert.rejects(cat.adminCreate(db, "t", { slug: "bad-type", content: content({ type: "party" }) }, NOW), /Event, Group Run หรือ Community Run/);
  const html = await (await req(env, PROD + "/events/practice-run/")).text();
  assert.match(html, /data-type="practice"/); assert.match(html, /<h2 id="register-title">ลงชื่อเข้าร่วม<\/h2>/);
  assert.doesNotMatch(html, /name="age"|name="experience"|name="termsAccepted"|ค่าสมัคร/);
  assert.match(html, /name="safetyAccepted"/); assert.match(html, />ลงชื่อ<\/button>/);
  const form = html.slice(html.indexOf('id="register"'));
  assert.match(form, /<ul class="bring"><li>เป้น้ำหรือขวดน้ำ<\/li><li>ไฟฉายคาดหัว<\/li><li>น้ำอย่างน้อย 500 ml<\/li><\/ul>/, "the sign-up form lists the run's things to bring");
  assert.match(form, /จะเตรียมของตามรายการนี้มาเอง/);
  const css = (await import("node:fs")).readFileSync(new URL("../events/event-page.css", import.meta.url), "utf8");
  assert.match(css, /#registration-success \.button \{ margin-top: 10px; \}/, "success buttons have space between them");
  assert.match(css, /#registration-success \.button\.outline \{ background: transparent/, "the map is an outlined second button");
  assert.match(css, /#registration-success \.success-back \{[^}]*text-decoration: underline/, "sign up another is a text link");

  assert.match(html, /<h3>What to Bring<\/h3><ul class="bring"><li>เป้น้ำหรือขวดน้ำ<\/li><li>ไฟฉายคาดหัว<\/li><li>น้ำอย่างน้อย 500 ml<\/li><\/ul>/, "a practice run keeps its things-to-bring list");
  const full = await (await req(env, PROD + "/events/old-event/")).text();
  assert.match(full, /data-type="event"/); assert.match(full, /name="age"/); assert.match(full, />ส่งใบสมัคร<\/button>/);
  const short = { key: crypto.randomUUID(), fullName: "ทดสอบ ซ้อม", phone: "0800000000", emergencyName: "ผู้ติดต่อ สมมติ", emergencyPhone: "0800000001", safetyAccepted: true, mediaConsent: true };
  let r = await post(env, PROD, "practice-run", short); assert.equal(r.status, 201);
  assert.equal((await post(env, PROD, "practice-run", { ...short, key: crypto.randomUUID(), safetyAccepted: false })).status, 400);
  assert.equal((await post(env, PROD, "practice-run", { ...short, key: crypto.randomUUID(), emergencyPhone: "" })).status, 400);
  assert.equal((await post(env, PROD, "practice-run", person())).status, 400, "the full form is refused on a practice run");
  assert.equal((await post(env, PROD, "old-event", { ...short, key: crypto.randomUUID() })).status, 400, "the short form is refused on a full event");
  const payload = JSON.parse(s.prepare("SELECT payload FROM event_registrations").get().payload);
  assert.deepEqual(Object.keys(payload).sort(), ["emergencyName", "emergencyPhone", "fullName", "mediaConsent", "phone", "safetyAccepted", "type"]);
  const rows = await cat.adminRegistrations(db, ev.id); assert.equal(rows[0].fullName, "ทดสอบ ซ้อม");
});

test("sign-up count: shown on the event page and in the list from the first person (แมน: โชว์ทุกจำนวน)", async () => {
  const { env, db } = setup();
  await make(db, { slug: "count-run" });
  let html = await (await req(env, PROD + "/events/count-run/")).text();
  assert.doesNotMatch(html, /class="reg-count"/, "no count before anyone signs up");
  assert.equal((await post(env, PROD, "count-run", person())).status, 201);
  html = await (await req(env, PROD + "/events/count-run/")).text();
  assert.match(html, /<p class="reg-count"><strong>1<\/strong> <span>คนสมัครแล้ว<\/span><\/p>/);
  assert.ok(html.indexOf('class="reg-count"') < html.indexOf('href="#register"'), "the count sits above the sign-up button");
  const list = await (await req(env, PROD + "/api/events/list")).json();
  assert.equal(list.events.find((e) => e.slug === "count-run").registration.signedUp, 1);
  assert.doesNotMatch(JSON.stringify(list), /ทดสอบ สมมติ|0800000000/, "the list carries a number only, no names or phones");
  await make(db, { slug: "count-practice", type: "practice" });
  assert.equal((await post(env, PROD, "count-practice", { key: crypto.randomUUID(), fullName: "ทดสอบ ซ้อม", phone: "0800000000", emergencyName: "ผู้ติดต่อ สมมติ", emergencyPhone: "0800000001", safetyAccepted: true })).status, 201);
  assert.match(await (await req(env, PROD + "/events/count-practice/")).text(), /<p class="reg-count"><strong>1<\/strong> <span>คนลงชื่อแล้ว<\/span><\/p>/);
  const live = readFileSync(new URL("../events/event-view.mjs", import.meta.url), "utf8");
  assert.match(live, /ev\.registration\.signedUp/, "event cards read the count");
});

test("food and places to stay near the meet point (แมน picked list B): nearest first, straight-line distance, hidden when empty", async () => {
  const { env, db } = setup();
  await make(db, { slug: "no-nearby" });
  assert.doesNotMatch(await (await req(env, PROD + "/events/no-nearby/")).text(), /Local Guide/, "nothing shows until places or a note are added");
  await make(db, { slug: "with-nearby", meetPoint: "19.8978160, 99.6192928", nearbyNote: "ค้างคืนที่ลานกางเต็นท์ได้",
    nearby: [{ kind: "food", name: "ร้านสมมติไกล", point: "19.95, 99.65", source: "https://www.example.com/far", checked: "2026-12-18" },
      { kind: "stay", name: "ที่พักสมมติใกล้ <x>", point: "(19.9, 99.62)", note: "ถามห้องก่อน" }, { kind: "cafe", name: "กาแฟไม่มีพิกัด" }] });
  const page = await (await req(env, PROD + "/events/with-nearby/")).text();
  const sec = page.slice(page.indexOf('id="nearby-section"'), page.indexOf("</section>", page.indexOf('id="nearby-section"')));
  assert.match(sec, /<h2 id="nearby">Local Guide<\/h2><p class="near-lead">ร้านอาหาร คาเฟ่ และที่พักใกล้จุดนัดพบ<\/p>/, "section name and line (แมน, 22 Dec 2026)");
  assert.ok(sec.indexOf("ร้านสมมติไกล") < sec.indexOf("กาแฟไม่มีพิกัด"), "nearest first, places without a pin last");
  assert.match(sec, /ที่พักสมมติใกล้ &lt;x&gt;/, "names are escaped");
  assert.match(sec, /ประมาณ 0\.3 กม\. จากจุดนัดพบ/);
  assert.match(sec, /maps\/dir\/\?api=1&amp;origin=19\.897816,99\.619293&amp;destination=19\.9,99\.62"[^>]*>เส้นทางจากจุดนัดพบ/);
  assert.match(sec, /แหล่งข้อมูล: <a href="https:\/\/www\.example\.com\/far"[^>]*>example\.com<\/a> · ตรวจ 18 ธ\.ค\. 2026/);
  assert.match(sec, /ดูที่พักรอบจุดนัดพบ/);
  // Both parts open a pin exactly on the meet point, in Google's own URL format (แมน: "จุดนัดมันคือจุดที่คนต้องไปรวมตัว นายจะมั่วไม่ได้").
  assert.match(sec, /href="https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=19\.897816,99\.619293" target="_blank" rel="noopener noreferrer">ดูที่พักรอบจุดนัดพบ/);
  assert.match(sec, /href="https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=19\.897816,99\.619293" target="_blank" rel="noopener noreferrer">ดูร้านอาหารรอบจุดนัด/);
  assert.doesNotMatch(sec, /maps\/search\/[^?"]*\/@/, "no @lat,lng search links: Google's app can ignore them");
  assert.ok(sec.indexOf('data-group="eat"') < sec.indexOf('data-group="stay"'), "ที่กิน part first, then ที่พัก (แมน: ที่กินส่วนที่กิน ที่พักส่วนที่พักสิ)");
  assert.ok(sec.indexOf("ร้านสมมติไกล") < sec.indexOf('data-group="stay"') && sec.indexOf("ที่พักสมมติใกล้") > sec.indexOf('data-group="stay"'), "each place sits in its own part");
  assert.doesNotMatch(sec, /near-filter/, "no mixed list with type buttons any more");
  assert.doesNotMatch(sec, /[→←↗↓]/, "no arrow icons (แมน)");
  for (const bad of [{ meetPoint: "somewhere" }, { meetPoint: "99, 199" }, { nearby: [{ kind: "bar", name: "x" }] }, { nearby: [{ name: "x", source: "http://x.com" }] }, { nearby: [{ point: "19.9, 99.6" }] }])
    await assert.rejects(cat.adminCreate(db, "t", { slug: "bad-near-" + Math.random().toString(36).slice(2, 7), content: content(bad) }, NOW), /จุดนัด|ที่กินที่พัก|แหล่งข้อมูล/);
});

test("NORX place library (แมน: สร้างตามแบบนี้): open places within 15 km, 4 to stay and 4 to eat, NORX picks first, 3 first on phone", () => {
  const meet = "19.9, 99.6", at = (km) => (19.9 + km / 111.2).toFixed(5) + ", 99.6";
  const lib = [
    ...[1, 2, 3, 4, 5].map((k) => ({ id: "s" + k, kind: "stay", name: "พัก " + k, point: at(k), sources: ["https://a.example/" + k], status: "open", checked: "2026-12-18" })),
    ...[1, 2, 3, 4, 5].map((k) => ({ id: "f" + k, kind: k % 2 ? "food" : "cafe", name: "กิน " + k, point: at(k + 0.5), status: "open", checked: "2026-12-10" })),
    { id: "pick", kind: "food", name: "ร้านแนะนำ", point: at(9), status: "open", district: "เทิง", area: "ตับเต่า", norx: true, norxNote: "ข้าวซอยหลังวิ่ง", phone: "053-123 456", checked: "2026-12-18" },
    { id: "far", kind: "stay", name: "ไกลเกิน", point: at(16), status: "open" },
    { id: "shut", kind: "stay", name: "ปิดแล้ว", point: at(0.2), status: "closed" },
    { id: "hide", kind: "food", name: "ซ่อนไว้", point: at(0.2), status: "hidden" },
  ];
  const rows = nearbyPlaces({ meetPoint: meet }, lib);
  assert.equal(rows.filter((r) => r.kind === "stay").length, 4);
  assert.equal(rows.filter((r) => r.kind !== "stay").length, 4);
  assert.equal(rows[0].name, "ร้านแนะนำ", "NORX pick first");
  assert.ok(!rows.some((r) => ["ไกลเกิน", "ปิดแล้ว", "ซ่อนไว้", "พัก 5"].includes(r.name)));
  const sec = nearbySection({ meetPoint: meet }, lib);
  assert.match(sec, /NORX แนะนำ/);
  assert.match(sec, /<b>NORX:<\/b> ข้าวซอยหลังวิ่ง/);
  assert.match(sec, /<p class="near-where">ตับเต่า อ\.เทิง<\/p>/, "ตำบล and อำเภอ under the name");
  assert.equal((sec.match(/near-where/g) || []).length, 1, "no empty line for places without them");
  assert.match(sec, /href="tel:053123456">โทร</);
  assert.match(sec, />รีวิว</);
  // รีวิว opens the exact place: its Google place ID when the library has one, else a pin at its own point, never a name search.
  const gidLib = [{ id: "g", kind: "cafe", name: "ร้าน ก", gid: "ChIJabc-123_x", point: at(1), status: "open", district: "เทิง" }, { id: "n", kind: "stay", name: "ที่พัก ข", point: at(2), status: "open", district: "เทิง" }];
  const gsec = nearbySection({ meetPoint: meet }, gidLib);
  assert.match(gsec, /maps\/search\/\?api=1&amp;query=%E0%B8%A3%E0%B9%89%E0%B8%B2%E0%B8%99%20%E0%B8%81&amp;query_place_id=ChIJabc-123_x"[^>]*>รีวิว/);
  assert.match(gsec, /maps\/search\/\?api=1&amp;query=[\d.]+,99\.6"[^>]*>รีวิว/);
  assert.equal(nearbySection({ meetPoint: meet }, [{ ...gidLib[0], gid: "x\"><script>" }]).includes("query_place_id"), false, "a bad place ID is dropped");
  assert.match(sec, /เส้นตรง/);
  assert.equal((sec.match(/ดูอีก 2 ที่/g) || []).length, 2, "each part has its own show-more button");
  assert.equal((sec.match(/near-extra/g) || []).length, 4, "first 2 of each part always visible");
  assert.match(sec, /ข้อมูลจากคลัง NORX ตรวจล่าสุด 18 ธ\.ค\. 2026/);
  assert.doesNotMatch(sec, /[→←↗↓]/);
  const own = nearbySection({ meetPoint: meet, nearby: [{ kind: "food", name: "ร้านแนะนำ", point: at(9) }] }, lib);
  assert.equal((own.match(/ร้านแนะนำ</g) || []).length, 1, "a place entered for this meetup is not listed twice");
  assert.match(nearbySection({ meetPoint: meet }, []), /ยังไม่มีที่กินที่ NORX ตรวจแล้วรอบจุดนัดพบนี้[\s\S]*ยังไม่มีที่พักที่ NORX ตรวจแล้วรอบจุดนัดพบนี้/, "empty library: Google Maps buttons only");
  assert.equal(nearbySection({}, lib), "", "no meet point, no note, no places: nothing");
  for (const p of PLACES) {
    assert.match(p.id, /^[a-z0-9-]+$/); assert.ok(p.kind in cat.NEARBY_KINDS); assert.ok(p.name);
    assert.match(p.point, /^-?[\d.]+, -?[\d.]+$/); assert.ok(!p.gid || /^ChIJ[\w-]+$/.test(p.gid), "place ID shape"); assert.ok(p.district && !/^อ\.|^อำเภอ/.test(p.district), "every place has its อำเภอ, plain name"); assert.ok(["open", "unsure", "closed", "hidden"].includes(p.status));
    assert.ok((p.sources || []).length && p.sources.every((u) => u.startsWith("https://")), "every place has a public https source");
    assert.match(p.checked, /^\d{4}-\d{2}-\d{2}$/);
  }
  assert.equal(new Set(PLACES.map((p) => p.id)).size, PLACES.length);
});

test("place library hide switch (/admin/places/): table 0010, public list, missing table means nothing hidden", async () => {
  const { hiddenPlaces } = await import("../src/event-public.mjs");
  const { s, env, db } = setup();
  s.exec("INSERT INTO place_hidden (place_id, hidden_at, hidden_by) VALUES ('shop-a', '2026-12-18T08:00:00Z', 'tester')");
  assert.deepEqual([...(await hiddenPlaces(db))], ["shop-a"]);
  const r = await req(env, PROD + "/api/events/places");
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.ok(Array.isArray(body.places));
  assert.equal(body.places.length, PLACES.length);
  assert.equal((await req(env, PROD + "/api/events/places", { method: "POST" })).status, 405);
  const old = setup({ core: false });
  assert.equal((await hiddenPlaces(old.db)).size, 0, "before migration 0010 nothing is hidden");
  assert.equal((await hiddenPlaces(null)).size, 0);
});

// [Claude] Brand Voice final review (แมน, 22 Dec 2026): a local run club's Community Run never takes sign-ups on the NORX site.
test("a Community Run from a local club takes no sign-ups and has no NORX page", async () => {
  const { env, db, s } = setup();
  const ev = await cat.adminCreate(db, "tester", { slug: "club-run", capacity: 30, content: { type: "other", title: "ทดสอบวิ่งเช้า 5K", organizer: "กลุ่มสมมติ",
    sourceUrl: "https://www.facebook.com/example/posts/1", date: "2027-01-10", startTime: "06:30", distanceKm: "5", place: "จุดนัดสมมติ", joinHow: "ลงทะเบียนผ่าน QR" } }, NOW);
  assert.equal(ev.capacity, null, "no seat count for a club run");
  const pub = await cat.adminSetStatus(db, "tester", ev.id, { status: "published", registrationOpen: true }, NOW);
  assert.equal(pub.registrationOpen, false, "sign-up stays closed even when asked to open");
  const r = await post(env, PROD, "club-run", person());
  assert.notEqual(r.status, 201); assert.equal(s.prepare("SELECT COUNT(*) n FROM event_registrations").get().n, 0);
  assert.notEqual((await req(env, PROD + "/events/club-run/")).status, 200, "no NORX detail page for a club run");
});

test("places แมน adds in /admin/places/add/ (table 0011) show on the places list and on meetup pages within 15 km", async () => {
  const { addedPlaces } = await import("../src/event-public.mjs");
  const { s, env, db } = setup();
  await make(db, { slug: "near-run", meetPoint: "19.900000, 99.620000" });
  s.exec(`INSERT INTO places_added (id,kind,name,point,map_url,note,norx,added_at,added_by) VALUES
    ('a-near','food','ร้านเพิ่มเองใกล้','19.910000, 99.630000','https://maps.app.goo.gl/abc','เปิด 6 โมง',0,'2026-12-25T03:00:00Z','tester'),
    ('a-pick','cafe','กาแฟเพิ่มเองแนะนำ','19.905000, 99.625000','https://maps.app.goo.gl/def','กาแฟดี',1,'2026-12-25T03:00:00Z','tester'),
    ('a-far','food','ร้านเพิ่มเองไกลมาก','18.700000, 98.900000','https://maps.app.goo.gl/ghi','',0,'2026-12-25T03:00:00Z','tester')`);
  const list = await addedPlaces(db);
  assert.equal(list.length, 3);
  assert.equal(list[0].status, "open");
  assert.deepEqual(list[0].sources, ["https://maps.app.goo.gl/abc"]);
  const pick = list.find((p) => p.id === "a-pick");
  assert.equal(pick.norx, true); assert.equal(pick.norxNote, "กาแฟดี"); assert.equal(pick.note, "");
  const body = await (await req(env, PROD + "/api/events/places")).json();
  assert.equal(body.places.length, PLACES.length + 3);
  assert.ok(body.places.some((p) => p.id === "a-near" && p.added && !p.hidden));
  const html = await (await req(env, PROD + "/events/near-run/")).text();
  assert.match(html, /ร้านเพิ่มเองใกล้/);
  assert.match(html, /เปิด 6 โมง/, "his note shows on the card");
  assert.match(html, /กาแฟเพิ่มเองแนะนำ/);
  assert.doesNotMatch(html, /ร้านเพิ่มเองไกลมาก/, "farther than 15 km stays off");
  s.exec("INSERT INTO place_hidden (place_id, hidden_at, hidden_by) VALUES ('a-near', '2026-12-25T04:00:00Z', 'tester')");
  assert.doesNotMatch(await (await req(env, PROD + "/events/near-run/")).text(), /ร้านเพิ่มเองใกล้/, "the hide switch works on added places too");
  const old = setup({ core: false });
  assert.deepEqual(await addedPlaces(old.db), [], "before migration 0011 there are none");
  assert.deepEqual(await addedPlaces(null), []);
});
