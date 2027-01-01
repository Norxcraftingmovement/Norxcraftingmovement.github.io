import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "../src/orders-admin-worker.mjs";
import { assets } from "../src/generated/orders-admin-assets.mjs";
import { setup, call, d1, markStagingEvents } from "./helpers/orders-env.mjs";

// SYNTHETIC meetups and sign-ups only (made-up names). Same migrations as D1 norx-events.
const content = (o) => JSON.stringify({ title: "นัดซ้อมสมมติ", date: "2026-12-20", type: "practice", ...o });
function eventsDb({ upTo = "9999" } = {}) {
  const sqlite = new DatabaseSync(":memory:"); sqlite.exec("PRAGMA foreign_keys=ON");
  const dir = new URL("../migrations/events/", import.meta.url);
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql") && f !== "0007_copy_move_kids.sql" && f.slice(0, 4) <= upTo).sort()) sqlite.exec(readFileSync(new URL(f, dir), "utf8"));
  const ev = (id, slug, status, starts, c) => sqlite.prepare("INSERT INTO events (id,slug,status,registration_open,starts_at,content,created_at,updated_at) VALUES (?,?,?,1,?,?,?,?)")
    .run(id, slug, status, starts, c, "2026-12-01T00:00:00Z", "2026-12-01T00:00:00Z");
  ev(1, "practice-run", "published", "2026-12-20T06:30:00+07:00", content({}));
  ev(2, "sample-event", "published", "2027-02-07T06:30:00+07:00", content({ title: "งานสมมติ", type: "event", date: "2027-02-07", gift: "คูปอง" }));
  ev(3, "draft-run", "draft", "2026-12-27T06:30:00+07:00", content({ title: "ร่างสมมติ" }));
  const add = (event, ref, created, fullName, nickname) => sqlite.prepare("INSERT INTO event_registrations (request_key,event_id,reference,payload,created_at) VALUES (?,?,?,?,?)")
    .run("k-" + ref, event, ref, JSON.stringify({ fullName, nickname, phone: "0800000000", emergencyName: "ผู้ติดต่อสมมติ", emergencyPhone: "0800000001", emergencyRelationship: "พี่" }), created);
  add(1, "NX-BBBBBB", "2026-12-02 10:00:00", "ทดสอบ คนที่สอง", "บี");
  add(1, "NX-AAAAAA", "2026-12-01 09:00:00", "ทดสอบ คนแรก", "เอ");
  add(1, "NX-CCCCCC", "2026-12-03 11:00:00", "Test Third", "");
  add(2, "NX-DDDDDD", "2026-12-04 11:00:00", "ทดสอบ งานอื่น", "ดี");
  markStagingEvents(sqlite); return sqlite;
}
async function env(opts) {
  const c = await setup(); const sqlite = eventsDb(opts);
  c.env.EVENTS_DB = d1(sqlite); c.events = sqlite; return c;
}
const P = "/api/admin/checkin/e/practice-run", G = "/api/admin/checkin/e/sample-event";
const post = (c, path, body, base = P) => call(worker, c.env, c.ctx, base + path, { method: "POST", body });
const list = async (c, base = P) => (await call(worker, c.env, c.ctx, base)).json();

test("meetup picker: published and past meetups with counts; drafts and other people's details stay out", async () => {
  const c = await env();
  await post(c, "", { ref: "NX-AAAAAA", arrived: true });
  const data = await (await call(worker, c.env, c.ctx, "/api/admin/checkin")).json();
  assert.equal(data.extras, true);
  assert.deepEqual(data.events.map((e) => [e.slug, e.type, e.registered, e.arrived]), [["sample-event", "event", 1, 0], ["practice-run", "practice", 3, 1]]);
  assert.doesNotMatch(JSON.stringify(data), /ทดสอบ|0800000000|draft-run/);
});

test("list: numbered by sign-up order like the paper sheet; only number, name, nickname and time leave the database", async () => {
  const c = await env();
  const data = await list(c);
  assert.equal(data.connected, true); assert.equal(data.title, "นัดซ้อมสมมติ"); assert.equal(data.type, "practice");
  assert.equal(data.extras, true); assert.equal(data.gift, null, "no give-away named for this run");
  assert.deepEqual(data.stats, { registered: 3, arrived: 0, notArrived: 3, walkins: 0, present: 0, gifts: 0, selfCheckins: 0 });
  assert.deepEqual(data.rows.map((r) => [r.no, r.nick]), [[1, "เอ"], [2, "บี"], [3, ""]]);
  for (const r of data.rows) assert.deepEqual(Object.keys(r).sort(), ["at", "gift", "name", "nick", "no", "ref", "self", "walkin"]);
  assert.doesNotMatch(JSON.stringify(data), /0800000000|ผู้ติดต่อสมมติ|พี่/);
  assert.doesNotMatch(JSON.stringify(data), /NX-DDDDDD/, "another meetup's sign-ups stay out");
});

test("tick and untick: retry-safe, first arrival time kept", async () => {
  const c = await env();
  const set = (ref, arrived) => post(c, "", { ref, arrived });
  let r = await set("NX-BBBBBB", true); assert.equal(r.status, 200);
  const first = (await r.json()).at; assert.match(first, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
  c.events.exec("UPDATE event_checkins SET checked_in_at='2026-12-20 00:05:00'");
  assert.equal((await (await set("NX-BBBBBB", true)).json()).at, "2026-12-20 00:05:00", "a retry keeps the first time");
  let data = await list(c); assert.equal(data.stats.arrived, 1); assert.equal(data.rows[1].at, "2026-12-20 00:05:00");
  assert.equal(c.events.prepare("SELECT event_id e FROM event_checkins").get().e, 1);
  assert.equal((await (await set("NX-BBBBBB", false)).json()).at, null);
  data = await list(c); assert.equal(data.stats.arrived, 0);
});

test("bad input, unknown people, other meetups, drafts, cross-origin writes and strangers are refused", async () => {
  const c = await env();
  for (const body of [{ ref: "NX-AAAAAA" }, { ref: "x", arrived: true }, { ref: "NX-AAAAAA", arrived: "yes" }, { ref: "NX-AAAAAA", arrived: true, extra: 1 }])
    assert.equal((await post(c, "", body)).status, 400, JSON.stringify(body));
  assert.equal((await post(c, "", { ref: "NX-ZZZZZZ", arrived: true })).status, 404);
  assert.equal((await post(c, "", { ref: "NX-DDDDDD", arrived: true })).status, 404, "a sign-up of another meetup cannot be ticked here");
  assert.equal((await call(worker, c.env, c.ctx, P, { method: "POST", body: { ref: "NX-AAAAAA", arrived: true }, headers: { Origin: "https://evil.example" } })).status, 403);
  const stranger = { access: { aud: "aud", getIdentity: async () => ({ email: "someone@example.test" }) } };
  for (const p of [P, "/admin/checkin/", "/api/admin/checkin"]) { const r = await call(worker, c.env, stranger, p); assert.equal(r.status, 403); assert.doesNotMatch(await r.text(), /ทดสอบ/); }
  assert.equal((await call(worker, c.env, c.ctx, "/api/admin/checkin/e/other-event")).status, 400);
  assert.equal((await call(worker, c.env, c.ctx, "/api/admin/checkin/e/draft-run")).status, 400, "a draft is not open for check-in");
  assert.equal(c.events.prepare("SELECT COUNT(*) n FROM event_checkins").get().n, 0);
});

test("without the events database the page says so instead of failing", async () => {
  const c = await setup();
  const data = await list(c);
  assert.equal(data.connected, false); assert.deepEqual(data.rows, []);
  assert.equal((await (await call(worker, c.env, c.ctx, "/api/admin/checkin")).json()).connected, false);
  assert.equal((await post(c, "", { ref: "NX-AAAAAA", arrived: true })).status, 503);
});

test("page: served from the Orders Admin with its own script and style, no inline script, names never in the HTML, no arrow icons", async () => {
  const c = await env();
  const r = await call(worker, c.env, c.ctx, "/admin/checkin/");
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /checkin-app\.mjs/); assert.match(html, /checkin\.css/);
  assert.doesNotMatch(html, /<script>(?!<\/script>)/); assert.doesNotMatch(html, /ทดสอบ/);
  assert.match(r.headers.get("Content-Security-Policy"), /script-src 'self'/);
  assert.ok(assets["checkin-app.mjs"] && assets["checkin.css"]);
  assert.doesNotMatch(assets["checkin-app.mjs"].text, /innerHTML/, "names are set as text, never as HTML");
  assert.doesNotMatch(html + assets["checkin-app.mjs"].text, /[‹›←→↗↓]/, "no arrow icons in NORX admin UI");
});

test("give-away tick: only for a meetup that names one; ticking it also marks arrival, un-arriving clears it", async () => {
  const c = await env();
  assert.equal((await post(c, "/gift", { ref: "NX-AAAAAA", received: true })).status, 400, "this run hands out nothing");
  assert.equal((await list(c, G)).gift, "คูปอง");
  let r = await post(c, "/gift", { ref: "NX-DDDDDD", received: true }, G);
  assert.equal(r.status, 200); let d = await r.json(); assert.ok(d.at && d.gift, "gift implies arrived");
  assert.deepEqual((await list(c, G)).stats, { registered: 1, arrived: 1, notArrived: 0, walkins: 0, present: 1, gifts: 1, selfCheckins: 0 });
  d = await (await post(c, "/gift", { ref: "NX-DDDDDD", received: false }, G)).json();
  assert.ok(d.at); assert.equal(d.gift, null, "taking the gift back keeps arrival");
  await post(c, "/gift", { ref: "NX-DDDDDD", received: true }, G);
  d = await (await post(c, "", { ref: "NX-DDDDDD", arrived: false }, G)).json();
  assert.equal(d.at, null); assert.equal(d.gift, null, "not arrived means no gift either");
  for (const body of [{ ref: "NX-DDDDDD" }, { ref: "NX-DDDDDD", received: 1 }, { ref: "NX-DDDDDD", received: true, x: 1 }])
    assert.equal((await post(c, "/gift", body, G)).status, 400);
  assert.equal((await post(c, "/gift", { ref: "NX-AAAAAA", received: true }, G)).status, 404, "a sign-up of another meetup");
});

test("walk-ins: counted apart from online sign-ups, retry-safe, kept to their meetup, can be taken back; online sign-ups never removed", async () => {
  const c = await env();
  const w = { ref: "WK-0000000000A1", name: "  สมมติ   หน้างาน ", nick: "ซี", gift: false };
  let r = await post(c, "/walkin", w); assert.equal(r.status, 200);
  assert.equal((await post(c, "/walkin", w)).status, 200, "a retry is harmless");
  assert.equal((await post(c, "/walkin", w, G)).status, 400, "the same walk-in number cannot move to another meetup");
  await post(c, "", { ref: "NX-BBBBBB", arrived: true });
  let data = await list(c);
  assert.deepEqual(data.stats, { registered: 3, arrived: 1, notArrived: 2, walkins: 1, present: 2, gifts: 0, selfCheckins: 0 });
  const row = data.rows.find((x) => x.walkin);
  assert.deepEqual([row.no, row.name, row.nick, !!row.at, !!row.gift], [1, "สมมติ หน้างาน", "ซี", true, false]);
  assert.equal((await list(c, G)).stats.walkins, 0, "the other meetup does not see it");
  assert.equal((await post(c, "", { ref: w.ref, arrived: false })).status, 200);
  assert.equal((await list(c)).stats.walkins, 0);
  for (const body of [{ ...w, name: "" }, { ...w, ref: "NX-0000A1" }, { ...w, name: "<b>x</b>" }, { ...w, gift: "yes" }, { ref: w.ref, name: "x", nick: "" }])
    assert.equal((await post(c, "/walkin", body)).status, 400, JSON.stringify(body));
  assert.equal((await post(c, "/walkin-remove", { ref: "NX-BBBBBB" })).status, 400);
  assert.equal((await post(c, "/walkin-remove", { ref: w.ref }, G)).status, 200);
  assert.equal((await list(c)).rows.filter((x) => x.walkin).length, 1, "removing through another meetup does nothing");
  assert.equal((await post(c, "/walkin-remove", { ref: w.ref })).status, 200);
  data = await list(c); assert.equal(data.rows.length, 3); assert.equal(data.stats.registered, 3);
  assert.equal(c.events.prepare("SELECT COUNT(*) n FROM event_registrations").get().n, 4, "online sign-ups untouched");
});

test("before migration 0009 is applied: the list opens read-only and every write is refused politely", async () => {
  const c = await env({ upTo: "0008" });
  const data = await list(c);
  assert.equal(data.extras, false); assert.equal(data.gift, null); assert.equal(data.rows.length, 3);
  assert.equal((await (await call(worker, c.env, c.ctx, "/api/admin/checkin")).json()).events.length, 2);
  for (const [path, body] of [["", { ref: "NX-AAAAAA", arrived: true }], ["/walkin", { ref: "WK-0000000000A1", name: "x", nick: "", gift: false }]])
    assert.equal((await post(c, path, body)).status, 503);
});

test("a self check-in and the desk share one record: the desk sees it, keeps who made it, counts it", async () => {
  const c = await env();
  c.events.exec("INSERT INTO event_checkins (reference,event_id,checked_in_at,checked_in_via,updated_at) VALUES ('NX-CCCCCC',1,'2026-12-20 00:10:00','self',CURRENT_TIMESTAMP)");
  let data = await list(c);
  assert.equal(data.stats.selfCheckins, 1); assert.equal(data.rows[2].self, true);
  await post(c, "", { ref: "NX-CCCCCC", arrived: true }); // desk taps again: no change of who or when
  assert.deepEqual({ ...c.events.prepare("SELECT checked_in_at a, checked_in_via v FROM event_checkins WHERE reference='NX-CCCCCC'").get() }, { a: "2026-12-20 00:10:00", v: "self" });
  await post(c, "", { ref: "NX-AAAAAA", arrived: true });
  assert.equal(c.events.prepare("SELECT checked_in_via v FROM event_checkins WHERE reference='NX-AAAAAA'").get().v, "desk");
  await post(c, "", { ref: "NX-CCCCCC", arrived: false });
  assert.equal(c.events.prepare("SELECT checked_in_via v FROM event_checkins WHERE reference='NX-CCCCCC'").get().v, null);
  await post(c, "", { ref: "NX-CCCCCC", arrived: true });
  assert.equal(c.events.prepare("SELECT checked_in_via v FROM event_checkins WHERE reference='NX-CCCCCC'").get().v, "desk", "a new arrival after un-ticking is the desk's");
  data = await list(c); assert.equal(data.stats.selfCheckins, 0); assert.equal(data.stats.arrived, 2);
});

test("check-in helper: on their own phone they reach only the check-in desk; refused on owner and print pages", async () => {
  const hash = async (e) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(e))), (b) => b.toString(16).padStart(2, "0")).join("");
  const DESK = "d".repeat(64);
  const c = await env();
  Object.assign(c.env, { ORDERS_CHECKIN_ACCESS_AUD: DESK, ORDERS_CHECKIN_EMAIL_HASHES: await hash("volunteer@example.test") });
  const as = (email, aud) => ({ access: { aud, getIdentity: async () => ({ email }) } });
  const vol = as("volunteer@example.test", DESK);
  assert.equal((await call(worker, c.env, vol, "/admin/checkin/")).status, 200);
  const html = await (await call(worker, c.env, vol, "/admin/checkin/")).text();
  assert.ok(html.includes("/admin/checkin/assets/checkin-app.mjs") && !html.includes('"/admin/assets/'));
  assert.equal((await call(worker, c.env, vol, "/admin/checkin/assets/checkin-app.mjs")).status, 200);
  assert.equal((await call(worker, c.env, vol, "/admin/checkin/assets/orders.html")).status, 404);
  assert.equal((await call(worker, c.env, vol, "/api/admin/checkin")).status, 200);
  assert.equal((await call(worker, c.env, vol, P)).status, 200);
  assert.equal((await call(worker, c.env, vol, P, { method: "POST", body: { ref: "NX-AAAAAA", arrived: true } })).status, 200);
  for (const p of ["/admin/", "/api/admin/dashboard", "/admin/print/", "/admin/stats/", "/admin/events/", "/admin/event-manager/", "/api/admin/event-manager"]) assert.notEqual((await call(worker, c.env, vol, p)).status, 200, p);
  for (const ctx of [as("volunteer@example.test", "aud"), as("stranger@example.test", DESK), {}]) assert.equal((await call(worker, c.env, ctx, P)).status, 403);
  assert.equal((await call(worker, c.env, as("owner@example.test", DESK), P)).status, 200, "the owner may also come in through the desk app");
  assert.equal((await call(worker, c.env, c.ctx, "/admin/checkin/")).status, 200, "the owner still opens it");
});

test("check-in links: picker hides its parts for real; events page and overview link to one meetup's desk", () => {
  assert.match(assets["checkin.css"].text, /\.ci-page \[hidden\]\{display:none!important\}/);
  assert.match(assets["event-manager.html"].text, /<a id="checkin"[^>]*hidden>เปิดหน้าเช็กอิน<\/a>/);
  assert.match(assets["event-manager-app.mjs"].text, /"\/admin\/checkin\/\?e=" \+ encodeURIComponent\(ev\.slug\)/);
  assert.match(assets["overview-extra.mjs"].text, /"\/admin\/checkin\/\?e=" \+ encodeURIComponent\(e\.slug\)/);
});

test("check-in desk: a club's Community Run is never listed and cannot be opened (Brand Voice V1.0)", async () => {
  const c = await env();
  c.events.prepare("INSERT INTO events (id,slug,status,registration_open,starts_at,content,created_at,updated_at) VALUES (?,?,?,0,?,?,?,?)")
    .run(9, "club-run", "published", "2027-01-10T06:30:00+07:00", content({ title: "นัดคลับสมมติ", type: "other", organizer: "คลับสมมติ", date: "2027-01-10" }), "2026-12-01T00:00:00Z", "2026-12-01T00:00:00Z");
  const data = await (await call(worker, c.env, c.ctx, "/api/admin/checkin")).json();
  assert.ok(!data.events.some((e) => e.slug === "club-run"));
  const r = await call(worker, c.env, c.ctx, "/api/admin/checkin/e/club-run");
  assert.notEqual(r.status, 200);
});

test("check-in desk: a race from the Race Calendar is never listed and cannot be opened (แมน, 1 Jan 2027)", async () => {
  const c = await env();
  c.events.prepare("INSERT INTO events (id,slug,status,registration_open,starts_at,content,created_at,updated_at) VALUES (?,?,?,0,?,?,?,?)")
    .run(10, "race-x", "published", "2027-01-17T05:00:00+07:00", content({ title: "งานแข่งสมมติ", type: "race", organizer: "ผู้ดูแลงานสมมติ", date: "2027-01-17" }), "2026-12-01T00:00:00Z", "2026-12-01T00:00:00Z");
  const data = await (await call(worker, c.env, c.ctx, "/api/admin/checkin")).json();
  assert.ok(!data.events.some((e) => e.slug === "race-x"));
  assert.ok(data.events.length > 0, "NORX runs are still listed");
  const r = await call(worker, c.env, c.ctx, "/api/admin/checkin/e/race-x");
  assert.notEqual(r.status, 200);
});
