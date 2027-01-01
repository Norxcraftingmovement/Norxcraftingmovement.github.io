// [Claude] 1 Jan 2027. The live Journal writer intake (แมน "เข้าเว็บจริง", main chat 12:33): GitHub's signed token of
// journal-intake.yml sends articles only, as drafts, to the live review inbox, and reads the live ideas. Everything else
// stays on the test system. All tokens, keys and databases here are made up.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "../src/orders-admin-worker.mjs";
import { setup, d1, origin } from "./helpers/orders-env.mjs";
import { cold } from "./helpers/journal-sample.mjs";
import { intakeCaller, intakeProfile, resetIntakeKeys, GITHUB_ISSUER, INTAKE_AUDIENCE, INTAKE_REPO_ID, INTAKE_REF, INTAKE_WORKFLOW,
  WRITER_AUDIENCE, WRITER_WORKFLOW } from "../src/intake-access.mjs";
import { checkFile, LIVE_URL, INTAKE_URL, sendFile, readFeed, githubToken } from "../scripts/intake-send.mjs";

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
const REPO = "Norxcraftingmovement/norx-community-collector";
const claims = (o = {}) => ({ iss: GITHUB_ISSUER, aud: WRITER_AUDIENCE, exp: Math.floor(Date.now() / 1000) + 300, repository_id: INTAKE_REPO_ID,
  repository: REPO, ref: INTAKE_REF, event_name: "push", workflow_ref: REPO + WRITER_WORKFLOW, runner_environment: "github-hosted", ...o });
const github = (jwk) => async (u) => String(u).endsWith("/.well-known/openid-configuration")
  ? new Response(JSON.stringify({ jwks_uri: GITHUB_ISSUER + "/.well-known/jwks" })) : new Response(JSON.stringify({ keys: [jwk] }));
const liveEnv = (o = {}) => ({ ENVIRONMENT: "production", WRITER_INTAKE_ENABLED: "1", ...o });
const batch = (items, id = "w-live-0001") => ({ schema: "norx-intake-v1", batchId: id, generatedAt: "2026-12-31T00:00:00Z", items });

// The live events database: every events table, no staging marker, the production marker made at release.
function liveEvents(marker = "production") {
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) {
    if (f.startsWith("0007")) continue;
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  }
  if (marker) s.exec("CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT); INSERT INTO meta VALUES ('environment','" + marker + "')");
  return s;
}
// A production-looking Worker: the orders database carries the production marker.
async function liveSetup(o = {}) {
  const E = await setup();
  E.sqlite.exec("UPDATE meta SET value='production' WHERE key='environment'");
  const s = liveEvents(o.marker === undefined ? "production" : o.marker);
  E.env = { ...E.env, ENVIRONMENT: "production", ORDERS_DB_LABEL: "production", EVENTS_DB_LABEL: undefined, EVENTS_DB: d1(s), ...liveEnv(), ...(o.env || {}) };
  return { ...E, s };
}
async function withGithub(jwk, fn) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u, i) => (String(u).startsWith(GITHUB_ISSUER) ? github(jwk)(u) : realFetch(u, i));
  try { resetIntakeKeys(); return await fn(); } finally { globalThis.fetch = realFetch; resetIntakeKeys(); }
}
const post = (E, t, { body = batch([cold()]), query = "" } = {}) => worker.fetch(new Request(origin + "/api/admin/event-manager/intake" + query,
  { method: "POST", headers: { "Content-Type": "application/json", ...(t ? { Authorization: "Bearer " + t } : {}) }, body: JSON.stringify(body) }), E.env, E.ctx);

test("profile: the test system takes everything, the live site only the writer, and never both", () => {
  assert.equal(intakeProfile({ ENVIRONMENT: "staging", INTAKE_ENABLED: "1" }).mode, "staging");
  assert.equal(intakeProfile(liveEnv()).mode, "writer");
  assert.equal(intakeProfile(liveEnv({ WRITER_INTAKE_ENABLED: "0" })), null, "switched off");
  assert.equal(intakeProfile({ ENVIRONMENT: "staging", WRITER_INTAKE_ENABLED: "1" }), null, "the writer switch does nothing on the test system");
  assert.equal(intakeProfile({ ENVIRONMENT: "production", INTAKE_ENABLED: "1" }), null, "the test switch does nothing on the live site");
  assert.notEqual(WRITER_AUDIENCE, INTAKE_AUDIENCE);
  assert.notEqual(WRITER_WORKFLOW, INTAKE_WORKFLOW);
});

test("GitHub token on the live site: only journal-intake.yml on the inbox branch, with the live audience", async () => {
  const { k, jwk } = await keys();
  const req = (t) => new Request(origin + "/api/admin/event-manager/intake", { method: "POST", headers: t ? { Authorization: "Bearer " + t } : {} });
  resetIntakeKeys();
  assert.equal(await intakeCaller(req(await jwt(k, claims())), liveEnv(), github(jwk)), true);
  assert.equal(await intakeCaller(req(await jwt(k, claims({ event_name: "workflow_dispatch" }))), liveEnv(), github(jwk), Date.now(), { readOnly: true }), true, "feed run started by hand or by the writer");
  for (const [why, env, c, ro] of [
    ["a test-system token", liveEnv(), claims({ aud: INTAKE_AUDIENCE })],
    ["the test system's workflow", liveEnv(), claims({ workflow_ref: REPO + INTAKE_WORKFLOW })],
    ["a live token on the test system", { ENVIRONMENT: "staging", INTAKE_ENABLED: "1" }, claims()],
    ["switched off", liveEnv({ WRITER_INTAKE_ENABLED: "0" }), claims()],
    ["another branch", liveEnv(), claims({ ref: "refs/heads/main", workflow_ref: REPO + "/.github/workflows/journal-intake.yml@refs/heads/main" })],
    ["another repository", liveEnv(), claims({ repository_id: "99" })],
    ["pull request", liveEnv(), claims({ event_name: "pull_request" })],
    ["a run started by hand may only read", liveEnv(), claims({ event_name: "workflow_dispatch" })],
    ["GPT review round 2 P1: a push may not read the live feed", liveEnv(), claims(), true],
    ["self-hosted runner", liveEnv(), claims({ runner_environment: "self-hosted" })],
    ["expired", liveEnv(), claims({ exp: 1 })],
  ]) assert.equal(await intakeCaller(req(await jwt(k, c)), env, github(jwk), Date.now(), { readOnly: !!ro }), false, why);
  // A test-system token still works on the test system (nothing there changed), the feed from a push included.
  resetIntakeKeys();
  const stg = { ENVIRONMENT: "staging", INTAKE_ENABLED: "1" }, stgClaims = (o) => claims({ aud: INTAKE_AUDIENCE, workflow_ref: REPO + INTAKE_WORKFLOW, ...o });
  assert.equal(await intakeCaller(req(await jwt(k, stgClaims())), stg, github(jwk)), true);
  assert.equal(await intakeCaller(req(await jwt(k, stgClaims())), stg, github(jwk), Date.now(), { readOnly: true }), true, "test system: feed from a push still allowed");
  assert.equal(await intakeCaller(req(await jwt(k, stgClaims({ event_name: "workflow_dispatch" }))), stg, github(jwk), Date.now(), { readOnly: true }), true);
});

test("live route: hidden when off, articles become drafts, any other kind refuses the whole batch", async () => {
  const { k, jwk } = await keys();
  await withGithub(jwk, async () => {
    const off = await liveSetup({ env: { WRITER_INTAKE_ENABLED: "0" } });
    const t = await jwt(k, claims());
    assert.equal((await post(off, t)).status, 404, "switched off: no such path");
    const E = await liveSetup();
    assert.equal((await post(E, null)).status, 403);
    let r = await post(E, t, { query: "?dry=1" });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).results[0].status, "created");
    assert.equal(E.s.prepare("SELECT COUNT(*) n FROM journal_articles").get().n, 0, "dry run writes nothing");
    r = await post(E, t);
    assert.equal(r.status, 200);
    const out = await r.json();
    assert.equal(out.results[0].status, "created");
    const a = E.s.prepare("SELECT status FROM journal_articles").get();
    assert.equal(a.status, "draft", "a draft: แมน presses แสดงบนเว็บ himself");
    assert.equal(out.ideas, undefined, "a push never reads the live feed (GPT review P1)");
    assert.equal(out.journal, undefined, "a push never reads the live article list (GPT review P1)");
    const race = { kind: "race", id: "race-x", title: "x" };
    for (const body of [batch([cold(), race], "w-2"), batch([race], "w-3"), batch([], "w-4"), { schema: "norx-intake-v1", batchId: "w-5", items: "x" }]) {
      r = await post(E, t, { body });
      assert.equal(r.status, 400, JSON.stringify(body).slice(0, 60));
      assert.equal((await r.json()).error, "ARTICLES_ONLY");
    }
    assert.equal(E.s.prepare("SELECT COUNT(*) n FROM journal_articles").get().n, 1);
    assert.equal(E.s.prepare("SELECT COUNT(*) n FROM events").get().n, 0, "no event row on the live site");
    assert.equal(E.s.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='events_schema_applied'").get().n, 0, "the live path never runs the schema setup");
  });
});

test("live route: the live ideas are read; an article naming one moves it off the waiting list", async () => {
  const { k, jwk } = await keys();
  await withGithub(jwk, async () => {
    const E = await liveSetup();
    E.s.prepare("INSERT INTO journal_ideas (id,title,note,link,kind,author,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)")
      .run("idea-abcdefghij", "วิ่งช่วงฝุ่น", "โน้ตของแมน", null, "safety", "NORX", "2027-01-01T05:00:00Z", "2027-01-01T05:00:00Z");
    const feedTok = await jwt(k, claims({ event_name: "workflow_dispatch" }));
    let r = await post(E, feedTok, { query: "?feed=1" });
    assert.equal(r.status, 200);
    assert.deepEqual((await r.json()).ideas.map((i) => i.id), ["idea-abcdefghij"]);
    assert.equal((await post(E, feedTok)).status, 403, "a run started by hand cannot send a batch");
    assert.equal((await post(E, await jwt(k, claims()), { query: "?feed=1" })).status, 403, "a push cannot read the live feed (GPT review round 2 P1)");
    r = await post(E, await jwt(k, claims()), { body: batch([cold({ ideaId: "idea-abcdefghij" })]) });
    assert.equal(r.status, 200);
    const out = await r.json();
    assert.equal(out.results[0].status, "created");
    assert.equal(out.ideas, undefined, "the push reply carries no ideas");
    r = await post(E, feedTok, { query: "?feed=1" });
    assert.deepEqual((await r.json()).ideas, []);
  });
});

test("live route: refuses unless both databases prove they are the live ones", async () => {
  const { k, jwk } = await keys();
  await withGithub(jwk, async () => {
    const t = await jwt(k, claims());
    for (const [why, E] of [
      ["no marker in the events database", await liveSetup({ marker: null })],
      ["events database marked staging", await liveSetup({ marker: "staging" })],
      ["orders database is the test one", await (async () => { const E = await liveSetup(); E.sqlite.exec("UPDATE meta SET value='staging' WHERE key='environment'"); return E; })()],
    ]) {
      let r = await post(E, t);
      assert.equal(r.status, 503, why);
      assert.equal(E.s.prepare("SELECT COUNT(*) n FROM journal_articles").get().n, 0, why);
      r = await post(E, await jwt(k, claims({ event_name: "workflow_dispatch" })), { query: "?feed=1" });
      assert.equal(r.status, 503, why + " (feed)");
    }
  });
});

test("send script: --live checks writer files with articles only, and asks GitHub for the live audience", async () => {
  const art = JSON.stringify(batch([cold()]));
  assert.equal(checkFile("intake/writer-20270104-0841.json", art, Date.now(), { live: true }).ok, true);
  assert.equal(checkFile("intake/claude-20270104-0913.json", art, Date.now(), { live: true }).ok, false, "not a writer file");
  assert.equal(checkFile("intake/writer-x.json", JSON.stringify(batch([cold(), { kind: "race", id: "race-x" }])), Date.now(), { live: true }).ok, false);
  assert.equal(checkFile("intake/claude-20270104-0913.json", art).ok, true, "the test system is unchanged");
  const asked = [];
  const f = async (u, o) => { asked.push([String(u), o?.method]); return new Response(JSON.stringify({ ok: true, value: "tok", results: [] }), { headers: { "content-type": "application/json" } }); };
  await githubToken({ ACTIONS_ID_TOKEN_REQUEST_URL: "https://gh.example/t?x=1", ACTIONS_ID_TOKEN_REQUEST_TOKEN: "r" }, f, { live: true });
  await githubToken({ ACTIONS_ID_TOKEN_REQUEST_URL: "https://gh.example/t?x=1", ACTIONS_ID_TOKEN_REQUEST_TOKEN: "r" }, f);
  await sendFile("intake/writer-a.dry.json", {}, { token: "t", fetchImpl: f, live: true });
  await readFeed({ token: "t", fetchImpl: f, live: true });
  await sendFile("intake/claude-a.json", {}, { token: "t", fetchImpl: f });
  assert.deepEqual(asked.map((a) => a[0]), [
    "https://gh.example/t?x=1&audience=" + WRITER_AUDIENCE, "https://gh.example/t?x=1&audience=" + INTAKE_AUDIENCE,
    LIVE_URL + "?dry=1", LIVE_URL + "?feed=1", INTAKE_URL]);
  assert.equal(new URL(LIVE_URL).host, "norxcraftingmovement.com");
});

test("GPT review P2: a batch of articles only never reads the events table, dry run included", async () => {
  const s = liveEvents();
  const seen = [];
  const db = d1(s), spy = { ...db, prepare: (sql) => { seen.push(sql); return db.prepare(sql); }, batch: db.batch?.bind(db) };
  const intake = await import("../src/event-intake.mjs");
  for (const dryRun of [true, false]) {
    seen.length = 0;
    const out = await intake.runIntake(spy, batch([cold()], "w-p2-" + dryRun), { dryRun, withFeed: false });
    assert.equal(out.results[0].status, "created");
    assert.ok(!seen.some((q) => /\bevents\b/.test(q.replace(/events_schema_applied|journal_\w+/g, ""))), "no query on events: " + seen.filter((q) => /\bevents\b/.test(q)).join(" | "));
  }
  seen.length = 0;
  await intake.runIntake(spy, batch([{ kind: "race", id: "race-x", title: "x" }], "w-p2-race"), { dryRun: true });
  assert.ok(seen.some((q) => /FROM events/.test(q)), "a race batch still reads events (test system unchanged)");
});

test("GPT review P1: the live send prints what happened to each article, never the live feed", async () => {
  const src = readFileSync(new URL("../scripts/intake-send.mjs", import.meta.url), "utf8");
  assert.match(src, /if \(!live\) for \(const line of feedLines\(r\.data\)\) summary\(line\);/);
});
