import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker from "../src/orders-admin-worker.mjs";
import * as svc from "../src/orders-service.mjs";
import { statsRange, visitsQuery, webVisits, signupStats, orderStats, siteStats, _clearStatsCache } from "../src/site-stats.mjs";
import { setupV1, orderInput, call, d1, NOW } from "./helpers/orders-env.mjs";

const ACC = "0123456789abcdef0123456789abcdef"; // synthetic account id preflight-allow
const NOW12 = Date.parse("2026-12-12T08:00:00Z"); // 15:00 in Bangkok

test("range: Bangkok days, previous period of the same length, only 7 or 30", () => {
  const r = statsRange(7, NOW12);
  assert.equal(r.list[0], "2026-12-06"); assert.equal(r.list.at(-1), "2026-12-12"); assert.equal(r.list.length, 7);
  assert.equal(r.start, "2026-12-05T17:00:00.000Z"); assert.equal(r.prevStart, "2026-11-28T17:00:00.000Z"); assert.equal(r.prevEnd, r.start);
  assert.equal(statsRange(999, NOW12).days, 7); assert.equal(statsRange(30, NOW12).list.length, 30);
});

test("query: account + live host by default, site tag when set, nothing else from env reaches it", () => {
  const r = statsRange(7, NOW12);
  const q = visitsQuery({ CF_ACCOUNT_ID: ACC }, r);
  assert.match(q, /accountTag:"0123456789abcdef0123456789abcdef"/); assert.match(q, /requestHost:"norxcraftingmovement\.com"/); assert.match(q, /bot:0/); // synthetic preflight-allow
  assert.match(q, /datetime_geq:"2026-12-05T17:00:00Z"/);
  assert.match(visitsQuery({ CF_ACCOUNT_ID: ACC, CF_WA_SITE_TAG: "f".repeat(32) }, r), /siteTag:"f{32}"/);
  assert.doesNotMatch(visitsQuery({ CF_ACCOUNT_ID: ACC, CF_WA_SITE_TAG: '"){evil}' }, r), /evil/);
});

test("web visits: not connected without token; Bangkok day buckets; own host dropped from referrers; cached 10 min; errors shown, not thrown", async () => {
  _clearStatsCache();
  const r = statsRange(7, NOW12);
  assert.deepEqual(await webVisits({}, r), { connected: false });
  assert.deepEqual(await webVisits({ CF_ANALYTICS_TOKEN: "t", CF_ACCOUNT_ID: "nope" }, r), { connected: false });
  let calls = 0, sent;
  const fetchImpl = async (url, init) => { calls++; sent = init; return Response.json({ data: { viewer: { accounts: [{
    total: [{ count: 50, sum: { visits: 20 } }], prev: [{ count: 25, sum: { visits: 10 } }],
    hours: [{ count: 3, sum: { visits: 2 }, dimensions: { datetimeHour: "2026-12-05T17:00:00Z" } }, { count: 4, sum: { visits: 1 }, dimensions: { datetimeHour: "2026-12-06T16:00:00Z" } }],
    pages: [{ count: 30, dimensions: { requestPath: "/" } }, { count: 9, dimensions: { requestPath: "/admin/events/" } }],
    refs: [{ count: 9, sum: { visits: 9 }, dimensions: { refererHost: "l.facebook.com" } }, { count: 40, sum: { visits: 0 }, dimensions: { refererHost: "norxcraftingmovement.com" } }, { count: 7, sum: { visits: 7 }, dimensions: { refererHost: "dash.cloudflare.com" } }, { count: 5, sum: { visits: 5 }, dimensions: { refererHost: "" } }],
    devices: [{ count: 45, dimensions: { deviceType: "mobile" } }] }] } } }); };
  const env = { CF_ANALYTICS_TOKEN: "secret-token-value", CF_ACCOUNT_ID: ACC };
  const v = await webVisits(env, r, { fetchImpl, now: NOW12 });
  assert.equal(sent.headers.Authorization, "Bearer secret-token-value");
  assert.equal(v.total.visits, 20); assert.equal(v.previous.views, 25);
  assert.deepEqual(v.daily.slice(0, 2).map((d) => d.visits), [3, 0]); // both hours fall on Bangkok 6 Dec
  assert.deepEqual(v.referrers.map((x) => x.host), ["l.facebook.com", ""]);
  assert.deepEqual(v.pages.map((x) => x.path), ["/"], "our own /admin pages are not counted");
  assert.ok(!JSON.stringify(v).includes("secret-token-value"));
  await webVisits(env, r, { fetchImpl, now: NOW12 + 60e3 }); assert.equal(calls, 1, "cached");
  await webVisits(env, r, { fetchImpl, now: NOW12 + 11 * 60e3 }); assert.equal(calls, 2, "refreshed after 10 min");
  _clearStatsCache();
  const bad = await webVisits(env, r, { fetchImpl: async () => Response.json({ data: null, errors: [{ message: "unknown field datetimeHour" }] }), now: NOW12 });
  assert.deepEqual(bad, { connected: true, error: "unknown field datetimeHour" });
  _clearStatsCache();
  assert.equal((await webVisits(env, r, { fetchImpl: async () => { throw new Error("down"); }, now: NOW12 })).connected, true);
});

test("sign-ups: counts only, in range, previous period, all time; missing binding = not connected", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("../migrations/events/0001_move_kids.sql", import.meta.url), "utf8"));
  const add = (k, at) => sqlite.prepare("INSERT INTO move_kids_registrations(request_key,reference,payload,created_at) VALUES (?,?,?,?)").run(k, "R-" + k, '{"name":"secret child"}', at);
  add("a", "2026-12-07 03:00:00"); add("b", "2026-12-11 10:00:00"); add("c", "2026-12-01 10:00:00"); add("d", "2026-11-01 10:00:00");
  const r = statsRange(7, NOW12);
  const s = await signupStats({ EVENTS_DB: d1(sqlite) }, r);
  assert.deepEqual(s, { connected: true, count: 2, previous: 1, allTime: 4 });
  assert.deepEqual(await signupStats({}, r), { connected: false });
  assert.equal((await signupStats({ EVENTS_DB: { prepare() { throw new Error("x"); } } }, r)).error, "อ่านยอดสมัครไม่ได้");
});

test("HTTP: owner gets page and numbers (real orders only); everyone else 403 with no data", async () => {
  _clearStatsCache();
  const { env, ctx } = await setupV1();
  await svc.submitOrder(env, orderInput(), { now: NOW });
  const page = await call(worker, env, ctx, "/admin/stats/");
  assert.equal(page.status, 200); const html = await page.text(); assert.match(html, /สถิติเข้าเว็บ/); assert.match(html, /href="\/admin\/stats\/" aria-current="page"/);
  const res = await call(worker, env, ctx, "/api/admin/stats?days=30"); assert.equal(res.status, 200);
  const body = await res.json(); assert.equal(body.range.days, 30); assert.equal(body.web.connected, false); assert.equal(body.runs.connected, false);
  assert.equal(typeof body.orders.orders, "number");
  for (const bad of [{}, { access: { aud: "aud", getIdentity: async () => ({ email: "intruder@example.test" }) } }]) {
    for (const p of ["/admin/stats/", "/api/admin/stats"]) assert.equal((await call(worker, env, bad, p)).status, 403);
  }
  assert.equal((await call(worker, env, ctx, "/api/admin/stats", { method: "POST", body: {} })).status, 405);
});

test("siteStats: an order inside the range counts, a test order does not", async () => {
  const { env, sqlite } = await setupV1();
  const now = Date.parse("2026-12-03T05:00:00Z");
  await svc.submitOrder(env, orderInput(), { now: now - 3600e3 });
  const s = await siteStats(env, 7, { now });
  assert.equal(s.orders.orders, 1); assert.equal(s.orders.pieces, 2);
  sqlite.exec("UPDATE orders SET is_test=1");
  assert.equal((await siteStats(env, 7, { now })).orders.orders, 0);
});

test("orders: money, channel (retired Google Form folded into old), best sellers; test, cancelled and refunded left out", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`CREATE TABLE orders(id TEXT, source TEXT, payment_status TEXT, fulfillment_status TEXT, total_baht INTEGER, is_test INTEGER, created_at TEXT);
    CREATE TABLE order_items(order_id TEXT, product_name TEXT, sleeve TEXT, size TEXT, qty INTEGER);`);
  const o = (id, source, pay, ful, baht, test, at) => sqlite.prepare("INSERT INTO orders VALUES (?,?,?,?,?,?,?)").run(id, source, pay, ful, baht, test, at);
  const i = (id, p, sl, sz, q) => sqlite.prepare("INSERT INTO order_items VALUES (?,?,?,?,?)").run(id, p, sl, sz, q);
  const IN = "2026-12-10T03:00:00.000Z";
  o("a", "web", "confirmed", "pending", 700, 0, IN); i("a", "Home Terrain", "short", "M", 2);
  o("b", "facebook", "pending", "pending", 350, 0, IN); i("b", "Home Terrain", "short", "M", 1); i("b", "Woven Stride", "long", "L", 1);
  o("c", "google_form", "slip_received", "pending", 100, 0, IN); i("c", "Woven Stride", "long", "L", 1);
  o("t", "web", "confirmed", "pending", 9999, 1, IN); i("t", "Home Terrain", "short", "XS", 50);
  o("x", "web", "cancelled", "cancelled", 500, 0, IN); i("x", "Home Terrain", "short", "S", 9);
  o("r", "web", "refunded", "pending", 400, 0, IN); i("r", "Home Terrain", "short", "S", 7);
  o("p", "web", "confirmed", "pending", 300, 0, "2026-12-01T03:00:00.000Z"); i("p", "Home Terrain", "short", "S", 1);
  const s = await orderStats({ ORDERS_DB: d1(sqlite) }, statsRange(7, NOW12));
  assert.equal(s.orders, 3); assert.equal(s.pieces, 5); assert.equal(s.baht, 1150); assert.equal(s.paidBaht, 700); assert.equal(s.unpaidBaht, 450);
  assert.equal(s.previousOrders, 1); assert.equal(s.previousBaht, 300);
  assert.deepEqual(s.channels, { web: 1, facebook: 1, old: 1 });
  assert.deepEqual(s.top.slice(0, 2), [{ product: "Home Terrain", sleeve: "short", size: "M", qty: 3 }, { product: "Woven Stride", sleeve: "long", size: "L", qty: 2 }]);
  assert.ok(!s.top.some((t) => t.size === "XS" || t.size === "S"));
});

test("button clicks and link tags: weighted counts, tags with visits, sign-ups and orders", async () => {
  const { clickStats, shapeClicks, clicksQuery, statsRange, _clearStatsCache } = await import("../src/site-stats.mjs");
  _clearStatsCache();
  const r = statsRange(7, Date.parse("2026-12-12T09:00:00Z"));
  assert.match(clicksQuery(r), /FROM norx_site_clicks/);
  assert.match(clicksQuery(r), /toDateTime\('2026-12-05 17:00:00'\)/);
  const shaped = shapeClicks([
    { k: "land", s: "fb-1212", n: "12" }, { k: "signup_open", s: "fb-1212", n: 5 }, { k: "signup_submit", s: "fb-1212", n: 3 },
    { k: "add", s: "", n: 7 }, { k: "order_submit", s: "qr-shirt", n: 1 }, { k: "land", s: "qr-shirt", n: 4 }]);
  assert.deepEqual(shaped.buttons[0], { key: "add", n: 7 });
  assert.equal(shaped.buttons.some((b) => b.key === "land"), false, "arrivals are not button clicks");
  assert.deepEqual(shaped.tags[0], { tag: "fb-1212", visits: 12, signup: 3, order: 0, clicks: 8 });
  assert.deepEqual(shaped.tags[1], { tag: "qr-shirt", visits: 4, signup: 0, order: 1, clicks: 1 });
  const env = { CF_ANALYTICS_TOKEN: "t", CF_ACCOUNT_ID: "0123456789abcdef0123456789abcdef" }; // preflight-allow
  let sent;
  const ok = await clickStats(env, r, { fetchImpl: async (url, init) => { sent = { url, init }; return Response.json({ data: [{ k: "chat", s: "", n: 2 }] }); }, now: 1 });
  assert.match(sent.url, /accounts\/0123456789abcdef0123456789abcdef\/analytics_engine\/sql$/); // preflight-allow
  assert.equal(sent.init.headers.Authorization, "Bearer t");
  assert.deepEqual(ok.buttons, [{ key: "chat", n: 2 }]);
  _clearStatsCache();
  const empty = await clickStats(env, r, { fetchImpl: async () => new Response("unknown table norx_site_clicks", { status: 422 }), now: 1 });
  assert.deepEqual(empty, { connected: true, empty: true });
  assert.deepEqual(await clickStats({}, r), { connected: false });
});
