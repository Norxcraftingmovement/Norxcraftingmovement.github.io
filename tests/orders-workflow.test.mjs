import test from "node:test";
import assert from "node:assert/strict";
import * as svc from "../src/orders-service.mjs";
import * as core from "../src/orders-core.mjs";
import worker from "../src/orders-admin-worker.mjs";
import { setupV1, orderInput, call, NOW, T0, DAY } from "./helpers/orders-env.mjs";
// Receive by count across lots → packing list → shipping tabs. All data is SYNTHETIC.
const S = core.STATUS, ADDR = "ทดสอบ นามสมมติ 99 ถนนสมมติ ตำบลทดสอบ อำเภอทดสอบ จังหวัดทดสอบ 57000";
const rejects = (p, re) => assert.rejects(p, (e) => e instanceof core.UserError && re.test(e.message));
const st = (sqlite, id) => ({ ...sqlite.prepare("SELECT fulfillment_status f FROM orders WHERE order_no=?").get(id) }).f;
const M = (qty, size = "M") => ({ product: "drop03", fit: "boxy", sleeve: "short", size, qty });
// Lot 1: A (city, M×2) then C (ship, M×1). Lot 2: B (ship, M×1 + L×1). Both lots sent to the shop, nothing marked produced.
async function twoLots() {
  const s = await setupV1();
  const pay = async (input, now, amount) => { const o = await svc.submitOrder(s.env, orderInput(input), { now }); await svc.changeStatus(s.env, "adm", { orderNo: o.id, from: S.PENDING, to: S.PAID, amount, now }); return o.id; };
  const A = await pay({ items: [M(2)], expectedTotal: 980 }, NOW, 980);
  const C = await pay({ items: [M(1)], delivery: "ship", address: ADDR, phone: "080-000-0001", expectedTotal: 540 }, NOW + 1000, 540);
  const B = await pay({ roundId: "ROUND-002", items: [M(1), M(1, "L")], delivery: "ship", address: ADDR, phone: "080-000-0002", expectedTotal: 1040 }, T0 + 8 * DAY, 1040);
  await svc.closeRound(s.env, "adm", "ROUND-001"); await svc.sendToShop(s.env, "adm", "ROUND-001", 3, T0 + 8 * DAY);
  await svc.closeRound(s.env, "adm", "ROUND-002"); await svc.sendToShop(s.env, "adm", "ROUND-002", 2, T0 + 15 * DAY);
  return { ...s, A, B, C };
}
const plan = (pool, counts) => { // what the page does: oldest lot and earliest order first
  const add = new Map();
  for (const [size, n0] of Object.entries(counts)) { let n = n0; for (const l of pool.filter((x) => x.size === size)) { const take = Math.min(n, l.qty - l.received); if (take > 0) { add.set(l.id, take); n -= take; } } }
  return [...add].map(([id, n]) => ({ id, expected: pool.find((l) => l.id === id).received, add: n }));
};

test("receive by count: one pool across lots, oldest lot first; complete orders move to ship/pickup; stale and over-receipts refused; audited", async () => {
  const { env, sqlite, A, B, C } = await twoLots();
  const { lines } = await svc.receivePool(env, false);
  assert.deepEqual(lines.map((l) => [l.orderNo, l.round, l.size, l.qty, l.received, l.status]),
    [[A, "ROUND-001", "M", 2, 0, "batched"], [C, "ROUND-001", "M", 1, 0, "batched"], [B, "ROUND-002", "L", 1, 0, "batched"], [B, "ROUND-002", "M", 1, 0, "batched"]],
    "lines still at the shop are included: goods in hand mean the shop finished them");
  assert.deepEqual(await svc.workflowCounts(env), { receive: 5, pack: 0, ship: 0, pickup: 0 });
  const first = plan(lines, { M: 3, L: 1 });
  assert.deepEqual(await svc.receiveCounted(env, "adm", { lines: first, now: NOW }), { pieces: 4, ready: 2 });
  assert.equal(st(sqlite, A), "ready_pickup"); assert.equal(st(sqlite, C), "ready_ship"); assert.equal(st(sqlite, B), "in_production");
  assert.deepEqual(sqlite.prepare("SELECT size,received_qty r,production_status s FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.order_no=? ORDER BY size").all(B).map((r) => ({ ...r })),
    [{ size: "L", r: 1, s: "received" }, { size: "M", r: 0, s: "batched" }]);
  await rejects(svc.receiveCounted(env, "adm", { lines: first, now: NOW }), /เปลี่ยนไปแล้ว/);
  const left = (await svc.receivePool(env, false)).lines;
  assert.deepEqual(left.map((l) => [l.orderNo, l.size]), [[B, "M"]]);
  await rejects(svc.receiveCounted(env, "adm", { lines: [{ id: left[0].id, expected: 0, add: 2 }] }), /เปลี่ยนไปแล้ว/);
  await rejects(svc.receiveCounted(env, "adm", { lines: [] }), /ตรวจจำนวน/);
  await rejects(svc.receiveCounted(env, "adm", { lines: [{ id: left[0].id, expected: 0, add: 0 }] }), /ตรวจจำนวน/);
  assert.deepEqual(await svc.workflowCounts(env), { receive: 1, pack: 2, ship: 1, pickup: 1 });
  assert.deepEqual(await svc.receiveCounted(env, "adm", { lines: [{ id: left[0].id, expected: 0, add: 1 }] }), { pieces: 1, ready: 1 });
  assert.equal(st(sqlite, B), "ready_ship");
  assert.deepEqual((await svc.receivePool(env, false)).lines, []);
  assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM audit_log WHERE action='production.counted_receipt'").get().n, 2);
  // The per-lot production view agrees with what was received by count.
  const sum = await svc.productionSummary(env, {});
  assert.deepEqual([sum.totals.status.batched, sum.totals.status.produced, sum.totals.status.received], [0, 0, 5]);
});

test("receive by count: a partly received line stays 'produced' with its count, and the per-lot receipt picks it up", async () => {
  const { env, sqlite, A } = await twoLots();
  const [a] = (await svc.receivePool(env, false)).lines;
  await svc.receiveCounted(env, "adm", { lines: [{ id: a.id, expected: 0, add: 1 }] });
  assert.deepEqual({ ...sqlite.prepare("SELECT received_qty r,production_status s FROM order_items WHERE id=?").get(a.id) }, { r: 1, s: "produced" });
  const lot = (await svc.receiptLines(env, "ROUND-001", false)).lines.find((l) => l.id === a.id);
  assert.equal(lot.received, 1, "the lot dialog shows the piece already counted");
  assert.equal(st(sqlite, A), "in_production");
});

test("packing list: orders with goods in hand, grouped data for the sheet, short orders flagged, nothing shipped", async () => {
  const { env, sqlite, A, B, C } = await twoLots();
  await svc.receiveCounted(env, "adm", { lines: plan((await svc.receivePool(env, false)).lines, { M: 3, L: 1 }) });
  const { orders } = await svc.packingList(env);
  assert.deepEqual(orders.map((o) => [o.orderNo, o.delivery, o.ready, o.missing]), [[A, "city", true, 0], [C, "ship", true, 0], [B, "ship", false, 1]]);
  const b = orders.find((o) => o.orderNo === B);
  assert.deepEqual(b.items.map((i) => [i.size, i.qty, i.received]), [["L", 1, 1], ["M", 1, 0]]);
  assert.equal(orders.find((o) => o.orderNo === A).recipientKey, null, "pickup orders carry no address key");
  assert.ok(orders.find((o) => o.orderNo === C).recipientKey);
  const cId = sqlite.prepare("SELECT id FROM orders WHERE order_no=?").get(C).id;
  sqlite.prepare("INSERT INTO shipments(order_id,provider,tracking_no,shipped_at) VALUES (?,?,?,?) ON CONFLICT(order_id) DO UPDATE SET provider=excluded.provider,tracking_no=excluded.tracking_no,shipped_at=excluded.shipped_at").run(cId, "Flash Express", "TH0000000001AA", new Date(NOW).toISOString());
  assert.ok(!(await svc.packingList(env)).orders.some((o) => o.orderNo === C), "shipped orders leave the packing list");
});

test("shipping tabs: print / send / shipped / not ready, with counts; old list and overview link unchanged", async () => {
  const { env, ctx, sqlite, B, C } = await twoLots();
  const get = async (q) => (await call(worker, env, ctx, "/api/admin/labels/orders?" + q)).json();
  let r = await get("view=print&includeTest=0");
  assert.deepEqual(r.orders, []); assert.deepEqual(r.counts, { toPrint: 0, toSend: 0, shipped: 0, notready: 2 });
  await svc.receiveCounted(env, "adm", { lines: plan((await svc.receivePool(env, false)).lines, { M: 3, L: 1 }) });
  r = await get("view=print&includeTest=0"); assert.deepEqual(r.orders.map((o) => o.orderNo), [C]);
  assert.deepEqual((await get("view=notready")).orders.map((o) => o.orderNo), [B]);
  assert.deepEqual((await get("queue=ready&includeTest=0")).orders.map((o) => o.orderNo), [C], "overview link = ready to ship");
  assert.equal((await get("")).orders.length, 2, "no view: every shipping order, as before");
  const cId = sqlite.prepare("SELECT id FROM orders WHERE order_no=?").get(C).id;
  // A tracking number written by hand (no print mark) is past printing.
  sqlite.prepare("INSERT INTO shipments(order_id,provider,tracking_no) VALUES (?,?,?) ON CONFLICT(order_id) DO UPDATE SET tracking_no=excluded.tracking_no").run(cId, "Flash Express", "TH0000000001AA");
  r = await get("view=send"); assert.deepEqual(r.orders.map((o) => o.orderNo), [C]); assert.deepEqual(r.counts, { toPrint: 0, toSend: 1, shipped: 0, notready: 1 });
  sqlite.prepare("UPDATE shipments SET shipped_at=? WHERE order_id=?").run(new Date(NOW).toISOString(), cId);
  r = await get("view=shipped"); assert.deepEqual(r.orders.map((o) => o.orderNo), [C]); assert.deepEqual(r.counts, { toPrint: 0, toSend: 0, shipped: 1, notready: 1 });
  assert.deepEqual((await get("view=send")).orders, []);
});

test("workflow routes: owner only, writes need same origin, packing page served", async () => {
  const { env, ctx } = await twoLots();
  const stranger = { access: { aud: "aud", getIdentity: async () => ({ email: "someone@example.test" }) } };
  for (const path of ["/api/admin/receive/pool", "/api/admin/packing", "/api/admin/workflow/counts", "/admin/packing/", "/admin/pickup/"])
    assert.equal((await call(worker, env, stranger, path)).status, 403, path);
  assert.equal((await call(worker, env, stranger, "/api/admin/receive/counted", { method: "POST", body: { lines: [] } })).status, 403);
  const cross = await worker.fetch(new Request("https://orders.test/api/admin/receive/counted", { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://evil.test" }, body: "{}" }), env, ctx);
  assert.equal(cross.status, 403);
  const page = await call(worker, env, ctx, "/admin/packing/");
  assert.equal(page.status, 200); const html = await page.text();
  assert.match(html, /<h1>แพ็ก<\/h1>/); assert.match(html, /aria-current="page"/);
  const pick = await call(worker, env, ctx, "/admin/pickup/");
  assert.equal(pick.status, 200); const pickHtml = await pick.text();
  assert.match(pickHtml, /<h1>นัดรับ<\/h1>/); assert.match(pickHtml, /pickup-app\.mjs/);
  assert.equal((await call(worker, env, ctx, "/admin/assets/pickup-app.mjs")).status, 200);
  const pool = await (await call(worker, env, ctx, "/api/admin/receive/pool")).json();
  assert.equal(pool.lines.length, 4);
  const saved = await (await call(worker, env, ctx, "/api/admin/receive/counted", { method: "POST", body: { lines: [{ id: pool.lines[0].id, expected: 0, add: 2 }] } })).json();
  assert.deepEqual(saved, { ok: true, pieces: 2, ready: 1 });
  const bad = await call(worker, env, ctx, "/api/admin/receive/counted", { method: "POST", body: { lines: [{ id: pool.lines[0].id, expected: 0, add: 2 }] } });
  assert.equal(bad.status, 400); assert.match((await bad.json()).message, /เปลี่ยนไปแล้ว/);
  assert.deepEqual(await (await call(worker, env, ctx, "/api/admin/workflow/counts")).json(), { ok: true, receive: 3, pack: 1, ship: 0, pickup: 1 });
});
