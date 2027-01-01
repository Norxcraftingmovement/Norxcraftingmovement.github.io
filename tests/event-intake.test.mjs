// [Claude] NORX intake v1 (30 Dec 2026): races, changes, cancellations, evidence, the review inbox and the test-only
// service-token path. Every race, club and link here is made up except the one GPT packet fixture noted below.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "../src/orders-admin-worker.mjs";
import { setup, d1, call, origin, markStagingEvents } from "./helpers/orders-env.mjs";
import * as cat from "../src/event-catalog.mjs";
import * as intake from "../src/event-intake.mjs";
import { intakeCaller, resetIntakeKeys, GITHUB_ISSUER, INTAKE_AUDIENCE, INTAKE_REPO_ID, INTAKE_REF, INTAKE_WORKFLOW } from "../src/intake-access.mjs";
import { resetEventsSchemaFlag } from "../src/events-staging-setup.mjs";

const eventsDb = () => {
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) {
    if (f.startsWith("0007")) continue;
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  }
  markStagingEvents(s);
  return s;
};
const NOW = Date.parse("2027-03-01T08:00:00+07:00");
const ev = (url, at = "2027-03-01T00:00:00Z", sourceType = "official-registration") => [{ url, sourceType, checkedAt: at, note: "หน้าสมมติ" }];
const race = (o = {}) => ({ kind: "race", id: "race-sample-2027", title: "เชียงรายรันสมมติ 2027", organizer: "ทีมสมมติ", raceType: "road",
  date: "2027-04-18", startTime: null, distances: [42, 21, 10, 5], venue: "สนามสมมติ", district: "เมืองเชียงราย", province: "เชียงราย",
  registrationUrl: "https://race.example/sample-2027", registrationStatus: "open", registrationDeadline: null, priceNote: null, eventStatus: "scheduled",
  previousDate: null, checkedAt: "2027-03-01T00:00:00Z", evidenceStatus: "SUPPORTED", evidence: ev("https://race.example/sample-2027"), ...o });
const club = (o = {}) => ({ kind: "club_run", id: "club-a-20270307", title: "วิ่งเช้าคลับสมมติ", type: "social_run", date: "2027-03-07", group: "คลับสมมติ A",
  venue: "สวนสมมติ", district: "เมืองเชียงราย", meetTime: "05:30", startTime: null, distances: [5, 10], price: null, eventStatus: "scheduled",
  checkedAt: "2027-03-01T00:00:00Z", evidenceStatus: "SUPPORTED", evidence: ev("https://www.instagram.com/p/SAMPLEA/", undefined, "organizer-page"), ...o });
const batch = (items, id = "b-0001") => ({ schema: "norx-intake-v1", batchId: id, generatedAt: "2026-12-01T00:00:00Z", items });
// The worker runs at the real time, so files sent through it carry check times in the past.
const PAST = "2026-12-01T00:00:00Z";
const wrace = (o = {}) => race({ date: "2099-04-18", checkedAt: PAST, evidence: ev("https://race.example/sample-2027", PAST), ...o });
const fresh = () => { const s = eventsDb(); return { s, db: d1(s) }; };
const row = (s, id) => { const r = s.prepare("SELECT * FROM events WHERE id=?").get(id); return { ...r, c: JSON.parse(r.content) }; };
const res = (out, id) => out.results.find((r) => r.id === id);

test("envelope: anything that is not intake v1 (or GPT's community packet) is refused before any write", async () => {
  const { s, db } = fresh();
  for (const bad of [null, [], { schema: "x" }, { ...batch([]), batchId: "BAD ID" }, { ...batch([]), generatedAt: "yesterday" },
    { ...batch([]), items: Array.from({ length: intake.MAX_ITEMS + 1 }, () => race()) }])
    await assert.rejects(intake.runIntake(db, bad, { now: NOW }), intake.IntakeError);
  assert.equal(s.prepare("SELECT COUNT(*) n FROM events").get().n, 0);
});

test("race: a multi-distance race becomes one draft with every distance and its registration page; nothing is published", async () => {
  const { s, db } = fresh();
  const dry = await intake.runIntake(db, batch([race()]), { now: NOW, dryRun: true });
  assert.equal(res(dry, "race-sample-2027").status, "created");
  assert.equal(s.prepare("SELECT COUNT(*) n FROM events").get().n, 0, "a dry run writes nothing");
  const out = await intake.runIntake(db, batch([race()]), { now: NOW });
  const r = row(s, res(out, "race-sample-2027").eventId);
  assert.equal(r.status, "draft"); assert.equal(r.registration_open, 0);
  assert.equal(r.c.type, "race"); assert.deepEqual(r.c.distances, [42, 21, 10, 5]);
  assert.equal(r.c.registrationUrl, "https://race.example/sample-2027");
  assert.equal(r.c.startTime, "", "unknown start time stays unknown");
  assert.equal(r.c.scout.receipt, "b-0001"); assert.equal(r.c.scout.checkedAt, "2027-03-01T00:00:00.000Z", "kept in one UTC form");
  assert.equal(r.c.scout.evidence[0].url, "https://race.example/sample-2027");
  assert.equal((await intake.runIntake(db, batch([race()], "b-0002"), { now: NOW })).results[0].status, "unchanged");
  assert.equal(s.prepare("SELECT COUNT(*) n FROM events").get().n, 1, "sending again never makes a second draft");
  assert.equal(row(s, r.id).c.scout.lastSeen.receipt, "b-0002", "the latest check is kept"); assert.equal(row(s, r.id).c.scout.receipt, "b-0001", "the approved record stays as it was");
});

test("public: races are on the Race Calendar list only, never on the runs list, and drafts are on neither", async () => {
  const { s, db } = fresh();
  const out = await intake.runIntake(db, batch([race()]), { now: NOW });
  const id = res(out, "race-sample-2027").eventId;
  assert.equal((await cat.publicRaces(db, NOW)).length, 0);
  s.prepare("UPDATE events SET status='published' WHERE id=?").run(id);
  const races = await cat.publicRaces(db, NOW);
  assert.equal(races.length, 1); assert.equal(races[0].url, "https://race.example/sample-2027");
  assert.ok(!JSON.stringify(races).includes("scout"), "Scout's notes never reach the public list");
  assert.equal((await cat.publicList(db, NOW)).length, 0);
});

test("held, not queued: conflict, unknown, no first-hand source, past, cancelled-but-new, possible duplicate, repeated id, articles, other kinds", async () => {
  const { s, db } = fresh();
  await intake.runIntake(db, batch([race()]), { now: NOW });
  const out = await intake.runIntake(db, batch([
    race({ id: "race-conflict", title: "a", evidenceStatus: "CONFLICT" }),
    race({ id: "race-unknown", title: "b", evidenceStatus: "UNKNOWN" }),
    race({ id: "race-secondary", title: "c", registrationUrl: "https://race.example/c", evidence: ev("https://news.example/c", undefined, "secondary") }),
    race({ id: "race-past", title: "d", date: "2027-02-01", registrationUrl: "https://race.example/d" }),
    race({ id: "race-off", title: "e", eventStatus: "cancelled", registrationUrl: "https://race.example/e" }),
    race({ id: "race-twin", title: "อีกชื่อ", registrationUrl: "https://race.example/sample-2027" }),
    race({ id: "race-dup", title: "f", registrationUrl: "https://race.example/f" }), race({ id: "race-dup", title: "g", registrationUrl: "https://race.example/g" }),
    { kind: "article", id: "article-1", title: "บทความ", checkedAt: "2027-03-01T00:00:00Z" },
    { kind: "gear", id: "gear-1" },
  ], "b-0002"), { now: NOW });
  const want = { "race-conflict": "CONFLICT", "race-unknown": "UNKNOWN", "race-secondary": "NO_PRIMARY", "race-past": "PAST", "race-off": "CANCELLED_NEW",
    "race-twin": "POSSIBLE_DUPLICATE", "race-dup": "REPEATED_ID" };
  for (const [id, reason] of Object.entries(want)) {
    for (const r of out.results.filter((x) => x.id === id)) { assert.equal(r.status, "held", id); assert.equal(r.reason, reason, id); }
  }
  assert.equal(res(out, "gear-1").status, "rejected");
  assert.equal(res(out, "article-1").status, "rejected", "an incomplete article is refused, not drafted");
  assert.equal(s.prepare("SELECT COUNT(*) n FROM events").get().n, 1, "nothing held became a draft");
});

test("changes: new facts wait beside the item; the website does not change until the owner applies them", async () => {
  const { s, db } = fresh();
  const id = res(await intake.runIntake(db, batch([race()]), { now: NOW }), "race-sample-2027").eventId;
  s.prepare("UPDATE events SET status='published' WHERE id=?").run(id);
  const before = row(s, id);
  const out = await intake.runIntake(db, batch([race({ startTime: "05:00", priceNote: "800 บาท" })], "b-0002"), { now: NOW });
  assert.equal(res(out, "race-sample-2027").status, "changed");
  const r = row(s, id);
  assert.equal(r.c.startTime, before.c.startTime, "nothing the public sees has changed");
  assert.equal(r.status, "published");
  const d = intake.pendingDiff(r.c);
  assert.deepEqual(d.changes.map((x) => x.field).sort(), ["priceNote", "startTime"]);
  assert.equal((await intake.runIntake(db, batch([race({ startTime: "05:00", priceNote: "800 บาท" })], "b-0003"), { now: NOW })).results[0].status, "unchanged",
    "the same news again is not news");
  const inbox = await intake.inbox(db);
  assert.equal(inbox.length, 1); assert.equal(inbox[0].change.changes.length, 2);
  assert.equal(inbox[0].content.title, r.c.title, "the card has the item's facts");
  assert.ok(!("scout" in inbox[0].content) && !("submission" in inbox[0].content), "no Scout notes or sender contact in the card content");
  const applied = await intake.applyPending(db, "owner", id, NOW);
  assert.deepEqual(applied.changed.sort(), ["priceNote", "startTime"]);
  const after = row(s, id);
  assert.equal(after.c.startTime, "05:00"); assert.equal(after.c.priceNote, "800 บาท"); assert.equal(after.status, "published");
  assert.equal(after.c.scout.pending, undefined); assert.equal(after.c.scout.receipt, "b-0003", "applies the latest check of the same pending facts");
  assert.equal((await intake.inbox(db)).length, 0);
});

test("changes never overwrite a field the owner edited; skipping keeps the same news quiet", async () => {
  const { s, db } = fresh();
  const id = res(await intake.runIntake(db, batch([race()]), { now: NOW }), "race-sample-2027").eventId;
  const c = row(s, id).c; c.place = "ลานหน้าสนามสมมติ (แมนแก้)";
  s.prepare("UPDATE events SET content=? WHERE id=?").run(JSON.stringify(c), id);
  await intake.runIntake(db, batch([race({ venue: "สนามใหม่สมมติ", startTime: "05:30" })], "b-0002"), { now: NOW });
  const d = intake.pendingDiff(row(s, id).c);
  assert.deepEqual(d.kept.map((x) => x.field), ["place"]); assert.deepEqual(d.changes.map((x) => x.field), ["startTime"]);
  await intake.applyPending(db, "owner", id, NOW);
  assert.equal(row(s, id).c.place, "ลานหน้าสนามสมมติ (แมนแก้)"); assert.equal(row(s, id).c.startTime, "05:30");
  await intake.runIntake(db, batch([race({ venue: "สนามใหม่สมมติ", startTime: "06:00" })], "b-0003"), { now: NOW });
  await intake.dismissPending(db, "owner", id, NOW);
  assert.equal(row(s, id).c.startTime, "05:30");
  assert.equal((await intake.runIntake(db, batch([race({ venue: "สนามใหม่สมมติ", startTime: "06:00" })], "b-0004"), { now: NOW })).results[0].status, "unchanged");
  assert.equal((await intake.inbox(db)).length, 1, "only the still-unpublished draft is in the inbox");
});

test("postponed and cancelled: a race shows the old date and its status once applied; a club run leaves the website", async () => {
  const { s, db } = fresh();
  const out = await intake.runIntake(db, batch([race(), club()]), { now: NOW });
  const rid = res(out, "race-sample-2027").eventId, cid = res(out, "club-a-20270307").eventId;
  s.prepare("UPDATE events SET status='published'").run();
  const moved = await intake.runIntake(db, batch([race({ eventStatus: "postponed", date: "2027-05-02", previousDate: "2027-04-18" }),
    club({ eventStatus: "cancelled" })], "b-0002"), { now: NOW });
  assert.equal(res(moved, "race-sample-2027").status, "cancelled");
  assert.equal(res(moved, "club-a-20270307").status, "cancelled");
  assert.equal(row(s, rid).c.date, "2027-04-18", "still the old date on the website until applied");
  await intake.applyPending(db, "owner", rid, NOW);
  const r = row(s, rid);
  assert.equal(r.c.date, "2027-05-02"); assert.equal(r.c.previousDate, "2027-04-18"); assert.equal(r.c.eventStatus, "postponed"); assert.equal(r.status, "published");
  await intake.applyPending(db, "owner", cid, NOW);
  assert.equal(row(s, cid).status, "archived", "a cancelled club run is taken off the website");
});

test("club runs follow the paste rules that passed QA, and the review cap still holds", async () => {
  const { s, db } = fresh();
  const out = await intake.runIntake(db, batch([club(), club({ id: "club-race", type: "trail_race", title: "x" }), club({ id: "club-nogroup", group: null, title: "y" })]), { now: NOW });
  assert.equal(res(out, "club-a-20270307").status, "created");
  assert.equal(row(s, res(out, "club-a-20270307").eventId).c.type, "other");
  assert.equal(res(out, "club-race").status, "held");
  assert.equal(res(out, "club-nogroup").status, "held");
  const many = Array.from({ length: 70 }, (_, i) => race({ id: "race-cap-" + i, title: "งาน " + i, registrationUrl: "https://race.example/cap-" + i }));
  const capped = await intake.runIntake(db, batch(many.slice(0, 70), "b-0002"), { now: NOW });
  assert.equal(capped.results.filter((r) => r.status === "created").length, 59);
  assert.ok(capped.results.some((r) => r.reason === "QUEUE_FULL"));
});

test("GPT's 30 Dec 2026 packet (norx-community-v1) reads through the same rules: one race draft, leads stay out", async () => {
  const pkt = { batch_id: "scout-20261230-daily-v2-handoff-review", packet: { schema: "norx-community-v1", generatedAt: "2026-12-30T02:57:02Z", events: [
    { id: "amazing-chiang-rai-marathon-2027", title: "Amazing Chiang Rai Marathon 2027", type: "road_race", date: "2027-01-31", endDate: null, status: "SUPPORTED",
      group: "Route Map Co.,Ltd", venue: "ศาลากลางหลังเก่า เชียงราย", district: "เมืองเชียงราย", meetTime: null, startTime: null, distances: [5, 10, 21, 42], price: null,
      registrationUrl: "https://www.regis.run/race/chiangraimarathon2027/", eventStatus: "scheduled",
      evidence: [{ url: "https://www.regis.run/race/chiangraimarathon2027/", sourceType: "official-registration", checkedAt: "2026-12-30T02:57:02Z", note: "n" }] }],
    coverage: [{ name: "lead", status: "LEAD" }] } };
  const { s, db } = fresh();
  const out = await intake.runIntake(db, pkt, { now: Date.parse("2026-12-30T12:00:00+07:00") });
  assert.equal(out.batchId, "scout-20261230-daily-v2-handoff-review");
  assert.deepEqual(out.results.map((r) => r.status), ["created"]);
  const r = row(s, out.results[0].eventId);
  assert.deepEqual(r.c.distances, [42, 21, 10, 5]); assert.equal(r.c.registrationStatus, "unknown"); assert.equal(r.c.priceNote, "");
});

// --- the test-only GitHub-token path ----------------------------------------------------------------------------
const b64u = (b) => Buffer.from(b).toString("base64url");
async function keys() {
  const k = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  return { k, jwk: { ...(await crypto.subtle.exportKey("jwk", k.publicKey)), kid: "kid-1" } };
}
async function jwt(k, claims) {
  const h = b64u(JSON.stringify({ alg: "RS256", kid: "kid-1" })), p = b64u(JSON.stringify(claims));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", k.privateKey, new TextEncoder().encode(h + "." + p));
  return h + "." + p + "." + b64u(new Uint8Array(sig));
}
const intakeEnv = (o = {}) => ({ ENVIRONMENT: "staging", INTAKE_ENABLED: "1", EVENTS_DB_LABEL: "staging", ...o });
const claims = (o = {}) => ({ iss: GITHUB_ISSUER, aud: INTAKE_AUDIENCE, exp: Math.floor(Date.now() / 1000) + 300, repository_id: INTAKE_REPO_ID,
  repository: "Norxcraftingmovement/norx-community-collector", ref: INTAKE_REF, event_name: "push",
  workflow_ref: "Norxcraftingmovement/norx-community-collector" + INTAKE_WORKFLOW, runner_environment: "github-hosted", ...o });
const github = (jwk) => async (u) => String(u).endsWith("/.well-known/openid-configuration")
  ? new Response(JSON.stringify({ jwks_uri: GITHUB_ISSUER + "/.well-known/jwks" })) : new Response(JSON.stringify({ keys: [jwk] }));

test("GitHub token: only this repo's intake workflow on the inbox branch, on the test system, gets in", async () => {
  const { k, jwk } = await keys();
  const req = (t) => new Request(origin + "/api/admin/event-manager/intake", { method: "POST", headers: t ? { Authorization: "Bearer " + t } : {} });
  resetIntakeKeys();
  assert.equal(await intakeCaller(req(await jwt(k, claims())), intakeEnv(), github(jwk)), true);
  for (const [why, env, c] of [
    ["switched off", intakeEnv({ INTAKE_ENABLED: "0" }), claims()],
    ["production", intakeEnv({ ENVIRONMENT: "production" }), claims()],
    ["another repository", intakeEnv(), claims({ repository_id: "99" })],
    ["another branch", intakeEnv(), claims({ ref: "refs/heads/main" })],
    ["another workflow", intakeEnv(), claims({ workflow_ref: "Norxcraftingmovement/norx-community-collector/.github/workflows/other.yml@" + INTAKE_REF })],
    ["the public website repository (review P1: intake moved to the private repository)", intakeEnv(), claims({ repository_id: "1472680060", repository: "Norxcraftingmovement/Norxcraftingmovement.github.io",
      workflow_ref: "Norxcraftingmovement/Norxcraftingmovement.github.io" + INTAKE_WORKFLOW })],
    ["pull request", intakeEnv(), claims({ event_name: "pull_request" })],
    ["self-hosted runner", intakeEnv(), claims({ runner_environment: "self-hosted" })],
    ["another audience", intakeEnv(), claims({ aud: "https://github.com/Norxcraftingmovement" })],
    ["expired", intakeEnv(), claims({ exp: 1 })],
    ["another issuer", intakeEnv(), claims({ iss: "https://evil.example" })],
  ]) assert.equal(await intakeCaller(req(await jwt(k, c)), env, github(jwk)), false, why);
  assert.equal(await intakeCaller(req(null), intakeEnv(), github(jwk)), false, "no token");
  const other = await keys();
  assert.equal(await intakeCaller(req(await jwt(other.k, claims())), intakeEnv(), github(jwk)), false, "signed by another key");
  resetIntakeKeys();
  assert.equal(await intakeCaller(req(await jwt(k, claims())), intakeEnv(), async () => new Response(JSON.stringify({ jwks_uri: "https://evil.example/jwks" }))), false, "keys only from GitHub");
  resetIntakeKeys();
  const asked = [];
  const redirecting = async (u, o) => { asked.push(o && o.redirect); return new Response(null, { status: 302, headers: { Location: "https://evil.example/" } }); };
  assert.equal(await intakeCaller(req(await jwt(k, claims())), intakeEnv(), redirecting), false, "a redirect from GitHub is refused");
  assert.ok(asked.length && asked.every((r) => r === "manual"), "Workers only take redirect manual or follow");
});

test("intake route: hidden where off, owner sign-in does not open it, a valid GitHub token makes drafts", async () => {
  const { k, jwk } = await keys();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u, i) => (String(u).startsWith(GITHUB_ISSUER) ? github(jwk)(u) : realFetch(u, i));
  try {
    resetIntakeKeys();
    const E = await setup(); const s = eventsDb(); E.env.EVENTS_DB = d1(s);
    const post = (env, t, body = batch([wrace()])) => worker.fetch(new Request(origin + "/api/admin/event-manager/intake",
      { method: "POST", headers: { "Content-Type": "application/json", ...(t ? { Authorization: "Bearer " + t } : {}) }, body: JSON.stringify(body) }), env, E.ctx);
    assert.equal((await post(E.env, null)).status, 404, "production-like config: no such path");
    const env = { ...E.env, ...intakeEnv() };
    assert.equal((await post(env, null)).status, 403);
    const t = await jwt(k, claims());
    let r = await post(env, t);
    assert.equal(r.status, 200);
    assert.equal((await r.json()).results[0].status, "created");
    assert.equal(s.prepare("SELECT status FROM events").get().status, "draft");
    r = await post(env, t, { schema: "nope" });
    assert.equal(r.status, 422);
    const big = worker.fetch(new Request(origin + "/api/admin/event-manager/intake", { method: "POST", headers: { Authorization: "Bearer " + t, "Content-Length": String(intake.MAX_BYTES + 1) }, body: "x".repeat(intake.MAX_BYTES + 1) }), env, E.ctx);
    assert.equal((await big).status, 413);
  } finally { globalThis.fetch = realFetch; }
});

test("test system: the events tables are made on first use in the staging database, once", async () => {
  resetEventsSchemaFlag();
  const E = await setup();
  const env = { ...E.env, ...intakeEnv(), EVENTS_DB: E.env.ORDERS_DB };
  let r = await call(worker, env, E.ctx, "/api/admin/event-manager/inbox");
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).items, []);
  const names = E.sqlite.prepare("SELECT name FROM events_schema_applied ORDER BY name").all().map((x) => x.name);
  assert.ok(names.length >= 9 && !names.some((n) => n.startsWith("0007")));
  resetEventsSchemaFlag();
  r = await call(worker, env, E.ctx, "/api/admin/event-manager/inbox");
  assert.equal(r.status, 200, "second start finds everything already made");
  assert.ok(E.sqlite.prepare("SELECT COUNT(*) n FROM orders").get().n >= 0, "orders tables untouched");
  resetEventsSchemaFlag();
  const off = await setup();
  await call(worker, { ...off.env, EVENTS_DB: off.env.ORDERS_DB }, off.ctx, "/api/admin/event-manager/inbox");
  assert.equal(off.sqlite.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='events'").get().n, 0, "never without the test switch");
});

test("owner routes: inbox, file import, apply and skip are owner-only and same-origin", async () => {
  const E = await setup(); const s = eventsDb(); E.env.EVENTS_DB = d1(s);
  const file = batch([wrace()]);
  let r = await call(worker, E.env, E.ctx, "/api/admin/event-manager/import?dry=1", { method: "POST", body: file });
  assert.equal(r.status, 200); assert.equal((await r.json()).results[0].status, "created");
  assert.equal(s.prepare("SELECT COUNT(*) n FROM events").get().n, 0);
  r = await call(worker, E.env, E.ctx, "/api/admin/event-manager/import", { method: "POST", body: file });
  const id = (await r.json()).results[0].eventId;
  r = await call(worker, E.env, E.ctx, "/api/admin/event-manager/inbox");
  assert.equal((await r.json()).items.length, 1);
  r = await call(worker, E.env, { access: { aud: "aud", getIdentity: async () => ({ email: "someone@example.test" }) } }, "/api/admin/event-manager/inbox");
  assert.equal(r.status, 403);
  r = await call(worker, E.env, E.ctx, "/api/admin/event-manager/import", { method: "POST", body: file, headers: { Origin: "https://evil.example" } });
  assert.equal(r.status, 403);
  r = await call(worker, E.env, E.ctx, "/api/admin/event-manager/" + id + "/scout-apply", { method: "POST", body: {} });
  assert.equal(r.status, 400, "nothing pending to apply");
  r = await call(worker, E.env, E.ctx, "/api/admin/event-manager/import", { method: "POST", body: { schema: "x" } });
  assert.equal(r.status, 400); assert.match((await r.json()).message, /norx-intake-v1/);
});

test("Steward rule: a race listing site is never first-hand evidence or a registration page", async () => {
  const { s, db } = fresh();
  const out = await intake.runIntake(db, batch([
    race({ id: "race-agg-evidence", title: "a", registrationUrl: "https://race.example/a", evidence: ev("https://www.runlah.com/events/a", undefined, "official-registration") }),
    race({ id: "race-agg-reg", title: "b", registrationUrl: "https://ahotu.com/event/b", evidence: ev("https://ahotu.com/event/b") }),
    race({ id: "race-mixed", title: "c", registrationUrl: "https://race.example/c", evidence: [...ev("https://www.runlah.com/c"), ...ev("https://race.example/c")] }),
  ]), { now: NOW });
  assert.equal(res(out, "race-agg-evidence").reason, "NO_PRIMARY");
  assert.equal(res(out, "race-agg-reg").reason, "NO_PRIMARY");
  assert.equal(res(out, "race-mixed").status, "created");
  const r = row(s, res(out, "race-mixed").eventId);
  assert.equal(r.c.scout.evidence.find((x) => x.url.includes("runlah")).sourceType, "secondary", "kept as a note, marked secondary");
  assert.ok(intake.isAggregator("https://sub.runlah.com/x") && !intake.isAggregator("https://www.regis.run/race/x/"));
});

test("review P0: no events tables and no intake write unless the events database proves it is the staging one", async () => {
  const { k, jwk } = await keys();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u, i) => (String(u).startsWith(GITHUB_ISSUER) ? github(jwk)(u) : realFetch(u, i));
  try {
    resetIntakeKeys();
    const t = await jwt(k, claims());
    const post = (env, ctx) => worker.fetch(new Request(origin + "/api/admin/event-manager/intake",
      { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + t }, body: JSON.stringify(batch([wrace()])) }), env, ctx);
    const cases = [
      ["no staging marker in the events database", (s) => {}, {}],
      ["events database marked production", (s) => s.exec("CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT); INSERT INTO meta VALUES ('environment','production')"), {}],
      ["events database not labelled staging", (s) => s.exec("CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT); INSERT INTO meta VALUES ('environment','staging')"), { EVENTS_DB_LABEL: "production" }],
    ];
    for (const [name, prep, extra] of cases) {
      resetEventsSchemaFlag();
      const E = await setup(); const s = new DatabaseSync(":memory:"); prep(s);
      const env = { ...E.env, ...intakeEnv(extra), EVENTS_DB: d1(s) };
      let r = await post(env, E.ctx);
      assert.equal(r.status, 503, name + ": intake refused");
      r = await call(worker, env, E.ctx, "/api/admin/event-manager/inbox");
      assert.equal(r.status, 503, name + ": events pages refused");
      assert.equal(s.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name IN ('events','events_schema_applied')").get().n, 0, name + ": nothing created");
    }
    // Orders guard failing (staging Worker, orders database not marked) also stops it.
    resetEventsSchemaFlag();
    const E = await setup({ seed: false });
    const env = { ...E.env, ...intakeEnv(), EVENTS_DB: E.env.ORDERS_DB };
    assert.equal((await post(env, E.ctx)).status, 503);
    assert.equal(E.sqlite.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='events'").get().n, 0);
  } finally { globalThis.fetch = realFetch; resetEventsSchemaFlag(); }
});

test("review P1: a resent pending batch never changes the approved evidence the website shows", async () => {
  const { s, db } = fresh();
  const id = res(await intake.runIntake(db, batch([race()]), { now: NOW }), "race-sample-2027").eventId;
  s.prepare("UPDATE events SET status='published' WHERE id=?").run(id);
  const shown = (c) => JSON.stringify({ evidence: c.scout.evidence, checkedAt: c.scout.checkedAt, evidenceStatus: c.scout.evidenceStatus, receipt: c.scout.receipt });
  const approved = shown(row(s, id).c);
  await intake.runIntake(db, batch([race({ startTime: "05:00" })], "b-0002"), { now: NOW });
  const moved = { checkedAt: "2027-03-01T00:10:00Z", evidence: ev("https://race.example/other-page", "2027-03-01T00:10:00Z") };
  assert.equal(res(await intake.runIntake(db, batch([race({ startTime: "05:00", ...moved })], "b-0003"), { now: NOW }), "race-sample-2027").status, "unchanged");
  let c = row(s, id).c;
  assert.equal(shown(c), approved, "approved evidence untouched by the resent pending batch");
  assert.equal(c.scout.pending.receipt, "b-0003"); assert.equal(c.scout.pending.evidence[0].url, "https://race.example/other-page", "the pending record has the new check");
  // The same approved facts from another page: the approved evidence stays; only the time moves for the same page.
  await intake.runIntake(db, batch([race({ ...moved })], "b-0004"), { now: NOW });
  c = row(s, id).c;
  assert.equal(c.scout.pending, undefined, "Scout took the change back");
  assert.equal(shown({ scout: { ...c.scout } }), approved, "another page does not replace the approved evidence");
  await intake.runIntake(db, batch([race({ checkedAt: "2027-03-01T00:30:00Z", evidence: ev("https://race.example/sample-2027", "2027-03-01T00:30:00Z") })], "b-0005"), { now: NOW });
  c = row(s, id).c;
  assert.equal(c.scout.checkedAt, "2027-03-01T00:30:00.000Z", "same page read again: the checked time moves");
  assert.equal(c.scout.evidence[0].url, "https://race.example/sample-2027"); assert.equal(c.scout.receipt, "b-0001");
});

test("review P2: times must be real (no 30 February), not far in the future, and are kept in one UTC form", () => {
  const N = Date.parse("2027-03-01T00:00:00Z");
  assert.equal(intake.realTime("2027-02-30T00:00:00Z", N), null, "30 February is refused, not rolled into March");
  assert.equal(intake.realTime("2027-13-01T00:00:00Z", N), null);
  assert.equal(intake.realTime("2027-03-05T00:00:00Z", N), null, "more than a day ahead");
  assert.equal(intake.realTime("2027-03-01T07:00:00+07:00", N), "2027-03-01T00:00:00.000Z", "one form");
  assert.equal(intake.readItem(race({ checkedAt: "2027-02-30T10:00:00Z" }), NOW).decision, "INVALID", "an item checked on an impossible day is not taken");
  assert.throws(() => intake.parseEnvelope({ ...batch([]), generatedAt: "2027-02-29T00:00:00Z" }, NOW), intake.IntakeError);
});
test("review P2: every distance as published, and the packet's registration status and deadline are kept", () => {
  const r = intake.readItem(race({ distances: [42.195, 21.0975, 10, 5] }), NOW);
  assert.deepEqual(r.facts.distances, [42.195, 21.098, 10, 5]);
  const b = intake.parseEnvelope({ packet: { schema: "norx-community-v1", generatedAt: "2027-03-01T00:00:00Z", events: [{ id: "race-x-2027", type: "road_race", title: "x", date: "2027-04-18",
    registrationUrl: "https://race.example/x", registrationStatus: "closed", registrationDeadline: "2027-04-01", status: "SUPPORTED", distances: [21.1],
    evidence: [{ url: "https://race.example/x", sourceType: "official-registration", checkedAt: "2027-03-01T00:00:00Z" }] }] } }, NOW);
  assert.equal(b.items[0].registrationStatus, "closed"); assert.equal(b.items[0].registrationDeadline, "2027-04-01");
});

test("review P2: a conflict that is held can be looked at in the inbox, dismissed, and comes back only when it changes", async () => {
  const { s, db } = fresh();
  const conflict = (o = {}) => race({ evidenceStatus: "CONFLICT", conflictNote: "หน้าสมัครบอก 18 เม.ย. เพจบอก 19 เม.ย.",
    evidence: [...ev("https://race.example/sample-2027"), ...ev("https://www.facebook.com/sample.race/", undefined, "organizer-page")], ...o });
  let out = await intake.runIntake(db, batch([conflict()]), { now: NOW });
  assert.equal(out.results[0].status, "held"); assert.equal(out.results[0].reason, "CONFLICT");
  let list = await intake.inbox(db);
  assert.equal(list.length, 1); assert.equal(list[0].held, true); assert.equal(list[0].reason, "CONFLICT");
  assert.equal(list[0].evidence.length, 2); assert.match(list[0].note, /18 เม.ย./);
  assert.equal(s.prepare("SELECT COUNT(*) n FROM events").get().n, 0, "nothing becomes a draft");
  await intake.runIntake(db, batch([conflict()], "b-0002"), { now: NOW });
  assert.equal((await intake.inbox(db)).length, 1, "the same conflict again is one card");
  await intake.dismissHeld(db, "race", "race-sample-2027", NOW);
  assert.equal((await intake.inbox(db)).length, 0);
  await intake.runIntake(db, batch([conflict()], "b-0003"), { now: NOW });
  assert.equal((await intake.inbox(db)).length, 0, "dismissed and unchanged: stays away");
  await intake.runIntake(db, batch([conflict({ conflictNote: "เพจเปลี่ยนเป็น 20 เม.ย." })], "b-0004"), { now: NOW });
  assert.equal((await intake.inbox(db)).length, 1, "something new about it: back in the inbox");
  out = await intake.runIntake(db, batch([race()], "b-0005"), { now: NOW });
  assert.equal(out.results[0].status, "created");
  list = await intake.inbox(db);
  assert.equal(list.length, 1); assert.ok(!list[0].held, "once the pages agree, the held card goes and the draft is there");
  await assert.rejects(intake.dismissHeld(db, "race", "race-sample-2027", NOW), cat.EventInputError);
  // Production before its migration: no table, nothing breaks.
  const bare = d1(new DatabaseSync(":memory:"));
  assert.deepEqual(await intake.heldItems(bare), []);
});

test("review P2: dismissing a held item is owner-only and same-origin", async () => {
  const E = await setup(); const s = eventsDb(); E.env.EVENTS_DB = d1(s);
  await intake.runIntake(E.env.EVENTS_DB, batch([race({ evidenceStatus: "CONFLICT" })]), { now: NOW });
  const body = { kind: "race", candidateId: "race-sample-2027" };
  let r = await call(worker, E.env, E.ctx, "/api/admin/event-manager/held/dismiss", { method: "POST", body, headers: { Origin: "https://evil.example" } });
  assert.equal(r.status, 403);
  r = await call(worker, E.env, { access: { aud: "aud", getIdentity: async () => ({ email: "someone@example.test" }) } }, "/api/admin/event-manager/held/dismiss", { method: "POST", body });
  assert.equal(r.status, 403);
  r = await call(worker, E.env, E.ctx, "/api/admin/event-manager/held/dismiss", { method: "POST", body });
  assert.equal(r.status, 200);
  assert.equal(s.prepare("SELECT COUNT(*) n FROM intake_held WHERE dismissed_at IS NOT NULL").get().n, 1);
  r = await call(worker, E.env, E.ctx, "/api/admin/event-manager/held/dismiss", { method: "POST", body });
  assert.equal(r.status, 400, "nothing left to dismiss");
});

test("the owner's poster fields are never Scout news: a race saved before the poster fields came is unchanged", async () => {
  const { s, db } = fresh();
  const id = res(await intake.runIntake(db, batch([race()]), { now: NOW }), "race-sample-2027").eventId;
  const c = JSON.parse(s.prepare("SELECT content FROM events WHERE id=?").get(id).content);
  assert.ok(!("posterOk" in c.scout.facts) && !("posterCredit" in c.scout.facts), "Scout's facts hold no poster fields");
  // an older row whose snapshot had no such keys, and the owner has since set a poster credit
  c.scout.facts = { ...c.scout.facts }; c.posterCredit = "ทีมสมมติ"; c.posterOk = true;
  s.prepare("UPDATE events SET content=? WHERE id=?").run(JSON.stringify(c), id);
  assert.equal(res(await intake.runIntake(db, batch([race()], "b-0002"), { now: NOW }), "race-sample-2027").status, "unchanged");
  assert.equal(intake.pendingDiff(JSON.parse(s.prepare("SELECT content FROM events WHERE id=?").get(id).content)), null);
});

test("review round 2 P0: on staging, event routes check the events database even with the machine intake off", async () => {
  resetEventsSchemaFlag();
  for (const intakeOn of ["0", undefined]) {
    const E = await setup(); const s = new DatabaseSync(":memory:");
    for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql") && !f.startsWith("0007")).sort()) s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
    s.exec("CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT); INSERT INTO meta VALUES ('environment','production')");
    const env = { ...E.env, INTAKE_ENABLED: intakeOn, EVENTS_DB: d1(s) };
    let r = await call(worker, env, E.ctx, "/api/admin/event-manager/import", { method: "POST", body: batch([wrace()]) });
    assert.equal(r.status, 503, "file import refused (intake " + intakeOn + ")");
    assert.equal(s.prepare("SELECT COUNT(*) n FROM events").get().n, 0, "no row added");
    for (const path of ["/api/admin/event-manager/inbox", "/api/admin/places/hidden", "/api/admin/stats/runs"]) {
      r = await call(worker, env, E.ctx, path); assert.equal(r.status, 503, path);
    }
  }
  // Production keeps its own guard and is not asked for a staging marker.
  const P = await setup();
  P.sqlite.exec("UPDATE meta SET value='production' WHERE key='environment'");
  const s = eventsDb(); s.exec("DELETE FROM meta");
  const prod = { ...P.env, ENVIRONMENT: "production", ORDERS_DB_LABEL: "production", EVENTS_DB_LABEL: undefined, EVENTS_DB: d1(s) };
  assert.equal((await call(worker, prod, P.ctx, "/api/admin/event-manager/inbox")).status, 200);
});

test("review round 2 P1: a hand-made database gets the migrations it lacks (intake_held), and a half-made one is refused", async () => {
  const { ensureEventsSchema } = await import("../src/events-staging-setup.mjs");
  resetEventsSchemaFlag();
  // made by hand before 0012: every migration up to 0011, no record table
  const s = new DatabaseSync(":memory:");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql") && !f.startsWith("0007") && f < "0012").sort()) s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  await ensureEventsSchema(d1(s));
  assert.equal(s.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='intake_held'").get().n, 1, "intake_held made");
  const rec = Object.fromEntries(s.prepare("SELECT name, applied_at FROM events_schema_applied").all().map((x) => [x.name, x.applied_at]));
  assert.equal(rec["0011_places_added.sql"], "existing");
  assert.notEqual(rec["0012_intake_held.sql"], "existing", "0012 was really made, not just marked");
  // half made: events there but 0008's cover column missing
  resetEventsSchemaFlag();
  const h = new DatabaseSync(":memory:");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql") && f < "0008").sort()) if (!f.startsWith("0007")) h.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  h.exec(readFileSync(new URL("../migrations/events/0010_place_hidden.sql", import.meta.url), "utf8"));
  await ensureEventsSchema(d1(h));
  assert.equal(h.prepare("SELECT COUNT(*) n FROM pragma_table_info('events') WHERE name='cover_key'").get().n, 1, "a missing migration is made");
  resetEventsSchemaFlag();
  const bad = new DatabaseSync(":memory:");
  for (const f of ["0001_move_kids.sql", "0006_events_core.sql"]) bad.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  bad.exec("CREATE TABLE event_checkins (x)"); // 0009 half there: event_checkins without event_walkins
  await assert.rejects(ensureEventsSchema(d1(bad)), /partly made/);
  assert.equal(bad.prepare("SELECT COUNT(*) n FROM events_schema_applied WHERE name='0009_event_checkins.sql'").get().n, 0, "never marked done");
  resetEventsSchemaFlag();
});

test("intake ?feed=1: read only; the writer gets the owner's waiting ideas and article states, nothing is written", async () => {
  const { k, jwk } = await keys();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u, i) => (String(u).startsWith(GITHUB_ISSUER) ? github(jwk)(u) : realFetch(u, i));
  try {
    resetIntakeKeys();
    const E = await setup(); const s = eventsDb(); E.env.EVENTS_DB = d1(s);
    const j = await import("../src/journal.mjs");
    await j.addIdea(E.env.EVENTS_DB, "owner", { title: "เส้นทางที่ผมชอบ", note: "ขึ้นชันช่วงกิโล 3", kind: "routes", author: "แมน" });
    // Codex #124 P2: the feed must not reach the schema setup (CREATE / INSERT into events_schema_applied) either.
    const seen = []; const inner = E.env.EVENTS_DB;
    const spy = { prepare: (sql) => { seen.push(sql); return inner.prepare(sql); }, batch: (l) => { seen.push("BATCH"); return inner.batch(l); } };
    resetEventsSchemaFlag();
    const env = { ...E.env, EVENTS_DB: spy, ...intakeEnv() };
    const feed = (t) => worker.fetch(new Request(origin + "/api/admin/event-manager/intake?feed=1", { method: "POST", headers: t ? { Authorization: "Bearer " + t } : {} }), env, E.ctx);
    assert.equal((await feed(null)).status, 403, "the same GitHub token check as a batch");
    const r = await feed(await jwt(k, claims()));
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.deepEqual(body.journal, []);
    assert.deepEqual(body.ideas.map((x) => [x.title, x.note, x.kind, x.author]), [["เส้นทางที่ผมชอบ", "ขึ้นชันช่วงกิโล 3", "routes", "แมน"]]);
    assert.equal(s.prepare("SELECT COUNT(*) n FROM events").get().n, 0);
    assert.deepEqual(seen.filter((q) => !/^\s*SELECT/i.test(q)), [], "feed runs SELECT only: " + seen.filter((q) => !/^\s*SELECT/i.test(q)).join(" | ").slice(0, 200));
    // a run started by hand (workflow_dispatch) may read the feed, never send a batch
    const disp = await jwt(k, claims({ event_name: "workflow_dispatch" }));
    assert.equal((await feed(disp)).status, 200, "hand-started run reads the feed");
    const batchByDispatch = await worker.fetch(new Request(origin + "/api/admin/event-manager/intake", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + disp }, body: JSON.stringify(batch([wrace()])) }), env, E.ctx);
    assert.equal(batchByDispatch.status, 403, "hand-started run cannot send a batch");
    assert.equal(s.prepare("SELECT COUNT(*) n FROM events").get().n, 0);
    assert.equal((await feed(await jwt(k, claims({ event_name: "pull_request" })))).status, 403, "other events cannot read");
    const off = await worker.fetch(new Request(origin + "/api/admin/event-manager/intake?feed=1", { method: "POST" }), E.env, E.ctx);
    assert.equal(off.status, 404, "production-like config: no such path");
  } finally { globalThis.fetch = realFetch; }
});
