// QR self check-in (made-up sign-ups only).
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "../src/events-worker.mjs";
import { phoneKey, bangkokDate, selfCheckinFetch } from "../src/event-self-checkin.mjs";

const route = "/api/events/move-kids-2026/self-checkin";
const site = "https://norxcraftingmovement.com";
function setup({ upTo = "9999", date } = {}) {
  const sqlite = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/events/", import.meta.url);
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql") && f.slice(0, 4) <= upTo).sort()) sqlite.exec(readFileSync(new URL(f, dir), "utf8"));
  const add = (ref, phone, fullName, nickname, created) => sqlite.prepare("INSERT INTO move_kids_registrations (request_key,reference,payload,created_at) VALUES (?,?,?,?)")
    .run("k-" + ref, ref, JSON.stringify({ fullName, nickname, age: 8, phone, emergencyName: "ผู้ปกครองสมมติ", emergencyPhone: "0800000009", emergencyRelationship: "แม่", experience: "new", mediaConsent: true }), created);
  add("MK-00000000000A", "0811111111", "ทดสอบ พี่", "พี่ทดสอบ", "2026-12-01 01:00:00");
  add("MK-00000000000B", "+66811111111", "ทดสอบ น้อง", "น้องทดสอบ", "2026-12-01 01:01:00");
  add("MK-00000000000C", "0822222222", "Other Person", "", "2026-12-02 01:00:00");
  const wrap = (q, v) => { const s = sqlite.prepare(q.replace(/\?\d+/g, "?")); return { run: async () => s.run(...v), first: async () => s.get(...v) ?? null, all: async () => ({ results: s.all(...v) }) }; };
  const db = { prepare: (q) => ({ ...wrap(q, []), bind: (...v) => wrap(q, v) }) };
  let limited = false;
  const env = { EVENTS_DB: db, EVENTS_SELF_CHECKIN_DATE: date ?? bangkokDate(), REGISTRATION_LIMITER: { limit: async () => ({ success: !limited }) }, ASSETS: { fetch: async () => new Response("static") } };
  return { sqlite, env, limit: () => { limited = true; } };
}
const post = (env, body, { host = site, ip = "192.0.2.7", origin } = {}) => worker.fetch(new Request(host + route, { method: "POST", headers: { Origin: origin ?? host, "Content-Type": "application/json", ...(ip ? { "CF-Connecting-IP": ip } : {}) }, body: JSON.stringify(body) }), env);

test("phone numbers match however they were typed", () => {
  assert.equal(phoneKey("+66 81-111-1111"), "0811111111");
  assert.equal(phoneKey("081 111 1111"), "0811111111");
  assert.equal(phoneKey("12345"), "");
});

test("a phone number finds only its own sign-ups, as nickname and first letter; never the full list or other details", async () => {
  const { env } = setup();
  const d = await (await post(env, { phone: "081-111-1111" })).json();
  assert.deepEqual(d.people.map((p) => [p.ref, p.nick, p.initial, p.at]), [["MK-00000000000A", "พี่ทดสอบ", "ท", null], ["MK-00000000000B", "น้องทดสอบ", "ท", null]]);
  const text = JSON.stringify(d);
  assert.doesNotMatch(text, /ทดสอบ พี่|ทดสอบ น้อง|Other|0811111111|0822222222|ผู้ปกครอง|แม่|"age"/);
  assert.deepEqual((await (await post(env, { phone: "0899999999" })).json()).people, []);
});

test("checking in: only people on that phone, saved in the desk's record as a self check-in, first time kept", async () => {
  const { env, sqlite } = setup();
  assert.equal((await post(env, { phone: "0811111111", refs: ["MK-00000000000C"] })).status, 404, "someone else's reference is refused");
  assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM move_kids_checkins").get().n, 0);
  const d = await (await post(env, { phone: "0811111111", refs: ["MK-00000000000B"] })).json();
  assert.ok(d.people.find((p) => p.ref === "MK-00000000000B").at);
  assert.equal(sqlite.prepare("SELECT checked_in_via v FROM move_kids_checkins WHERE reference='MK-00000000000B'").get().v, "self");
  // a desk tick made earlier keeps its time and who made it
  sqlite.exec("INSERT INTO move_kids_checkins (reference,checked_in_at,checked_in_via,updated_at) VALUES ('MK-00000000000A','2026-12-13 00:01:00','desk',CURRENT_TIMESTAMP)");
  await post(env, { phone: "0811111111", refs: ["MK-00000000000A", "MK-00000000000B"] });
  assert.deepEqual({ ...sqlite.prepare("SELECT checked_in_at a, checked_in_via v FROM move_kids_checkins WHERE reference='MK-00000000000A'").get() }, { a: "2026-12-13 00:01:00", v: "desk" });
});

test("closed unless it is the event day on the real site; bad input, other origins and too many tries are refused", async () => {
  const closed = setup({ date: "2020-01-01" });
  assert.equal((await (await worker.fetch(new Request(site + route), closed.env)).json()).open, false);
  assert.equal((await post(closed.env, { phone: "0811111111" })).status, 403);
  const preview = setup();
  assert.equal((await post(preview.env, { phone: "0811111111" }, { host: "https://x.norx-craftingmovement.workers.dev" })).status, 403, "previews never open");
  const { env, limit, sqlite } = setup();
  assert.equal((await (await worker.fetch(new Request(site + route), env)).json()).open, true);
  for (const body of [{}, { phone: "12" }, { phone: "0811111111", x: 1 }, { phone: "0811111111", refs: [] }, { phone: "0811111111", refs: ["nope"] }, { phone: 811111111 }])
    assert.equal((await post(env, body)).status, 400, JSON.stringify(body));
  assert.equal((await post(env, { phone: "0811111111" }, { origin: "https://evil.example" })).status, 403);
  assert.equal((await post(env, { phone: "0811111111" }, { ip: null })).status, 503);
  limit(); assert.equal((await post(env, { phone: "0811111111" })).status, 429);
  assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM move_kids_checkins").get().n, 0);
  assert.equal(await selfCheckinFetch(new Request(site + "/api/events/move-kids-2026/other"), env), null);
});

test("before migration 0005 the arrival is still saved", async () => {
  const { env, sqlite } = setup({ upTo: "0004" });
  assert.equal((await post(env, { phone: "0811111111", refs: ["MK-00000000000A"] })).status, 200);
  assert.ok(sqlite.prepare("SELECT checked_in_at a FROM move_kids_checkins WHERE reference='MK-00000000000A'").get().a);
});

test("page: no list of names in it, only the phone box", () => {
  const html = readFileSync(new URL("../events/move-kids-2026/checkin/index.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../events/move-kids-2026/checkin/checkin.mjs", import.meta.url), "utf8");
  assert.match(html, /type="tel"/); assert.doesNotMatch(js, /innerHTML/); assert.doesNotMatch(html, /noindex/);
});
