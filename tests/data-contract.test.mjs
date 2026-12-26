// Data Contract P0-01 and P0-02 (ChatGPT Phase 3 handover, approved by แมน 23 Dec 2026). Synthetic data only.
// P0-01: 50 or more past meetups never hide an upcoming one; upcoming is soonest first in Thai time.
// P0-02: only a database that answered may say "no runs"; no binding, no table or a read error is "unavailable" (503),
//        and the homepage / Events page never say there is no run when the list could not be read.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "../src/events-worker.mjs";
import * as cat from "../src/event-catalog.mjs";
import { livePageFetch } from "../src/home-next-run.mjs";
import { NONE_TEXT, UNAVAILABLE_TEXT, OTHERS_NONE_TEXT } from "../events/event-view.mjs";

const PROD = "https://norxcraftingmovement.com";
const NOW = Date.parse("2027-01-01T08:00:00+07:00");
const realNow = Date.now; test.before(() => { Date.now = () => NOW; }); test.after(() => { Date.now = realNow; });
function d1(s) {
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), first: async () => s.prepare(sql).get(...a) ?? null, all: async () => ({ results: s.prepare(sql).all(...a) }),
    run: async () => ({ meta: { changes: s.prepare(sql).run(...a).changes } }) });
  return { prepare: (sql) => st(sql) };
}
function setup({ core = true } = {}) {
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  if (core) for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) {
    if (f.startsWith("0007")) continue;
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  }
  return { s, db: d1(s) };
}
const content = (o = {}) => ({ title: "ทดสอบ นัดสมมติ", kind: "trail", date: "2027-01-10", meetTime: "06:00", startTime: "06:30", distanceKm: 10, fee: 0,
  place: "จุดนัดสมมติ", ...o });
// Insert straight into the table (like the Codex fixture) so many rows are quick; starts_at as the admin writes it.
function add(s, slug, c, status = "published") {
  return s.prepare("INSERT INTO events(slug,status,registration_open,starts_at,content,created_at,updated_at) VALUES (?,?,0,?,?,?,?) RETURNING id")
    .get(slug, status, cat.startsAt(c), JSON.stringify(c), "2026-12-01T00:00:00Z", "2026-12-01T00:00:00Z").id;
}
const list = (env) => worker.fetch(new Request(PROD + "/api/events/list"), env);

test("P0-01: 60 past meetups do not hide the upcoming one", async () => {
  const { s, db } = setup();
  for (let i = 0; i < 60; i++) add(s, "old-run-" + i, content({ date: "2026-11-" + String(1 + (i % 28)).padStart(2, "0") }));
  add(s, "next-run", content({ date: "2027-01-10" }));
  const r = await list({ EVENTS_DB: db });
  assert.equal(r.status, 200);
  const { events } = await r.json();
  assert.deepEqual(events.map((e) => e.slug), ["next-run"]);
});

test("P0-01: today's run still shows until 23:59 Thai time; yesterday's does not", async () => {
  const { s, db } = setup();
  add(s, "today-run", content({ date: "2027-01-01", startTime: "06:00" }));
  add(s, "yesterday-run", content({ date: "2026-12-31" }));
  assert.deepEqual((await cat.publicList(db, NOW)).map((e) => e.slug), ["today-run"]);
  assert.deepEqual(await cat.publicList(db, Date.parse("2027-01-02T00:00:00+07:00")), []);
});

test("P0-01: soonest first by date and time (Thai), at most 50, ids and slugs kept", async () => {
  const { s, db } = setup();
  const late = add(s, "same-day-late", content({ date: "2027-01-05", startTime: "17:00" }));
  const early = add(s, "same-day-early", content({ date: "2027-01-05", startTime: "05:30" }));
  for (let i = 0; i < 55; i++) add(s, "far-run-" + i, content({ date: "2027-03-" + String(1 + (i % 28)).padStart(2, "0") }));
  const events = await cat.publicList(db, NOW);
  assert.equal(events.length, 50);
  assert.deepEqual(events.slice(0, 2).map((e) => e.slug), ["same-day-early", "same-day-late"]);
  for (let i = 1; i < events.length; i++) assert.ok(Date.parse(events[i - 1].startsAt) <= Date.parse(events[i].startsAt), "order at " + i);
  assert.ok(late < early, "the later run was inserted first");
  assert.equal(s.prepare("SELECT count(*) n FROM events").get().n, 57, "no rows added or copied");
});

test("P0-01: drafts stay out; another club's run stays another club's run", async () => {
  const { s, db } = setup();
  add(s, "draft-run", content({ date: "2027-01-03" }), "draft");
  add(s, "club-run", content({ type: "other", date: "2027-01-04", organizer: "Fixture Club", sourceUrl: "https://example.test/club" }));
  const events = await cat.publicList(db, NOW);
  assert.deepEqual(events.map((e) => e.slug), ["club-run"]);
  assert.equal(events[0].url, "https://example.test/club"); assert.equal(events[0].registration.open, false);
});

test("P0-01: Past Runs keep their rule and order", async () => {
  const { s, db } = setup();
  for (let i = 0; i < 55; i++) add(s, "old-run-" + i, content({ date: "2026-10-" + String(1 + (i % 28)).padStart(2, "0") }));
  add(s, "next-run", content({ date: "2027-01-10" }));
  const past = await cat.publicPast(db, NOW);
  assert.equal(past.length, 50);
  assert.ok(!past.some((p) => p.slug === "next-run"));
  for (let i = 1; i < past.length; i++) assert.ok(past[i - 1].date >= past[i].date, "newest first at " + i);
});

test("P0-02: a database that answers with no run is a good empty list (200)", async () => {
  const { db } = setup();
  const r = await list({ EVENTS_DB: db });
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), { events: [] });
});

test("P0-02: no binding, no table or a read error answers 503, never an empty list", async () => {
  const cases = { "no binding": {}, "no table": { EVENTS_DB: setup({ core: false }).db },
    "read error": { EVENTS_DB: { prepare() { throw Error("private detail") } } } };
  for (const [name, env] of Object.entries(cases)) {
    const r = await list(env);
    assert.equal(r.status, 503, name);
    const body = await r.json();
    assert.deepEqual(body, { error: "UNAVAILABLE" }, name);
    assert.equal(r.headers.get("Cache-Control"), "no-store", name);
  }
  const one = await worker.fetch(new Request(PROD + "/api/events/e/next-run"), {});
  assert.equal(one.status, 503, "one event, no binding");
});

test("P0-02: the list carries no sign-up details", async () => {
  const { s, db } = setup();
  const id = add(s, "next-run", content({ date: "2027-01-10" }));
  s.prepare("INSERT INTO event_registrations(request_key,event_id,reference,payload,created_at) VALUES (?,?,?,?,?)")
    .run("k1", id, "NX-TEST-1", JSON.stringify({ fullName: "SYNTHETIC PRIVATE PERSON", phone: "0800000000", emergencyName: "SYNTHETIC CONTACT", emergencyPhone: "0800000001" }), "2026-12-20T00:00:00Z");
  const text = await (await list({ EVENTS_DB: db })).text();
  assert.doesNotMatch(text, /SYNTHETIC|0800000000|0800000001|NX-TEST-1/);
});

const STATIC = { "/": "../index.html", "/events/": "../events/index.html" };
const ASSETS = { fetch: async (r) => new Response(readFileSync(new URL(STATIC[new URL(r.url).pathname], import.meta.url), "utf8"), { headers: { "Content-Type": "text/html" } }) };
const box = (html, cls) => { const at = html.indexOf('<div class="' + cls); return html.slice(at, html.indexOf("</div>", at)); };

test("P0-02: homepage and Events page say the list could not load, not that there is no run", async () => {
  for (const [path, cls] of [["/", "fn-none"], ["/events/", "ev-none"]]) {
    for (const env of [{ ASSETS }, { ASSETS, EVENTS_DB: setup({ core: false }).db }]) {
      const r = await livePageFetch(new Request(PROD + path), env, NOW);
      const html = await r.text();
      assert.match(box(html, cls), new RegExp(UNAVAILABLE_TEXT), path);
      assert.doesNotMatch(box(html, cls), new RegExp(NONE_TEXT), path);
      assert.match(html, /data-events="unavailable"/, path);
      assert.equal(r.headers.get("Cache-Control"), "no-store", path);
    }
    // A database that answered with no run: the normal wording.
    const ok = await (await livePageFetch(new Request(PROD + path), { ASSETS, EVENTS_DB: setup().db }, NOW)).text();
    assert.match(box(ok, cls), new RegExp(NONE_TEXT), path);
    assert.doesNotMatch(ok, /data-events="unavailable"/, path);
  }
});

test("P0-02 browser: only a good answer puts the normal wording back; a failed one keeps the unavailable wording", () => {
  const js = readFileSync(new URL("../events/events-live.mjs", import.meta.url), "utf8");
  const bad = js.indexOf("if (!r.ok) throw"), back = js.indexOf("answered();"), draw = js.indexOf("eventsPage(list);");
  assert.ok(bad > 0 && back > bad && draw > back, "answered() runs after the ok check and before the cards are drawn");
  const fn = js.slice(js.indexOf("function answered()"), js.indexOf("if (show !== \"none\")"));
  assert.match(fn, /UNAVAILABLE_TEXT\) p\.textContent = NONE_TEXT/);
});

test("P0-02 stale snapshot: a failed or unusable refresh marks the page instead of keeping it as current", async () => {
  const js = readFileSync(new URL("../events/events-live.mjs", import.meta.url), "utf8");
  assert.match(js, /catch \{ refreshFailed\(\);/);
  const check = js.indexOf("Array.isArray(data.events)"), back = js.indexOf("answered();");
  assert.ok(check > 0 && back > check, "a 200 without a list is rejected before any mark is cleared");
  const { STALE_TEXT } = await import("../events/event-view.mjs");
  for (const t of [STALE_TEXT, UNAVAILABLE_TEXT, NONE_TEXT]) { assert.doesNotMatch(t, /ซ้อม/); assert.doesNotMatch(t, /[→←↗↓]/); }
  assert.notEqual(STALE_TEXT, UNAVAILABLE_TEXT);
});

// P0-02 SSR (Codex QA on a8b57d2, 23 Dec 2026): what the first HTML shows before any script runs, read from the markup
// and the pages' own CSS rules (#next .fn-none hidden unless #next.is-empty; #next.is-empty hides the run card;
// [hidden] hides an Events card or box). Three ways the list can't be read, two good answers to compare with.
const sectionOf = (html, id) => { const at = html.indexOf('<section id="' + id + '"'); return html.slice(at, html.indexOf("</section>", at)); };
const tag = (html, re) => (html.match(re) || [""])[0];
const hasHidden = (t) => /\shidden(?=[\s>=])/.test(t);
function firstView(html, path) {
  if (path === "/") {
    const sec = sectionOf(html, "next"), head = tag(sec, /<section id="next"[^>]*>/);
    const empty = /\sclass="[^"]*\bis-empty\b/.test(head);
    const text = (sec.match(/<p class="fn-none-t"[^>]*>([^<]*)<\/p>/) || [])[1];
    return { box: empty ? text : null, runs: empty ? [] : [(head.match(/data-until="([^"]*)"/) || [])[1] || "card"],
      label: (head.match(/aria-labelledby="([^"]*)"/) || [])[1], state: (head.match(/data-events="([^"]*)"/) || [])[1] || null, signUp: !empty && /class="btn solid"/.test(sec) };
  }
  const sec = sectionOf(html, "upcoming"), head = tag(sec, /<section id="upcoming"[^>]*>/), boxTag = tag(sec, /<div class="ev-none"[^>]*>/);
  const runs = [...sec.matchAll(/<article class="event next"([^>]*)>/g)].filter((m) => !hasHidden(m[0])).map((m) => (m[1].match(/data-until="([^"]*)"/) || [])[1] || "card");
  return { box: hasHidden(boxTag) ? null : (sec.match(/<div class="ev-none"[^>]*><p>([^<]*)<\/p>/) || [])[1], runs, state: (head.match(/data-events="([^"]*)"/) || [])[1] || null };
}
const UNREADABLE = { "no binding": () => ({}), "no table": () => ({ EVENTS_DB: setup({ core: false }).db }), "read error": () => ({ EVENTS_DB: { prepare() { throw Error("QA unavailable"); } } }) };
const AFTER_MK = Date.parse("2026-12-23T12:00:00+07:00"); // the hand-written MOVE KIDS run (13 Dec) has ended
const BEFORE_MK = Date.parse("2026-12-10T12:00:00+07:00"); // it has not

test("P0-02 SSR: list unreadable, ended hand-written run hidden and the unavailable box shown before any script", async () => {
  for (const path of ["/", "/events/"]) for (const [name, env] of Object.entries(UNREADABLE)) {
    const r = await livePageFetch(new Request(PROD + path), { ASSETS, ...env() }, AFTER_MK);
    const v = firstView(await r.text(), path), at = path + " " + name;
    assert.equal(r.status, 200, at); assert.equal(r.headers.get("Cache-Control"), "no-store", at);
    assert.equal(v.state, "unavailable", at);
    assert.equal(v.box, UNAVAILABLE_TEXT, at);
    assert.deepEqual(v.runs, [], at + ": the ended MOVE KIDS run and its sign-up button must not show");
    if (path === "/") { assert.equal(v.label, "next-none-h", at + ": section named by the box it shows"); assert.equal(v.signUp, false, at); }
  }
});

test("P0-02 SSR: list unreadable, a hand-written run that has not ended still shows, with no box claiming anything", async () => {
  for (const path of ["/", "/events/"]) for (const [name, env] of Object.entries(UNREADABLE)) {
    const v = firstView(await (await livePageFetch(new Request(PROD + path), { ASSETS, ...env() }, BEFORE_MK)).text(), path);
    assert.equal(v.state, "unavailable", path + " " + name); assert.equal(v.box, null, path + " " + name); assert.equal(v.runs.length, 1, path + " " + name);
  }
});

test("P0-02 SSR: good answers for comparison (empty: normal no-run box; one run: that run, no box)", async () => {
  for (const path of ["/", "/events/"]) {
    const empty = firstView(await (await livePageFetch(new Request(PROD + path), { ASSETS, EVENTS_DB: setup().db }, AFTER_MK)).text(), path);
    assert.equal(empty.state, null, path); assert.equal(empty.box, NONE_TEXT, path); assert.deepEqual(empty.runs, [], path);
    const { s, db } = setup();
    add(s, "qa-road-5k", content({ type: "practice", title: "ทดสอบนัดวิ่ง 5 กม.", kind: "road", date: "2026-12-26", distanceKm: 5 }));
    const html = await (await livePageFetch(new Request(PROD + path), { ASSETS, EVENTS_DB: db }, AFTER_MK)).text();
    const one = firstView(html, path);
    assert.equal(one.state, null, path); assert.equal(one.box, null, path); assert.equal(one.runs.length, 1, path);
    assert.match(html, /href="\/events\/qa-road-5k\/"/, path); assert.match(html, /ทดสอบนัดวิ่ง 5 กม\./, path);
  }
});

// P0-02 for Run Clubs (ChatGPT handover 25 Dec 2026, แมน picked the small round): Events #others always shows (24 Dec),
// so its "no club runs" line may only show after a good answer. The homepage club strip shows only with cards.
const club = (o = {}) => content({ type: "other", title: "ทดสอบวิ่งคลับ 5K", organizer: "กลุ่มสมมติ", sourceUrl: "https://www.facebook.com/example/posts/1",
  date: "2026-12-26", startTime: "06:30", distanceKm: "5", place: "จุดนัดคลับสมมติ", ...o });
function othersView(html) {
  const sec = sectionOf(html, "others"), head = tag(sec, /<section id="others"[^>]*>/), noneTag = tag(sec, /<p class="others-none"[^>]*>/);
  return { shown: !hasHidden(head), state: (head.match(/data-events="([^"]*)"/) || [])[1] || null,
    none: hasHidden(noneTag) ? null : (sec.match(/<p class="others-none"[^>]*>([^<]*)<\/p>/) || [])[1], cards: (sec.match(/<article class="event other"/g) || []).length };
}

test("P0-02 Run Clubs SSR: list unreadable, the section says it could not load, never that there are no club runs", async () => {
  for (const [name, env] of Object.entries(UNREADABLE)) {
    const v = othersView(await (await livePageFetch(new Request(PROD + "/events/"), { ASSETS, ...env() }, AFTER_MK)).text());
    assert.equal(v.shown, true, name); assert.equal(v.state, "unavailable", name);
    assert.equal(v.none, UNAVAILABLE_TEXT, name); assert.notEqual(v.none, OTHERS_NONE_TEXT, name); assert.equal(v.cards, 0, name);
  }
  // Homepage strip: nothing shown, so nothing claimed.
  for (const [name, env] of Object.entries(UNREADABLE)) {
    const home = await (await livePageFetch(new Request(PROD + "/"), { ASSETS, ...env() }, AFTER_MK)).text();
    assert.ok(hasHidden(tag(sectionOf(home, "clubs"), /<section id="clubs"[^>]*>/)), name);
  }
});

test("P0-02 Run Clubs SSR: good answers (none: the normal line; one club run: its card, line hidden)", async () => {
  const empty = othersView(await (await livePageFetch(new Request(PROD + "/events/"), { ASSETS, EVENTS_DB: setup().db }, AFTER_MK)).text());
  assert.equal(empty.state, null); assert.equal(empty.none, OTHERS_NONE_TEXT); assert.equal(empty.cards, 0);
  const { s, db } = setup(); add(s, "qa-club-5k", club());
  const html = await (await livePageFetch(new Request(PROD + "/events/"), { ASSETS, EVENTS_DB: db }, AFTER_MK)).text();
  const one = othersView(html);
  assert.equal(one.state, null); assert.equal(one.none, null); assert.ok(one.cards >= 1); assert.match(sectionOf(html, "others"), /ทดสอบวิ่งคลับ 5K/);
});

test("P0-02 Run Clubs browser: a failed refresh marks club cards or says the list could not load; a good one puts the line back", async () => {
  const js = readFileSync(new URL("../events/events-live.mjs", import.meta.url), "utf8");
  const failed = js.slice(js.indexOf("function refreshFailed()"), js.indexOf('if (show !== "none")'));
  assert.match(failed, /getElementById\("others"\)/); assert.match(failed, /unavailable\(others, "\.others-none", OTHERS_NONE_TEXT\)/);
  assert.match(failed, /getElementById\("clubs"\)/);
  const back = js.slice(js.indexOf("function answered()"), js.indexOf("function unavailable("));
  assert.match(back, /\.others-none.*UNAVAILABLE_TEXT\) p\.textContent = OTHERS_NONE_TEXT/s);
  const { STALE_TEXT } = await import("../events/event-view.mjs");
  for (const t of [OTHERS_NONE_TEXT, UNAVAILABLE_TEXT, STALE_TEXT]) { assert.doesNotMatch(t, /จัด/); assert.doesNotMatch(t, /[→←↗↓]/); }
  assert.match(readFileSync(new URL("../events/index.html", import.meta.url), "utf8"), new RegExp('<p class="others-none">' + OTHERS_NONE_TEXT + "</p>"));
});
