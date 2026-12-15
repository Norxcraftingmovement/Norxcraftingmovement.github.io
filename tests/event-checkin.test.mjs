import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "../src/orders-admin-worker.mjs";
import { assets } from "../src/generated/orders-admin-assets.mjs";
import { setup, call, d1 } from "./helpers/orders-env.mjs";

// SYNTHETIC sign-ups only (made-up names). Same migrations as D1 norx-events.
function eventsDb({ upTo = "9999" } = {}) {
  const sqlite = new DatabaseSync(":memory:"); sqlite.exec("PRAGMA foreign_keys=ON");
  const dir = new URL("../migrations/events/", import.meta.url);
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql") && f.slice(0, 4) <= upTo).sort()) sqlite.exec(readFileSync(new URL(f, dir), "utf8"));
  const add = (ref, created, fullName, nickname) => sqlite.prepare("INSERT INTO move_kids_registrations (request_key,reference,payload,created_at) VALUES (?,?,?,?)")
    .run("k-" + ref, ref, JSON.stringify({ fullName, nickname, age: 9, phone: "0800000000", emergencyName: "ผู้ปกครองสมมติ", emergencyPhone: "0800000001", emergencyRelationship: "แม่", experience: "new", mediaConsent: true }), created);
  add("MK-00000000000B", "2026-12-02 10:00:00", "ทดสอบ คนที่สอง", "บี");
  add("MK-00000000000A", "2026-12-01 09:00:00", "ทดสอบ คนแรก", "เอ");
  add("MK-00000000000C", "2026-12-03 11:00:00", "Test Third", "");
  return sqlite;
}
async function env(opts) {
  const c = await setup(); const sqlite = eventsDb(opts);
  c.env.EVENTS_DB = d1(sqlite); c.events = sqlite; return c;
}
const P = "/api/admin/checkin/move-kids-2026";
const post = (c, path, body) => call(worker, c.env, c.ctx, P + path, { method: "POST", body });
const list = async (c) => (await call(worker, c.env, c.ctx, "/api/admin/checkin/move-kids-2026")).json();

test("list: numbered by sign-up order like the paper sheet; only number, name, nickname and time leave the database", async () => {
  const c = await env();
  const data = await list(c);
  assert.equal(data.connected, true); assert.equal(data.title, "MOVE KIDS 2026");
  assert.equal(data.extras, true); assert.equal(data.gift, "คูปอง");
  assert.deepEqual(data.stats, { registered: 3, arrived: 0, notArrived: 3, walkins: 0, present: 0, gifts: 0, selfCheckins: 0 });
  assert.deepEqual(data.rows.map((r) => [r.no, r.nick]), [[1, "เอ"], [2, "บี"], [3, ""]]);
  for (const r of data.rows) assert.deepEqual(Object.keys(r).sort(), ["at", "gift", "name", "nick", "no", "ref", "self", "walkin"]);
  assert.doesNotMatch(JSON.stringify(data), /0800000000|ผู้ปกครองสมมติ|แม่/);
});

test("tick and untick: same table as the older /admin/events page, retry-safe, first arrival time kept", async () => {
  const c = await env();
  const set = (ref, arrived) => call(worker, c.env, c.ctx, "/api/admin/checkin/move-kids-2026", { method: "POST", body: { ref, arrived } });
  let r = await set("MK-00000000000B", true); assert.equal(r.status, 200);
  const first = (await r.json()).at; assert.match(first, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
  c.events.exec("UPDATE move_kids_checkins SET checked_in_at='2026-12-13 00:05:00'");
  assert.equal((await (await set("MK-00000000000B", true)).json()).at, "2026-12-13 00:05:00", "a retry keeps the first time");
  let data = await list(c); assert.equal(data.stats.arrived, 1); assert.equal(data.rows[1].at, "2026-12-13 00:05:00");
  assert.equal(c.events.prepare("SELECT COUNT(*) n FROM move_kids_roster r JOIN move_kids_checkins k ON k.reference=r.reference WHERE k.checked_in_at IS NOT NULL").get().n, 1);
  assert.equal((await (await set("MK-00000000000B", false)).json()).at, null);
  data = await list(c); assert.equal(data.stats.arrived, 0);
});

test("bad input, unknown people, cross-origin writes and strangers are refused", async () => {
  const c = await env();
  const path = "/api/admin/checkin/move-kids-2026";
  for (const body of [{ ref: "MK-00000000000A" }, { ref: "x", arrived: true }, { ref: "MK-00000000000A", arrived: "yes" }, { ref: "MK-00000000000A", arrived: true, extra: 1 }])
    assert.equal((await call(worker, c.env, c.ctx, path, { method: "POST", body })).status, 400, JSON.stringify(body));
  assert.equal((await call(worker, c.env, c.ctx, path, { method: "POST", body: { ref: "MK-FFFFFFFFFFFF", arrived: true } })).status, 404);
  assert.equal((await call(worker, c.env, c.ctx, path, { method: "POST", body: { ref: "MK-00000000000A", arrived: true }, headers: { Origin: "https://evil.example" } })).status, 403);
  const stranger = { access: { aud: "aud", getIdentity: async () => ({ email: "someone@example.test" }) } };
  for (const p of [path, "/admin/checkin/"]) { const r = await call(worker, c.env, stranger, p); assert.equal(r.status, 403); assert.doesNotMatch(await r.text(), /ทดสอบ/); }
  assert.equal((await call(worker, c.env, c.ctx, "/api/admin/checkin/other-event")).status, 404);
  assert.equal(c.events.prepare("SELECT COUNT(*) n FROM move_kids_checkins").get().n, 0);
});

test("without the events database the page says so instead of failing", async () => {
  const c = await setup();
  const data = await list(c);
  assert.equal(data.connected, false); assert.deepEqual(data.rows, []);
  assert.equal((await call(worker, c.env, c.ctx, "/api/admin/checkin/move-kids-2026", { method: "POST", body: { ref: "MK-00000000000A", arrived: true } })).status, 503);
});

test("page: served from the Orders Admin with its own script and style, no inline script, names never in the HTML", async () => {
  const c = await env();
  const r = await call(worker, c.env, c.ctx, "/admin/checkin/");
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /checkin-app\.mjs/); assert.match(html, /checkin\.css/);
  assert.doesNotMatch(html, /<script>(?!<\/script>)/); assert.doesNotMatch(html, /ทดสอบ/);
  assert.match(r.headers.get("Content-Security-Policy"), /script-src 'self'/);
  assert.ok(assets["checkin-app.mjs"] && assets["checkin.css"]);
  assert.doesNotMatch(assets["checkin-app.mjs"].text, /innerHTML/, "names are set as text, never as HTML");
});

test("give-away tick: separate from arrival; ticking it also marks arrival, un-arriving clears it", async () => {
  const c = await env();
  let r = await post(c, "/gift", { ref: "MK-00000000000A", received: true });
  assert.equal(r.status, 200); let d = await r.json(); assert.ok(d.at && d.gift, "gift implies arrived");
  assert.deepEqual((await list(c)).stats, { registered: 3, arrived: 1, notArrived: 2, walkins: 0, present: 1, gifts: 1, selfCheckins: 0 });
  d = await (await post(c, "/gift", { ref: "MK-00000000000A", received: false })).json();
  assert.ok(d.at); assert.equal(d.gift, null, "taking the gift back keeps arrival");
  await post(c, "/gift", { ref: "MK-00000000000A", received: true });
  d = await (await post(c, "", { ref: "MK-00000000000A", arrived: false })).json();
  assert.equal(d.at, null); assert.equal(d.gift, null, "not arrived means no gift either");
  for (const body of [{ ref: "MK-00000000000A" }, { ref: "MK-00000000000A", received: 1 }, { ref: "MK-00000000000A", received: true, x: 1 }])
    assert.equal((await post(c, "/gift", body)).status, 400);
  assert.equal((await post(c, "/gift", { ref: "MK-FFFFFFFFFFFF", received: true })).status, 404);
});

test("walk-ins: counted apart from online sign-ups, retry-safe, can be taken back; online sign-ups can never be removed", async () => {
  const c = await env();
  const w = { ref: "WK-0000000000A1", name: "  สมมติ   หน้างาน ", nick: "ซี", gift: true };
  let r = await post(c, "/walkin", w); assert.equal(r.status, 200);
  assert.equal((await post(c, "/walkin", w)).status, 200, "a retry is harmless");
  await post(c, "", { ref: "MK-00000000000B", arrived: true });
  let data = await list(c);
  assert.deepEqual(data.stats, { registered: 3, arrived: 1, notArrived: 2, walkins: 1, present: 2, gifts: 1, selfCheckins: 0 });
  const row = data.rows.find((x) => x.walkin);
  assert.deepEqual([row.no, row.name, row.nick, !!row.at, !!row.gift], [1, "สมมติ หน้างาน", "ซี", true, true]);
  assert.equal((await post(c, "", { ref: w.ref, arrived: false })).status, 200);
  assert.equal((await list(c)).stats.walkins, 0);
  for (const body of [{ ...w, name: "" }, { ...w, ref: "MK-0000000000A1" }, { ...w, name: "<b>x</b>" }, { ...w, gift: "yes" }, { ref: w.ref, name: "x", nick: "" }])
    assert.equal((await post(c, "/walkin", body)).status, 400, JSON.stringify(body));
  assert.equal((await post(c, "/walkin-remove", { ref: "MK-00000000000B" })).status, 400);
  assert.equal((await post(c, "/walkin-remove", { ref: w.ref })).status, 200);
  data = await list(c); assert.equal(data.rows.length, 3); assert.equal(data.stats.registered, 3);
  assert.equal(c.events.prepare("SELECT COUNT(*) n FROM move_kids_registrations").get().n, 3, "online sign-ups untouched");
});

test("before migration 0005 is applied: ticking still works, extras stay hidden and are refused politely", async () => {
  const c = await env({ upTo: "0004" });
  const data = await list(c);
  assert.equal(data.extras, false); assert.equal(data.gift, null); assert.equal(data.rows.length, 3);
  assert.equal((await post(c, "", { ref: "MK-00000000000A", arrived: true })).status, 200);
  assert.equal((await list(c)).stats.arrived, 1);
  assert.equal((await post(c, "", { ref: "MK-00000000000A", arrived: false })).status, 200);
  assert.equal((await post(c, "/gift", { ref: "MK-00000000000A", received: true })).status, 503);
  assert.equal((await post(c, "/walkin", { ref: "WK-0000000000A1", name: "x", nick: "", gift: false })).status, 503);
});

test("a self check-in (QR) and the desk share one record: the desk sees it, keeps who made it, counts it", async () => {
  const c = await env();
  c.events.exec("INSERT INTO move_kids_checkins (reference,checked_in_at,checked_in_via,updated_at) VALUES ('MK-00000000000C','2026-12-13 00:10:00','self',CURRENT_TIMESTAMP)");
  let data = await list(c);
  assert.equal(data.stats.selfCheckins, 1); assert.equal(data.rows[2].self, true);
  await post(c, "", { ref: "MK-00000000000C", arrived: true }); // desk taps again: no change of who or when
  assert.deepEqual({ ...c.events.prepare("SELECT checked_in_at a, checked_in_via v FROM move_kids_checkins WHERE reference='MK-00000000000C'").get() }, { a: "2026-12-13 00:10:00", v: "self" });
  await post(c, "", { ref: "MK-00000000000A", arrived: true });
  assert.equal(c.events.prepare("SELECT checked_in_via v FROM move_kids_checkins WHERE reference='MK-00000000000A'").get().v, "desk");
  await post(c, "", { ref: "MK-00000000000C", arrived: false });
  assert.equal(c.events.prepare("SELECT checked_in_via v FROM move_kids_checkins WHERE reference='MK-00000000000C'").get().v, null);
  data = await list(c); assert.equal(data.stats.selfCheckins, 0); assert.equal(data.stats.arrived, 1);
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
  assert.equal((await call(worker, c.env, vol, P)).status, 200);
  assert.equal((await call(worker, c.env, vol, P, { method: "POST", body: { ref: "MK-00000000000A", arrived: true } })).status, 200);
  for (const p of ["/admin/", "/api/admin/dashboard", "/admin/print/", "/admin/stats/", "/admin/events/"]) assert.notEqual((await call(worker, c.env, vol, p)).status, 200, p);
  for (const ctx of [as("volunteer@example.test", "aud"), as("stranger@example.test", DESK), {}]) assert.equal((await call(worker, c.env, ctx, P)).status, 403);
  assert.equal((await call(worker, c.env, as("owner@example.test", DESK), P)).status, 200, "the owner may also come in through the desk app");
  assert.equal((await call(worker, c.env, c.ctx, "/admin/checkin/")).status, 200, "the owner still opens it");
});
