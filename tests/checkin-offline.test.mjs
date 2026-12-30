import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "../src/orders-admin-worker.mjs";
import { setup, call, d1, origin, markStagingEvents } from "./helpers/orders-env.mjs";

// Offline check-in (19 Dec 2026): "เตรียมใช้ออฟไลน์" keeps the desk page and its meetup list on the phone.
// The page code (admin-ui/checkin-app.mjs) and the service worker (admin-ui/checkin-sw.mjs) run here against a
// small stand-in for the browser, with the real Worker and SYNTHETIC sign-ups (made-up names) behind fetch.
const APP = readFileSync(new URL("../admin-ui/checkin-app.mjs", import.meta.url), "utf8").replace(/^import .*$/m, "");
const SW = readFileSync(new URL("../admin-ui/checkin-sw.mjs", import.meta.url), "utf8");
const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await tick(); };

function eventsDb() {
  const sqlite = new DatabaseSync(":memory:"); sqlite.exec("PRAGMA foreign_keys=ON");
  const dir = new URL("../migrations/events/", import.meta.url);
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql") && f !== "0007_copy_move_kids.sql").sort()) sqlite.exec(readFileSync(new URL(f, dir), "utf8"));
  sqlite.prepare("INSERT INTO events (id,slug,status,registration_open,starts_at,content,created_at,updated_at) VALUES (1,'practice-run','published',1,?,?,?,?)")
    .run("2026-12-20T06:30:00+07:00", JSON.stringify({ title: "นัดซ้อมสมมติ", date: "2026-12-20", type: "practice" }), "2026-12-01T00:00:00Z", "2026-12-01T00:00:00Z");
  const add = (ref, created, fullName, nickname) => sqlite.prepare("INSERT INTO event_registrations (request_key,event_id,reference,payload,created_at) VALUES (?,?,?,?,?)")
    .run("k-" + ref, 1, ref, JSON.stringify({ fullName, nickname }), created);
  add("NX-AAAAAA", "2026-12-01 09:00:00", "ทดสอบ คนแรก", "เอ");
  add("NX-BBBBBB", "2026-12-02 10:00:00", "ทดสอบ คนที่สอง", "บี");
  add("NX-CCCCCC", "2026-12-03 11:00:00", "Test Third", "");
  markStagingEvents(sqlite);
  return sqlite;
}
async function backend() {
  const c = await setup(); const sqlite = eventsDb(); c.env.EVENTS_DB = d1(sqlite); c.events = sqlite; c.posts = [];
  c.fetch = async (url, opts = {}) => {
    if (opts.signal?.aborted) throw new DOMException("aborted", "AbortError");
    const u = new URL(url, origin), method = opts.method || "GET";
    if (method === "POST") c.posts.push(u.pathname + " " + opts.body);
    return worker.fetch(new Request(origin + u.pathname + u.search, { method, headers: { ...(opts.headers || {}), ...(method === "POST" ? { Origin: origin } : {}) }, body: opts.body }), c.env, c.ctx);
  };
  return c;
}
const offline = async () => { throw new TypeError("Failed to fetch"); };
const expired = async () => ({ type: "opaqueredirect", status: 0, ok: false, json: async () => { throw new SyntaxError("no json"); } });

// ---- a small stand-in for the phone's browser ----
function storage(map = new Map()) {
  return { map, getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), key: (i) => [...map.keys()][i] ?? null, get length() { return map.size; } };
}
function cacheStore() {
  const caches = new Map();
  const key = (r) => { const u = new URL(typeof r === "string" ? r : r.url, origin); return u.pathname + u.search; };
  const open = async (name) => {
    if (!caches.has(name)) caches.set(name, new Map());
    const m = caches.get(name);
    return {
      put: async (r, res) => { m.set(key(r), res); },
      match: async (r, o = {}) => { const k = key(r); if (m.has(k)) return m.get(k); if (o.ignoreSearch) { const p = k.split("?")[0]; for (const [kk, v] of m) if (kk.split("?")[0] === p) return v; } return undefined; },
      keys: async () => [...m.keys()],
    };
  };
  return { caches, api: { open, has: async (n) => caches.has(n), delete: async (n) => caches.delete(n) } };
}
function el(tag) {
  const cls = new Set();
  const n = {
    tagName: tag, children: [], attrs: {}, style: {}, dataset: {}, hidden: false, disabled: false, value: "", _text: "", open: false,
    classList: { add: (...c) => c.forEach((x) => cls.add(x)), remove: (...c) => c.forEach((x) => cls.delete(x)), toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), contains: (c) => cls.has(c) },
    get className() { return [...cls].join(" "); }, set className(v) { cls.clear(); String(v).split(/\s+/).filter(Boolean).forEach((x) => cls.add(x)); },
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(" "); }, set textContent(v) { this._text = String(v); this.children = []; },
    get childNodes() { return this.children; },
    append(...k) { for (const x of k) this.children.push(typeof x === "string" ? { textContent: x } : x); },
    replaceChildren(...k) { this.children = []; this._text = ""; this.append(...k); },
    setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k]; }, addEventListener() {}, focus() {}, showModal() { this.open = true; }, close() { this.open = false; },
  };
  return n;
}
function phone({ fetch, local, cache, sw }) {
  const ids = new Map(), handlers = {};
  const offBox = ["ci-off", "ci-notice", "ci-toast", "ci-bar", "ci-empty", "ci-clear", "ci-f-walk", "ci-walkin", "ci-stats", "ci-off-clear"];
  const document = {
    getElementById: (id) => { if (!ids.has(id)) { const e = el("div"); e.id = id; if (offBox.includes(id)) e.hidden = true; ids.set(id, e); } return ids.get(id); },
    querySelector: () => el("div"), querySelectorAll: () => [], createElement: (t) => el(t),
    body: el("body"), title: "", visibilityState: "visible", addEventListener: () => {},
  };
  const timers = [];
  const ctx = {
    document, localStorage: local, caches: cache.api, fetch, console, URL, URLSearchParams, AbortController, DOMException, JSON, Math, Date, Map, Set, Promise, Array, Object, String, Number, Uint8Array, crypto,
    location: { search: "?e=practice-run", pathname: "/admin/checkin/", href: origin + "/admin/checkin/?e=practice-run", origin },
    navigator: { vibrate: () => true, serviceWorker: sw },
    performance: { getEntriesByType: () => [{ name: origin + "/admin/checkin/assets/checkin.css?v=checkin-11" }, { name: origin + "/api/admin/checkin/e/practice-run" }] },
    isSecureContext: true, scrollTo: () => {}, print: () => {},
    setTimeout: (f, ms) => { if (ms >= 5000) { timers.push(f); return timers.length; } return setTimeout(f, ms); }, clearTimeout: (t) => { if (typeof t !== "number") clearTimeout(t); }, setInterval: () => 0,
    addEventListener: (k, f) => { (handlers[k] ||= []).push(f); },
  };
  ctx.window = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(APP, ctx);
  return { ctx, $: (id) => document.getElementById(id), fire: (k) => (handlers[k] || []).forEach((f) => f()), timers };
}
function serviceWorkerStub() {
  const reg = { scope: origin + "/admin/checkin/", unregister: async () => { sw.registered = false; return true; } };
  const sw = { registered: false, register: async (url, o) => { assert.equal(url, "/admin/checkin/sw.js"); assert.equal(o.scope, "/admin/checkin/"); sw.registered = true; return reg; },
    getRegistration: async () => (sw.registered ? reg : undefined), get ready() { return Promise.resolve(reg); }, controller: null };
  return sw;
}
const rows = (p) => p.$("ci-list").children.filter((li) => li.children[0]?.tagName === "button").map((li) => li.children[0]);
const queueOf = (local) => JSON.parse(local.getItem("norx-checkin-queue-v2:practice-run") || "[]");

test("prepare once with signal, then the page opens and ticks with no signal at all, and sends once when signal returns", async () => {
  const c = await backend(), local = storage(), cache = cacheStore(), sw = serviceWorkerStub();
  // Phone 1: at home with signal. Nothing is kept on the phone until the button is pressed.
  let p = phone({ fetch: c.fetch, local, cache, sw });
  await settle();
  assert.equal(local.getItem("norx-checkin-roster-v1:practice-run"), null, "no names kept before pressing the button");
  assert.match(p.$("ci-off-text").textContent, /กดเตรียมไว้/);
  await p.$("ci-off-btn").onclick(); await settle();
  assert.equal(sw.registered, true);
  const saved = JSON.parse(local.getItem("norx-checkin-roster-v1:practice-run"));
  assert.equal(saved.data.rows.length, 3); assert.equal(saved.data.title, "นัดซ้อมสมมติ");
  assert.ok(cache.caches.get("norx-checkin-offline-v1").has("/admin/checkin/?e=practice-run"), "the page itself is kept");
  assert.ok(cache.caches.get("norx-checkin-offline-v1").has("/admin/checkin/assets/checkin.css?v=checkin-11"), "its files are kept");
  assert.ok(![...cache.caches.get("norx-checkin-offline-v1").keys()].some((k) => k.startsWith("/api/")), "names never go in the page cache");
  assert.match(p.$("ci-off-text").textContent, /พร้อมใช้ออฟไลน์แล้ว/);
  assert.match(p.$("ci-off-text").textContent, /รายชื่อ ณ/);

  // Phone 2: on the mountain, page reopened with no signal.
  p = phone({ fetch: offline, local, cache, sw });
  await settle();
  assert.equal(rows(p).length, 3, "list comes from the phone");
  assert.match(p.$("ci-sync").textContent, /ออฟไลน์ ใช้รายชื่อในเครื่อง/);
  rows(p).find((b) => /เอ/.test(b.textContent)).onclick();
  rows(p).find((b) => /บี/.test(b.textContent)).onclick();
  p.$("ci-confirm").onclick(); await settle();
  assert.equal(queueOf(local).length, 2, "both ticks wait on the phone");
  assert.match(p.$("ci-off-text").textContent, /ติ๊กที่ยังไม่ได้ส่ง 2 รายการ/);
  assert.match(p.$("ci-sync").textContent, /ไม่มีสัญญาณ รอส่ง 2/);
  assert.equal(c.posts.length, 0);

  // Phone 3: signal back but the Cloudflare login ran out (redirect to the sign-in page). Ticks stay.
  p = phone({ fetch: expired, local, cache, sw });
  await settle();
  assert.equal(rows(p).length, 3);
  assert.match(p.$("ci-notice").textContent, /ล็อกอินหมดอายุ/);
  assert.equal(queueOf(local).length, 2, "a login redirect never drops a tick");
  assert.match(p.$("ci-sync").textContent, /รอล็อกอินใหม่ รอส่ง 2/);

  // Phone 4: logged in again with signal: sent once each, nothing waiting, the server has both.
  p = phone({ fetch: c.fetch, local, cache, sw });
  await settle(60);
  assert.equal(queueOf(local).length, 0);
  assert.equal(c.posts.length, 2, "each tick sent exactly once");
  const at = c.events.prepare("SELECT reference FROM event_checkins WHERE checked_in_at IS NOT NULL ORDER BY reference").all().map((r) => r.reference);
  assert.deepEqual(at, ["NX-AAAAAA", "NX-BBBBBB"]);
  assert.match(p.$("ci-off-text").textContent, /ไม่มีติ๊กค้างส่ง/);
  assert.equal(c.events.prepare("SELECT COUNT(*) n FROM event_registrations").get().n, 3, "sign-ups untouched");
});

test("a send that gets no clear answer (page not JSON, busy, cut off) is kept and tried again, never dropped", async () => {
  const c = await backend(), local = storage(), cache = cacheStore(), sw = serviceWorkerStub();
  let mode = "ok";
  const fetch = async (url, opts = {}) => {
    if ((opts.method || "GET") === "POST" && mode === "html") return new Response("<html>login</html>", { status: 200, headers: { "Content-Type": "text/html" } });
    if ((opts.method || "GET") === "POST" && mode === "busy") return Response.json({ ok: false, error: "RATE" }, { status: 429 });
    if ((opts.method || "GET") === "POST" && mode === "cut") throw new DOMException("aborted", "AbortError");
    return c.fetch(url, opts);
  };
  const p = phone({ fetch, local, cache, sw });
  await settle();
  for (const m of ["html", "busy", "cut"]) {
    mode = m;
    rows(p).find((b) => /เอ/.test(b.textContent)).onclick(); p.$("ci-confirm").onclick(); await settle();
    assert.ok(queueOf(local).length >= 1, m + ": kept");
  }
  mode = "ok"; p.fire("online"); await settle(80);
  assert.equal(queueOf(local).length, 0);
  // The ticks were tick, untick, tick for the same person: the server ends with the last one.
  assert.ok(c.events.prepare("SELECT checked_in_at FROM event_checkins WHERE reference='NX-AAAAAA'").get()?.checked_in_at);
});

test("without the button nothing is kept on the phone, and 'ลบออกจากเครื่อง' removes it again (not while ticks wait)", async () => {
  const c = await backend(), local = storage(), cache = cacheStore(), sw = serviceWorkerStub();
  let p = phone({ fetch: c.fetch, local, cache, sw });
  await settle();
  assert.equal(local.getItem("norx-checkin-roster-v1:practice-run"), null);
  assert.equal(cache.caches.size, 0); assert.equal(sw.registered, false);
  await p.$("ci-off-btn").onclick(); await settle();
  assert.ok(local.getItem("norx-checkin-roster-v1:practice-run"));
  // A tick waiting to be sent blocks the clean-up.
  p = phone({ fetch: offline, local, cache, sw }); await settle();
  rows(p)[0].onclick(); p.$("ci-confirm").onclick(); await settle();
  await p.$("ci-off-clear").onclick(); await settle();
  assert.ok(local.getItem("norx-checkin-roster-v1:practice-run"), "kept while a tick waits");
  p = phone({ fetch: c.fetch, local, cache, sw }); await settle(60);
  assert.equal(queueOf(local).length, 0);
  await p.$("ci-off-clear").onclick(); await settle();
  assert.equal(local.getItem("norx-checkin-roster-v1:practice-run"), null);
  assert.equal(cache.caches.size, 0); assert.equal(sw.registered, false);
});

test("the service worker file is served inside /admin/checkin/ to the owner and the check-in helper only", async () => {
  const c = await setup();
  const r = await call(worker, c.env, c.ctx, "/admin/checkin/sw.js");
  assert.equal(r.status, 200);
  assert.match(r.headers.get("Content-Type"), /javascript/);
  assert.match(await r.text(), /norx-checkin-offline-v1/);
  const nobody = await worker.fetch(new Request(origin + "/admin/checkin/sw.js"), c.env, { access: { aud: "aud", getIdentity: async () => ({ email: "someone@example.test" }) } });
  assert.equal(nobody.status, 403);
});

// ---- the service worker itself ----
function swRun({ net, wait = 4000 }) {
  const cache = cacheStore(), listeners = {};
  const ctx = { caches: cache.api, fetch: net, URL, Response, Promise, console, setTimeout: (f, ms) => setTimeout(f, ms === 4000 ? wait : ms), clearTimeout,
    self: null, location: { origin } };
  ctx.self = { addEventListener: (k, f) => { listeners[k] = f; }, location: { origin }, skipWaiting: () => {}, clients: { claim: async () => {} } };
  vm.createContext(ctx); vm.runInContext(SW, ctx);
  const get = async (path, mode = "no-cors", method = "GET") => {
    let p = null;
    listeners.fetch({ request: { url: origin + path, method, mode }, respondWith: (x) => { p = x; } });
    return p ? await p : "passed-through";
  };
  return { cache, get };
}
const ok = (body) => ({ ok: true, type: "basic", redirected: false, status: 200, body, clone() { return this; } });

test("service worker: not prepared = not in the way; prepared = network first, saved copy when offline, slow or failing", async () => {
  let net = async () => ok("new");
  const s = swRun({ net: (r) => net(r), wait: 20 });
  assert.equal(await s.get("/api/admin/checkin/e/practice-run"), "passed-through", "API never handled");
  assert.equal(await s.get("/admin/checkin/", "navigate", "POST"), "passed-through");
  assert.equal((await s.get("/admin/checkin/?e=practice-run", "navigate")).body, "new", "not prepared: straight to the network");
  assert.equal(s.cache.caches.size, 0, "and nothing saved");
  // Prepared (the page made the cache and put the page in it).
  await (await s.cache.api.open("norx-checkin-offline-v1")).put(origin + "/admin/checkin/?e=practice-run", ok("saved"));
  assert.equal((await s.get("/admin/checkin/?e=practice-run", "navigate")).body, "new", "with signal: the network copy");
  net = async () => { throw new TypeError("offline"); };
  assert.equal((await s.get("/admin/checkin/?e=practice-run", "navigate")).body, "new", "offline: the copy refreshed a moment ago");
  assert.equal((await s.get("/admin/checkin/?e=other-run", "navigate")).body, "new", "another meetup's address still opens the page shell");
  net = () => new Promise(() => {}); // a signal that never answers
  assert.equal((await s.get("/admin/checkin/?e=practice-run", "navigate")).body, "new", "too slow: the saved copy");
  // Online but the login ran out: the redirect to sign in goes through and is not saved over the page.
  net = async () => ({ ok: false, type: "opaqueredirect", status: 0, redirected: false, clone() { return this; } });
  assert.equal((await s.get("/admin/checkin/?e=practice-run", "navigate")).type, "opaqueredirect");
  net = async () => { throw new TypeError("offline"); };
  assert.equal((await s.get("/admin/checkin/?e=practice-run", "navigate")).body, "new", "the saved page was not replaced by the sign-in page");
});

// ---- the time a tick was made on the phone (19 Dec 2026, แมน: บันทึกเวลาตอนติ๊กจริง) ----
test("an offline tick keeps the time it was made on the phone; unbelievable or missing times fall back to the server's", async () => {
  const c = await backend();
  const at = (ref) => c.events.prepare("SELECT checked_in_at AS at, updated_at AS got FROM event_checkins WHERE reference=?").get(ref);
  const post = (path, body) => c.fetch("/api/admin/checkin/e/practice-run" + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const iso = (ms) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");
  const hourAgo = Date.now() - 3600e3;
  let r = await post("", { ref: "NX-AAAAAA", arrived: true, at: hourAgo });
  assert.equal(r.status, 200); assert.equal((await r.json()).at, iso(hourAgo));
  assert.equal(at("NX-AAAAAA").at, iso(hourAgo), "the phone's time");
  assert.notEqual(at("NX-AAAAAA").got, iso(hourAgo), "when the server got it is kept apart");
  // A later resend of the same tick keeps the first time.
  await post("", { ref: "NX-AAAAAA", arrived: true, at: hourAgo + 600e3 });
  assert.equal(at("NX-AAAAAA").at, iso(hourAgo));
  // Not believable: in the future, older than 2 days, not a number. The tick still counts, with the server's time.
  const near = (s) => Math.abs(Date.parse(s.replace(" ", "T") + "Z") - Date.now()) < 120e3;
  for (const [ref, bad] of [["NX-BBBBBB", Date.now() + 3600e3], ["NX-CCCCCC", Date.now() - 3 * 864e5]]) {
    r = await post("", { ref, arrived: true, at: bad }); assert.equal(r.status, 200); assert.ok(near(at(ref).at), ref);
  }
  await post("", { ref: "NX-CCCCCC", arrived: false });
  r = await post("", { ref: "NX-CCCCCC", arrived: true, at: "soon" }); assert.equal(r.status, 200); assert.ok(near(at("NX-CCCCCC").at));
  // An older page that sends no time still works.
  await post("", { ref: "NX-BBBBBB", arrived: false });
  r = await post("", { ref: "NX-BBBBBB", arrived: true }); assert.equal(r.status, 200); assert.ok(near(at("NX-BBBBBB").at));
  // Other unknown fields are still refused.
  r = await post("", { ref: "NX-BBBBBB", arrived: true, at: hourAgo, extra: 1 }); assert.equal(r.status, 400);
  // Walk-ins keep the phone's time too.
  r = await post("/walkin", { ref: "WK-0123456789AB", name: "ทดสอบ หน้างาน", nick: "", gift: false, at: hourAgo });
  assert.equal(r.status, 200); assert.equal((await r.json()).at, iso(hourAgo));
});

test("the page sends the time each tick was confirmed", async () => {
  const c = await backend(), local = storage(), cache = cacheStore(), sw = serviceWorkerStub();
  const p = phone({ fetch: offline, local, cache, sw });
  await settle();
  // Prepared list needed to open offline: prepare first with signal.
  const q = phone({ fetch: c.fetch, local, cache, sw }); await settle(); await q.$("ci-off-btn").onclick(); await settle();
  const off = phone({ fetch: offline, local, cache, sw }); await settle();
  rows(off).find((b) => /บี/.test(b.textContent)).onclick(); off.$("ci-confirm").onclick(); await settle();
  const t = queueOf(local)[0].t;
  phone({ fetch: c.fetch, local, cache, sw }); await settle(60);
  assert.ok(c.posts.some((x) => x.includes('"at":' + t)), "sent with the confirm time");
  assert.equal(p.$("ci-sync").textContent.length > 0, true);
});
