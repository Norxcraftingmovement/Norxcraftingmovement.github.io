// [Claude] 25 Dec 2026 (แมน: "ทำให้วัดผลได้"): run list and run summary on /admin/stats/, custom date range,
// test sites not counted as a source. Every value here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { customRange, statsRange, runList, runStats, webVisits, clicksQuery, _clearStatsCache, MAX_DAYS } from "../src/site-stats.mjs";
import { assets } from "../src/generated/orders-admin-assets.mjs";

const NOW = Date.parse("2026-12-25T08:00:00Z"); // 15:00 Bangkok
const db = () => {
  const s = new DatabaseSync(":memory:");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql") && !f.startsWith("0007")).sort())
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), first: async () => s.prepare(sql).get(...a) ?? null, all: async () => ({ results: s.prepare(sql).all(...a) }), run: async () => s.prepare(sql).run(...a) });
  return { s, D: { prepare: (q) => st(q) } };
};
function seed(s) {
  const ev = s.prepare("INSERT INTO events(slug,status,registration_open,starts_at,content,capacity,created_at,updated_at,updated_by) VALUES (?,?,?,?,?,?,?,?,?)");
  const add = (slug, status, date, type, title) => ev.run(slug, status, 0, date + "T06:00:00+07:00", JSON.stringify({ type, title, date }), null, "2026-12-10T00:00:00.000Z", "2026-12-10T00:00:00.000Z", "t").lastInsertRowid;
  const a = add("test-run-a", "published", "2026-12-20", "practice", "นัดทดสอบ A");
  const b = add("test-run-b", "published", "2027-01-10", "event", "นัดทดสอบ B");
  add("test-other-club", "published", "2026-12-28", "other", "นัดของคลับอื่น");
  add("test-draft", "draft", "2027-02-01", "practice", "ร่าง");
  const reg = s.prepare("INSERT INTO event_registrations(request_key,event_id,reference,payload,source,created_at) VALUES (?,?,?,?,?,?)");
  for (let i = 1; i <= 3; i++) reg.run("k" + i, a, "TEST-" + i, "{}", "web", "2026-12-15T00:00:00.000Z");
  reg.run("k9", b, "TEST-9", "{}", "web", "2026-12-24T00:00:00.000Z");
  const ci = s.prepare("INSERT INTO event_checkins(reference,event_id,checked_in_at,checked_in_via) VALUES (?,?,?,?)");
  ci.run("TEST-1", a, "2026-12-20T06:00:00+07:00", "desk"); ci.run("TEST-2", a, "2026-12-20T06:05:00+07:00", "desk");
  return { a, b };
}

test("custom range: Bangkok days, inclusive, at most 92 days, never past today; bad input gives null", () => {
  const r = customRange("2026-12-01", "2026-12-10", NOW);
  assert.equal(r.days, 10); assert.equal(r.start, "2026-11-30T17:00:00.000Z"); assert.equal(r.end, "2026-12-10T17:00:00.000Z"); assert.equal(r.prevStart, "2026-11-20T17:00:00.000Z");
  assert.equal(customRange("2026-12-20", "2027-01-30", NOW).list.at(-1), "2026-12-25", "future end is cut at today");
  assert.equal(customRange("2026-12-20", "2027-01-30", NOW).end, new Date(NOW).toISOString());
  assert.equal(customRange("2026-01-01", "2026-12-25", NOW), null, "over " + MAX_DAYS + " days");
  for (const [f, t] of [["2026-12-10", "2026-12-01"], ["2026-13-01", "2026-12-02"], ["x", "y"], ["2027-01-01", "2027-01-02"], ["2026-02-30", "2026-03-01"]]) assert.equal(customRange(f, t, NOW), null, f + " " + t);
  assert.notEqual(customRange("2026-12-01", "2026-12-10", NOW).key, statsRange(7, NOW).key, "cache keys differ");
});

test("test sites (workers.dev, pages.dev) are ours, not a source", async () => {
  _clearStatsCache();
  const fetchImpl = async () => Response.json({ data: { viewer: { accounts: [{ total: [{ count: 1, sum: { visits: 1 } }], prev: [], hours: [], pages: [],
    refs: [{ count: 5, sum: { visits: 5 }, dimensions: { refererHost: "candidate-x-norx.example-acct.workers.dev" } }, { count: 2, sum: { visits: 2 }, dimensions: { refererHost: "test.pages.dev" } }, { count: 3, sum: { visits: 3 }, dimensions: { refererHost: "instagram.com" } }],
    devices: [] }] } } });
  const w = await webVisits({ CF_ANALYTICS_TOKEN: "t", CF_ACCOUNT_ID: "0123456789abcdef0123456789abcdef" }, statsRange(7, NOW), { fetchImpl, now: NOW });
  assert.deepEqual(w.referrers.map((x) => x.host), ["instagram.com"]);
});

test("clicks are grouped per page so a run's sign-ups can be split by link tag", () => {
  assert.match(clicksQuery(statsRange(7, NOW)), /blob2 AS p/); assert.match(clicksQuery(statsRange(7, NOW)), /GROUP BY k, p, s/);
});

test("run list: published NORX runs only (no other clubs, no drafts), newest first, counts without names", async () => {
  const { s, D } = db(); const { a, b } = seed(s);
  assert.deepEqual(await runList({}), { connected: false });
  const r = await runList({ EVENTS_DB: D });
  assert.deepEqual(r.runs.map((x) => x.slug), ["test-run-b", "test-run-a"]);
  const ra = r.runs.find((x) => x.id === a);
  assert.deepEqual([ra.signups, ra.checkins, ra.walkins, ra.type, ra.date], [3, 2, 0, "practice", "2026-12-20"]);
  assert.equal(JSON.stringify(r).includes("TEST-"), false, "no references or names leave the database");
  assert.equal(r.runs.find((x) => x.id === b).signups, 1);
});

test("run summary: views of its page, sign-ups by link tag, from the day it was made to the day after the run", async () => {
  const { s, D } = db(); const { a } = seed(s); _clearStatsCache();
  let sentWeb, sentSql;
  const fetchImpl = async (url, init) => {
    if (String(url).includes("graphql")) { sentWeb = JSON.parse(init.body).query; return Response.json({ data: { viewer: { accounts: [{ total: [{ count: 1, sum: { visits: 1 } }], prev: [], hours: [],
      pages: [{ count: 70, dimensions: { requestPath: "/events/test-run-a/" } }, { count: 5, dimensions: { requestPath: "/events/test-run-a" } }, { count: 9, dimensions: { requestPath: "/" } }], refs: [], devices: [] }] } } }); }
    sentSql = init.body; return Response.json({ data: [{ k: "signup_submit", p: "/events/test-run-a/", s: "fb-group-1215", n: 2 }, { k: "signup_submit", p: "/events/test-run-a/", s: "", n: 1 }, { k: "signup_submit", p: "/events/other/", s: "x", n: 4 }, { k: "chat", p: "/events/test-run-a/", s: "line", n: 9 }] });
  };
  const env = { EVENTS_DB: D, CF_ANALYTICS_TOKEN: "t", CF_ACCOUNT_ID: "0123456789abcdef0123456789abcdef" };
  const r = await runStats(env, a, { fetchImpl, now: NOW });
  assert.equal(r.views, 75); assert.deepEqual(r.range, { from: "2026-12-10", to: "2026-12-21" });
  assert.deepEqual(r.sources, [{ tag: "fb-group-1215", n: 2 }, { tag: "", n: 1 }]);
  assert.match(sentWeb, /datetime_geq:"2026-12-09T17:00:00Z"/);
  assert.deepEqual([r.run.signups, r.run.checkins], [3, 2]);
  const other = s.prepare("SELECT id FROM events WHERE slug='test-other-club'").get().id;
  assert.equal((await runStats(env, other, { fetchImpl, now: NOW })).missing, true, "other clubs' runs are not ours to measure");
  assert.equal((await runStats(env, 9999, { fetchImpl, now: NOW })).missing, true);
});

test("pages: run summary and link maker are served, marked under สถิติเข้าเว็บ, QR library is local, no arrows", () => {
  for (const f of ["stats-run.html", "stats-link.html", "stats.html"]) {
    const h = assets[f].text; assert.match(h, /href="\/admin\/stats\/" aria-current="page"/, f); assert.doesNotMatch(h, /[→←↗↓]/, f); assert.doesNotMatch(h, /\sstyle=/, f);
  }
  assert.ok(assets["qrcode-lib.mjs"].text.includes("export default qrcode"));
  assert.doesNotMatch(assets["stats-link-app.mjs"].text, /https?:\/\/(?!norxcraftingmovement\.com)/, "no outside service for the QR");
  assert.match(assets["stats.html"].text, /สร้างลิงก์ติดป้ายและ QR/); assert.doesNotMatch(assets["stats.html"].text, /MOVE KIDS/);
});
