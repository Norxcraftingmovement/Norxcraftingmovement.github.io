// [Claude] Data Contract P0-02, stale snapshot (ChatGPT handover 23 Dec 2026): runs the real events/events-live.mjs
// against the Worker's homepage and Events page HTML in a simulated DOM (jsdom), with the browser refresh answering
// 503, failing, answering junk or answering well. Synthetic data only; no network; not a real browser.
// Not part of `node --test tests/*.test.mjs` (it needs jsdom). Run:
//   JSDOM_DIR=/path/with/node_modules/jsdom NORX_WEB_FIXTURE=<web checkout> node --test tests/dom/stale-snapshot.dom.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const web = resolve(process.env.NORX_WEB_FIXTURE || new URL("../..", import.meta.url).pathname);
const { JSDOM, VirtualConsole } = createRequire(resolve(process.env.JSDOM_DIR || ".", "x.js"))("jsdom");
const imp = (p) => import(pathToFileURL(resolve(web, p)).href);
const { livePageFetch } = await imp("src/home-next-run.mjs");
const cat = await imp("src/event-catalog.mjs");
const PROD = "https://norxcraftingmovement.com";
// Wording proposed in the handover (not yet locked by แมน); written here so the old candidate can be tested too.
const NONE = "ตอนนี้ NORX ยังไม่มีนัดวิ่งครั้งถัดไป";
const UNAVAILABLE = "ตอนนี้โหลดรายการนัดวิ่งไม่ได้ ลองรีเฟรชหน้านี้อีกครั้ง";
const STALE = "ข้อมูลที่แสดงอาจไม่เป็นปัจจุบัน ลองรีเฟรชอีกครั้ง";

function db(rows = []) {
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(resolve(web, "migrations/events")).filter((f) => f.endsWith(".sql") && !f.startsWith("0007")).sort())
    s.exec(readFileSync(resolve(web, "migrations/events", f), "utf8"));
  for (const [slug, c] of rows) s.prepare("INSERT INTO events(slug,status,registration_open,starts_at,content,created_at,updated_at) VALUES (?,'published',0,?,?,?,?)")
    .run(slug, cat.startsAt(c), JSON.stringify(c), "2026-12-01T00:00:00Z", "2026-12-01T00:00:00Z");
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), first: async () => s.prepare(sql).get(...a) ?? null, all: async () => ({ results: s.prepare(sql).all(...a) }) });
  return { prepare: (sql) => st(sql) };
}
const RUN = ["synthetic-next-run", { title: "Synthetic Next Run", kind: "trail", date: "2030-01-10", meetTime: "05:45", startTime: "06:00", distanceKm: 10, fee: 0, place: "Fixture meeting" }];
const STATIC = { "/": "index.html", "/events/": "events/index.html" };
const ASSETS = { fetch: async (r) => new Response(readFileSync(resolve(web, STATIC[new URL(r.url).pathname]), "utf8"), { headers: { "Content-Type": "text/html" } }) };
const ssr = async (path, env) => (await livePageFetch(new Request(PROD + path), { ASSETS, ...env })).text();
const apiBody = async (env) => { const { eventPublicFetch } = await imp("src/event-public.mjs"); return (await eventPublicFetch(new Request(PROD + "/api/events/list"), env)).text(); };

let run = 0;
// Load the page in jsdom (inline scripts run, like the browser), then run events-live.mjs with the given refresh answer.
async function browse(path, html, answer) {
  const vc = new VirtualConsole(); // inline scripts that need things jsdom lacks just log; the page stays as it is
  const dom = new JSDOM(html, { url: PROD + path, runScripts: "dangerously", virtualConsole: vc, pretendToBeVisual: true });
  const w = dom.window; let calls = 0;
  Object.assign(globalThis, { document: w.document, location: w.location, matchMedia: () => ({ matches: false }) });
  globalThis.fetch = async () => { calls++; return answer(); };
  await import(pathToFileURL(resolve(web, "events/events-live.mjs")).href + "?run=" + ++run);
  return { d: w.document, calls };
}
const visible = (el) => { for (let n = el; n && n.nodeType === 1; n = n.parentElement) if (n.hidden) return false; return true; };
// What a visitor reads in the section: the shown "none" box text, whether a run card shows, and any stale notice.
function read(d, path) {
  const sec = d.getElementById(path === "/" ? "next" : "upcoming");
  const box = sec.querySelector(path === "/" ? ".fn-none" : ".ev-none");
  const emptyShown = path === "/" ? sec.classList.contains("is-empty") : !!box && visible(box);
  const cards = path === "/" ? (emptyShown ? 0 : 1) : [...sec.querySelectorAll(".event.next")].filter(visible).length;
  const stale = [...sec.querySelectorAll(".ev-stale")].filter(visible);
  return { noneText: emptyShown ? box.textContent.trim().split(/\s{2,}|ติดตาม/)[0].trim() : null, cards, stale: stale.map((s) => s.textContent.trim()),
    title: sec.textContent.includes("Synthetic Next Run"), state: sec.getAttribute("data-events") };
}
const r503 = () => new Response(JSON.stringify({ error: "UNAVAILABLE" }), { status: 503, headers: { "Content-Type": "application/json" } });
const ok = (body) => () => new Response(body, { status: 200, headers: { "Content-Type": "application/json" } });

for (const path of ["/", "/events/"]) {
  test(path + " SSR answered empty, refresh 503: does not say there is no run", async () => {
    const { d, calls } = await browse(path, await ssr(path, { EVENTS_DB: db() }), r503);
    const v = read(d, path); assert.equal(calls, 1);
    assert.equal(v.cards, 0); assert.notEqual(v.noneText, NONE); assert.ok(v.noneText.startsWith(UNAVAILABLE), v.noneText);
  });
  test(path + " SSR has a run, refresh 503: run kept, visible note that it may be out of date", async () => {
    const { d } = await browse(path, await ssr(path, { EVENTS_DB: db([RUN]) }), r503);
    const v = read(d, path);
    assert.ok(v.title && v.cards >= 1); assert.deepEqual(v.stale, [STALE]);
  });
  test(path + " no D1 binding, refresh 503: unavailable, not empty", async () => {
    const { d } = await browse(path, await ssr(path, {}), r503);
    const v = read(d, path); assert.ok(v.noneText.startsWith(UNAVAILABLE), v.noneText);
  });
  test(path + " SSR answered empty, network error: unavailable, not empty", async () => {
    const { d } = await browse(path, await ssr(path, { EVENTS_DB: db() }), () => { throw new TypeError("Failed to fetch"); });
    const v = read(d, path); assert.ok(v.noneText.startsWith(UNAVAILABLE), v.noneText);
  });
  test(path + " SSR has a run, refresh answers junk (200 without a list): run kept and marked, never emptied", async () => {
    for (const body of ["{}", "not json", '{"events":"x"}']) {
      const { d } = await browse(path, await ssr(path, { EVENTS_DB: db([RUN]) }), ok(body));
      const v = read(d, path);
      assert.ok(v.title && v.cards >= 1, body); assert.notEqual(v.noneText, NONE, body); assert.deepEqual(v.stale, [STALE], body);
    }
  });
  test(path + " recovery: SSR unavailable, refresh 200 empty: normal no-run wording, no marks", async () => {
    const { d } = await browse(path, await ssr(path, {}), ok(await apiBody({ EVENTS_DB: db() })));
    const v = read(d, path); assert.equal(v.noneText, NONE); assert.deepEqual(v.stale, []); assert.equal(v.state, null);
  });
  test(path + " recovery: SSR unavailable, refresh 200 with a run: run shown once, no marks", async () => {
    const { d } = await browse(path, await ssr(path, {}), ok(await apiBody({ EVENTS_DB: db([RUN]) })));
    const v = read(d, path); assert.ok(v.title); assert.equal(v.cards, 1); assert.deepEqual(v.stale, []); assert.equal(v.state, null);
  });
  test(path + " SSR has a run, refresh 200 same run: one card, no marks", async () => {
    const { d } = await browse(path, await ssr(path, { EVENTS_DB: db([RUN]) }), ok(await apiBody({ EVENTS_DB: db([RUN]) })));
    const v = read(d, path); assert.equal(v.cards, 1); assert.deepEqual(v.stale, []);
  });
  test(path + " SSR answered empty, refresh 200 empty: normal no-run wording", async () => {
    const { d } = await browse(path, await ssr(path, { EVENTS_DB: db() }), ok(await apiBody({ EVENTS_DB: db() })));
    const v = read(d, path); assert.equal(v.noneText, NONE); assert.deepEqual(v.stale, []);
  });
}

// P0-02 for Run Clubs (25 Dec 2026): Events #others always shows; the homepage #clubs strip shows only with cards.
const OTHERS_NONE = "ตอนนี้ยังไม่มีนัดวิ่งจากรันคลับในเชียงราย";
const CLUB = ["synthetic-club-run", { type: "other", title: "Synthetic Club Run", organizer: "Fixture Club", sourceUrl: "https://www.facebook.com/example/posts/1",
  date: "2030-01-12", startTime: "06:30", distanceKm: "5", place: "Fixture club meeting" }];
function readClubs(d, id) {
  const sec = d.getElementById(id), none = sec.querySelector(".others-none");
  return { shown: visible(sec), none: none && visible(none) ? none.textContent.trim() : null,
    cards: [...sec.querySelectorAll(id === "others" ? "article.event.other" : ".clubs-list > *")].filter(visible).length,
    stale: [...sec.querySelectorAll(".ev-stale")].filter(visible).map((s) => s.textContent.trim()), state: sec.getAttribute("data-events") };
}
test("/events/ Run Clubs: SSR answered empty, refresh 503: says it could not load, not that there are no club runs", async () => {
  const { d } = await browse("/events/", await ssr("/events/", { EVENTS_DB: db() }), r503);
  const v = readClubs(d, "others"); assert.equal(v.shown, true); assert.equal(v.none, UNAVAILABLE); assert.equal(v.state, "unavailable");
});
test("/events/ Run Clubs: no D1 binding, refresh 503: unavailable, not empty", async () => {
  const { d } = await browse("/events/", await ssr("/events/", {}), r503);
  const v = readClubs(d, "others"); assert.equal(v.none, UNAVAILABLE); assert.equal(v.cards, 0);
});
test("/events/ Run Clubs: SSR has a club run, refresh 503 or junk: card kept with the note, no 'no club runs' line", async () => {
  for (const answer of [r503, ok("{}")]) {
    const { d } = await browse("/events/", await ssr("/events/", { EVENTS_DB: db([CLUB]) }), answer);
    const v = readClubs(d, "others"); assert.equal(v.cards, 1); assert.equal(v.none, null); assert.deepEqual(v.stale, [STALE]);
  }
});
test("/events/ Run Clubs recovery: SSR unavailable, refresh 200 empty: normal line, no marks; 200 with a club run: one card", async () => {
  let { d } = await browse("/events/", await ssr("/events/", {}), ok(await apiBody({ EVENTS_DB: db() })));
  let v = readClubs(d, "others"); assert.equal(v.none, OTHERS_NONE); assert.equal(v.state, null); assert.deepEqual(v.stale, []);
  ({ d } = await browse("/events/", await ssr("/events/", {}), ok(await apiBody({ EVENTS_DB: db([CLUB]) }))));
  v = readClubs(d, "others"); assert.equal(v.cards, 1); assert.equal(v.none, null); assert.equal(v.state, null);
});
test("/ club strip: SSR has a club run, refresh 503: strip kept with the note; SSR unavailable: strip stays hidden", async () => {
  let { d } = await browse("/", await ssr("/", { EVENTS_DB: db([CLUB]) }), r503);
  let v = readClubs(d, "clubs"); assert.equal(v.shown, true); assert.ok(v.cards >= 1); assert.deepEqual(v.stale, [STALE]);
  ({ d } = await browse("/", await ssr("/", {}), r503));
  v = readClubs(d, "clubs"); assert.equal(v.shown, false);
});

// Send & share batch (Codex QA, 26 Dec 2026). P2: the club link-picture check is browser-only, so a page without a window
// (this jsdom fixture sets no window global) finishes with no unhandled rejection. P3: a broken #club-… hash is ignored
// and a good answer stays current.
const SHARE_CLUB = ["synthetic-chat-club", { type: "other", source: "chat", title: "Synthetic Chat Club Run", organizer: "Fixture Chat Club",
  date: "2030-01-12", startTime: "06:30", distanceKm: "6", place: "Fixture chat meeting" }];
async function noRejection(fn) {
  const seen = []; const on = (e) => seen.push(String(e && e.message || e));
  process.on("unhandledRejection", on);
  try { await fn(); await new Promise((ok) => setTimeout(ok, 2500)); } finally { process.off("unhandledRejection", on); }
  return seen;
}
test("/events/ Run Clubs with club runs and a good answer: no unhandled rejection without a window", async () => {
  const seen = await noRejection(async () => {
    const { d } = await browse("/events/", await ssr("/events/", {}), ok(await apiBody({ EVENTS_DB: db([CLUB, SHARE_CLUB]) })));
    const v = readClubs(d, "others"); assert.equal(v.cards, 2); assert.equal(v.state, null);
  });
  assert.deepEqual(seen, []);
});
test("/events/#club-50% (broken hash) with a good answer: list stays current, no stale note, cards shown", async () => {
  for (const hash of ["#club-50%", "#club-%E0%A4%A", "#club-"]) {
    const { d } = await browse("/events/" + hash, await ssr("/events/", { EVENTS_DB: db([CLUB, SHARE_CLUB]) }), ok(await apiBody({ EVENTS_DB: db([CLUB, SHARE_CLUB]) })));
    const v = readClubs(d, "others");
    assert.equal(v.state, null, hash); assert.deepEqual(v.stale, [], hash); assert.equal(v.none, null, hash); assert.equal(v.cards, 2, hash);
  }
});
