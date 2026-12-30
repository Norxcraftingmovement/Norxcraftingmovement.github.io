// [Claude] Scout / Steward candidates into the Event Manager queue (28 Dec 2026). Every club, link and run here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "../src/orders-admin-worker.mjs";
import { setup, d1, call, origin, markStagingEvents } from "./helpers/orders-env.mjs";
import * as cat from "../src/event-catalog.mjs";
import { judge, plan, commit, slugFor, PENDING_SCOUT_MAX } from "../src/event-scout-intake.mjs";

const eventsDb = () => {
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) {
    if (f.startsWith("0007")) continue;
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  }
  markStagingEvents(s);
  return s;
};
async function env() { const e = await setup(); const s = eventsDb(); e.env.EVENTS_DB = d1(s); return { ...e, events: s }; }

const NOW = Date.parse("2027-03-01T08:00:00+07:00");
const ev = (o = {}) => ({ id: "cr-club-a-20270307", title: "วิ่งเช้าวันอาทิตย์ (สมมติ)", type: "social_run", date: "2027-03-07", status: "SUPPORTED",
  group: "คลับสมมติ A", venue: "สวนสมมติ", district: "เมืองเชียงราย", meetTime: "05:30", startTime: null, distances: [5, 10], price: "ฟรี",
  eventStatus: "scheduled", evidence: [{ url: "https://www.instagram.com/p/EXAMPLE1/", sourceType: "primary", checkedAt: "2027-03-01T00:00:00Z", note: "โพสต์สมมติ" }], ...o });
const staging = (events, past = []) => JSON.stringify({ mode: "staging-only", publishable: false, events, past, coverage: [], lastReceipt: { batchId: "scout-test-receipt-1" } });
// Each row of the mixed paste has its own post link and name, so no two rows look like the same run on the same day.
const own = (o) => ev({ title: "นัดสมมติ " + o.id, evidence: [{ url: "https://www.instagram.com/p/" + o.id + "/", sourceType: "primary", checkedAt: "2027-03-01T00:00:00Z", note: "n" }], ...o });
const mixed = () => staging([
  ev(),
  own({ id: "race-1", type: "trail_race", title: "เทรลสมมติ 30K" }),
  own({ id: "nodate-1", date: null, status: "PARTIAL" }),
  own({ id: "conflict-1", status: "CONFLICT" }),
  own({ id: "cancel-1", eventStatus: "cancelled" }),
  own({ id: "secondary-1", evidence: [{ url: "https://news.example/a", sourceType: "secondary", checkedAt: "2027-03-01T00:00:00Z", note: "ข่าว" }] }),
  own({ id: "nogroup-1", group: null }),
  own({ id: "gear-1", type: "gear_event" }),
], [ev({ id: "past-1", date: "2027-02-01" })]);

test("judge: only run-club candidates with a date, a club and a post of their own become ready; nothing is guessed", () => {
  const j = judge(ev(), NOW);
  assert.equal(j.decision, "READY");
  assert.equal(j.content.type, "other"); assert.equal(j.content.startTime, "", "a meet time is not a start time");
  assert.equal(j.content.distanceKm, null); assert.match(j.content.note, /เวลานัดพบ 05:30/); assert.match(j.content.note, /5 \/ 10 กม\./);
  assert.equal(j.content.fee, null, "a price in words is not turned into a number");
  assert.equal(j.content.sourceUrl, "https://www.instagram.com/p/EXAMPLE1/");
  assert.equal(j.content.scout.candidateId, "cr-club-a-20270307");
  assert.equal(judge(ev({ distances: [10], startTime: "06:00" }), NOW).content.distanceKm, 10);
  const d = Object.fromEntries(JSON.parse(mixed()).events.concat(JSON.parse(mixed()).past).map((e) => [e.id, judge(e, NOW).decision]));
  assert.deepEqual(d, { "cr-club-a-20270307": "READY", "race-1": "RACE", "nodate-1": "NO_DATE", "conflict-1": "CONFLICT", "cancel-1": "CANCELLED",
    "secondary-1": "NO_PRIMARY", "nogroup-1": "NO_GROUP", "gear-1": "NOT_RUN", "past-1": "PAST" });
});

test("preview writes nothing; commit makes one draft; a second press adds nothing; the owner's edit keeps the source", async () => {
  const s = eventsDb(), db = d1(s);
  const p = await plan(db, mixed(), NOW);
  assert.equal(p.summary.total, 9); assert.equal(p.summary.ready, 1); assert.equal(p.summary.races, 1);
  assert.equal(p.receipt, "scout-test-receipt-1");
  assert.equal(s.prepare("SELECT COUNT(*) n FROM events").get().n, 0);
  for (const i of p.items) assert.ok(i.reason && !/[→←↗↓]|จัด/.test(i.reason), i.decision);
  // Ticking a race and an unknown ID does nothing for them.
  let c = await commit(db, "owner", { text: mixed(), ids: ["cr-club-a-20270307", "race-1", "zzz"] }, NOW);
  assert.equal(c.made.length, 1); assert.equal(c.skipped.length, 2);
  const row = s.prepare("SELECT * FROM events").get(), content = JSON.parse(row.content);
  assert.equal(row.status, "draft"); assert.equal(row.registration_open, 0); assert.equal(row.capacity, null);
  assert.equal(row.slug, slugFor({ id: "cr-club-a-20270307", date: "2027-03-07" }));
  assert.equal(content.scout.receipt, "scout-test-receipt-1"); assert.equal(content.scout.evidence.length, 1);
  c = await commit(db, "owner", { text: mixed(), ids: ["cr-club-a-20270307"] }, NOW);
  assert.equal(c.made.length, 0); assert.equal(s.prepare("SELECT COUNT(*) n FROM events").get().n, 1, "retry adds nothing");
  assert.equal((await plan(db, mixed(), NOW)).items[0].decision, "ALREADY");
  // The owner edits the draft in the normal form: the candidate ID and evidence stay, so a later paste still matches.
  const ed = await cat.adminUpdate(db, "owner", row.id, { content: { ...content, scout: undefined, title: "แก้ชื่อเอง" } }, NOW);
  assert.equal(ed.content.scout.candidateId, "cr-club-a-20270307"); assert.equal(ed.content.title, "แก้ชื่อเอง");
  assert.equal((await plan(db, mixed(), NOW)).items[0].decision, "ALREADY", "renamed draft still matches its candidate");
});

test("a run already in the queue (same day and same post, or same name) waits for the owner instead of a second draft", async () => {
  const s = eventsDb(), db = d1(s);
  await cat.adminCreate(db, "owner", { slug: "club-a-mar", content: { type: "other", title: "นัดที่ใส่เอง", organizer: "คลับสมมติ A",
    sourceUrl: "https://www.instagram.com/p/EXAMPLE1/", date: "2027-03-07" } }, NOW);
  const p = await plan(db, staging([ev()]), NOW);
  assert.equal(p.items[0].decision, "POSSIBLE_DUPLICATE"); assert.equal(p.items[0].match.slug, "club-a-mar");
  const c = await commit(db, "owner", { text: staging([ev()]), ids: [ev().id] }, NOW);
  assert.equal(c.made.length, 0); assert.equal(s.prepare("SELECT COUNT(*) n FROM events").get().n, 1);
  const p2 = await plan(db, staging([ev({ evidence: [{ url: "https://www.facebook.com/x/posts/2", sourceType: "owner", checkedAt: "2027-03-01T00:00:00Z", note: "n" }], title: "นัดที่ใส่เอง" })]), NOW);
  assert.equal(p2.items[0].decision, "POSSIBLE_DUPLICATE", "same day + same name");
});

test("the Scout queue has its own cap and never takes the public form's places", async () => {
  const s = eventsDb(), db = d1(s);
  const ins = s.prepare("INSERT INTO events(slug,status,registration_open,starts_at,content,created_at,updated_at) VALUES (?,'draft',0,'2027-03-07T06:00:00+07:00',?,'t','t')");
  for (let i = 0; i < PENDING_SCOUT_MAX; i++) ins.run("scout-fill-" + i, JSON.stringify({ type: "other", date: "2027-03-07", title: "x" + i, scout: { candidateId: "fill-" + i } }));
  const c = await commit(db, "owner", { text: staging([ev()]), ids: [ev().id] }, NOW);
  assert.equal(c.made.length, 0); assert.match(c.skipped[0].reason, /คิวจาก Scout เต็ม/);
  assert.equal(s.prepare("SELECT COUNT(*) n FROM events WHERE json_extract(content,'$.submission') IS NOT NULL").get().n, 0);
});

test("API: owner only, same origin only, bad paste gets a Thai message; tool wrapper is accepted; drafts stay off the public list", async () => {
  const { env: E, ctx, events } = await env();
  // Real clock in the route, so use a date well ahead.
  const far = (o) => ev({ id: "api-club-1", date: "2031-06-01", evidence: [{ url: "https://www.instagram.com/p/EXAMPLE9/", sourceType: "primary", checkedAt: "2031-01-01T00:00:00Z", note: "n" }], ...o });
  const text = JSON.stringify({ structuredContent: { events: [far()], past: [], coverage: [] } });
  let r = await call(worker, E, ctx, "/api/admin/event-manager/scout/preview", { method: "POST", body: { text } });
  let d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d)); assert.equal(d.items[0].decision, "READY"); assert.equal(d._ready, undefined);
  r = await call(worker, E, ctx, "/api/admin/event-manager/scout/preview", { method: "POST", body: { text: "not json" } });
  d = await r.json(); assert.equal(r.status, 400); assert.match(d.message, /อ่านข้อมูลไม่ได้/);
  r = await call(worker, E, { access: { aud: "aud", getIdentity: async () => ({ email: "someone@example.test" }) } }, "/api/admin/event-manager/scout/commit", { method: "POST", body: { text, ids: ["api-club-1"] } });
  assert.equal(r.status, 403);
  r = await call(worker, E, ctx, "/api/admin/event-manager/scout/commit", { method: "POST", body: { text, ids: ["api-club-1"] }, headers: { Origin: "https://evil.example" } });
  assert.equal(r.status, 403);
  assert.equal(events.prepare("SELECT COUNT(*) n FROM events").get().n, 0);
  r = await call(worker, E, ctx, "/api/admin/event-manager/scout/commit", { method: "POST", body: { text, ids: ["api-club-1"] } });
  d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d)); assert.equal(d.made.length, 1);
  r = await call(worker, E, ctx, "/api/admin/event-manager/scout/commit", { method: "POST", body: { text, ids: ["api-club-1"] } });
  d = await r.json(); assert.equal(d.made.length, 0, "pressing twice adds nothing");
  assert.equal((await cat.publicList(E.EVENTS_DB)).length, 0, "a draft is not on the website");
  // Once published, the public copy of the content carries no Scout candidate or evidence block.
  const id = events.prepare("SELECT id FROM events").get().id;
  await cat.adminSetStatus(E.EVENTS_DB, "owner", id, { status: "published" });
  const pub = (await cat.publicList(E.EVENTS_DB))[0];
  assert.equal(pub.content.scout, undefined); assert.equal(pub.registration.open, false);
});

// ---- Codex QA round 1 (28 Dec 2026) ----
test("QA P1-01: two IDs in one paste for the same day and the same post or name both wait; nothing is made", async () => {
  const s = eventsDb(), db = d1(s);
  const sameLink = staging([ev({ id: "x1", title: "ชื่อแรก" }), ev({ id: "x2", title: "ชื่อที่สอง" })]);
  const sameName = staging([ev({ id: "y1" }), ev({ id: "y2", evidence: [{ url: "https://www.facebook.com/x/posts/9", sourceType: "owner", checkedAt: "2027-03-01T00:00:00Z", note: "n" }] })]);
  for (const text of [sameLink, sameName]) {
    const p = await plan(db, text, NOW);
    assert.deepEqual(p.items.map((i) => i.decision), ["BATCH_TWIN", "BATCH_TWIN"]);
    const c = await commit(db, "owner", { text, ids: p.items.map((i) => i.id) }, NOW);
    assert.equal(c.made.length, 0);
  }
  assert.equal(s.prepare("SELECT COUNT(*) n FROM events").get().n, 0);
  // a different day is not a twin
  assert.deepEqual((await plan(db, staging([ev({ id: "z1" }), ev({ id: "z2", date: "2027-03-14" })]), NOW)).items.map((i) => i.decision), ["READY", "READY"]);
});

test("QA P1-02: one ID on several rows waits whatever the order of the rows", async () => {
  const s = eventsDb(), db = d1(s);
  for (const rows of [[ev(), ev({ status: "CONFLICT" })], [ev(), ev({ eventStatus: "cancelled" })], [ev({ eventStatus: "cancelled" }), ev()], [ev(), ev()]]) {
    const text = staging(rows), p = await plan(db, text, NOW);
    assert.ok(p.items.every((i) => i.decision === "REPEATED_ID"), JSON.stringify(p.items.map((i) => i.decision)));
    assert.equal((await commit(db, "owner", { text, ids: [ev().id] }, NOW)).made.length, 0);
  }
  assert.equal(s.prepare("SELECT COUNT(*) n FROM events").get().n, 0);
});

test("QA P3-04: the batch ID outside the packet is kept as the receipt", async () => {
  const s = eventsDb(), db = d1(s);
  const text = JSON.stringify({ batch_id: "scout-outer-1", packet: { schema: "norx-community-v1", generatedAt: "2027-03-01T00:00:00Z", events: [ev()], coverage: [] } });
  assert.equal((await plan(db, text, NOW)).receipt, "scout-outer-1");
  await commit(db, "owner", { text, ids: [ev().id] }, NOW);
  assert.equal(JSON.parse(s.prepare("SELECT content FROM events").get().content).scout.receipt, "scout-outer-1");
});

// ---- Codex QA round 2 (29 Dec 2026) ----
test("QA r2 P1-01: a row with no ID anywhere in the paste never lets twins through, in any order", async () => {
  const s = eventsDb(), db = d1(s);
  const noId = { title: "แถวที่ไม่มีรหัส", type: "social_run", date: "2027-03-07", status: "SUPPORTED", evidence: [] };
  const link = [ev({ id: "a1", title: "ชื่อแรก" }), ev({ id: "b1", title: "ชื่อที่สอง" })];
  const name = [ev({ id: "a2" }), ev({ id: "b2", evidence: [{ url: "https://www.facebook.com/x/posts/9", sourceType: "owner", checkedAt: "2027-03-01T00:00:00Z", note: "n" }] })];
  const noIdSameName = { ...noId, title: ev().title };
  for (const pair of [link, name]) for (const blank of [noId, noIdSameName]) {
    for (const rows of [[blank, ...pair], [...pair, blank], [pair[1], blank, pair[0]], [pair[1], pair[0], blank]]) {
      const text = staging(rows), p = await plan(db, text, NOW);
      assert.deepEqual(p.items.filter((i) => i.id).map((i) => i.decision), ["BATCH_TWIN", "BATCH_TWIN"], JSON.stringify(rows.map((r) => r.id ?? "none")));
      assert.equal((await commit(db, "owner", { text, ids: pair.map((x) => x.id) }, NOW)).made.length, 0);
    }
  }
  assert.equal(s.prepare("SELECT COUNT(*) n FROM events").get().n, 0);
});

test("QA r2 P3: every row of a repeated ID is REPEATED_ID, also a row with no name", async () => {
  const s = eventsDb(), db = d1(s);
  for (const rows of [[ev(), ev({ title: "" })], [ev({ title: "" }), ev()], [ev({ title: null }), ev({ type: "trail_race" })]]) {
    const p = await plan(db, staging(rows), NOW);
    assert.deepEqual(p.items.map((i) => i.decision), ["REPEATED_ID", "REPEATED_ID"]);
    assert.ok(p.items.every((i) => i.reason && i.title));
  }
});

// ---- Codex QA round 3 (29 Dec 2026) ----
test("QA r3 P1-02: a number ID is not a text ID; ticking one run never saves another", async () => {
  const s = eventsDb(), db = d1(s);
  const rows = [own({ id: 123, title: "นัดรหัสตัวเลข" }), own({ id: "123", title: "นัดรหัสข้อความ" })];
  rows[0].id = 123; rows[0].evidence[0].url = "https://www.instagram.com/p/num123/";
  for (const order of [rows, [rows[1], rows[0]]]) {
    const p = await plan(db, staging(order), NOW);
    const byTitle = Object.fromEntries(p.items.map((i) => [i.title || "none", i.decision]));
    assert.equal(byTitle["นัดรหัสข้อความ"], "READY");
    assert.ok(p.items.filter((i) => i.decision === "READY").length === 1, JSON.stringify(p.items));
    assert.ok(p.items.some((i) => i.decision === "INVALID"));
  }
  // Ticking "123" saves only the run whose ID is the text "123".
  const c = await commit(db, "owner", { text: staging(rows), ids: ["123"] }, NOW);
  assert.equal(c.made.length, 1);
  assert.equal(JSON.parse(s.prepare("SELECT content FROM events").get().content).title, "นัดรหัสข้อความ");
  // A number in ids is ignored.
  assert.equal((await commit(db, "owner", { text: staging([own({ id: "n2", date: "2027-03-14" })]), ids: [123] }, NOW).catch((e) => e)).message, "เลือกนัดที่จะเข้าคิวก่อน");
});
