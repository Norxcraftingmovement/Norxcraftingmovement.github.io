import test from "node:test";
import assert from "node:assert/strict";
import * as svc from "../src/orders-service.mjs";
import * as core from "../src/orders-core.mjs";
import worker from "../src/orders-admin-worker.mjs";
import { setupV1, orderInput, call, NOW, T0, DAY } from "./helpers/orders-env.mjs";
// Packed (25 Dec 2026, แมน: "เพิ่มสถานะแพ็กแล้ว"). Same synthetic setup as orders-workflow.test.mjs. All data is SYNTHETIC.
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


async function received() { const s = await twoLots(); await svc.receiveCounted(s.env, "adm", { lines: plan((await svc.receivePool(s.env, false)).lines, { M: 3, L: 1 }) }); return s; }

test("packed: ticking the last piece saves it; the pack count drops, ship and pick-up still list it; undo puts it back; audited", async () => {
  const { env, ctx, sqlite, A, B, C } = await received();
  let p = await svc.packingList(env);
  assert.equal(p.packedReady, true);
  assert.deepEqual(p.orders.map((o) => [o.orderNo, o.packed]), [[A, false], [C, false], [B, false]]);
  assert.deepEqual(await svc.workflowCounts(env), { receive: 1, pack: 2, ship: 1, pickup: 1 });
  const r = await call(worker, env, ctx, "/api/admin/packing/packed", { method: "POST", body: { orderNos: [A, C], packed: true } });
  assert.deepEqual(await r.json(), { ok: true, changed: 2 });
  assert.ok(sqlite.prepare("SELECT packed_at FROM orders WHERE order_no=?").get(A).packed_at);
  assert.deepEqual(await svc.workflowCounts(env), { receive: 1, pack: 0, ship: 1, pickup: 1 }, "packed boxes are not counted again as work to pack");
  p = await svc.packingList(env);
  assert.deepEqual(p.orders.filter((o) => o.packed).map((o) => o.orderNo), [A, C]);
  const ship = await (await call(worker, env, ctx, "/api/admin/labels/orders?view=print&includeTest=0")).json();
  assert.deepEqual(ship.orders.map((o) => [o.orderNo, !!o.packedAt]), [[C, true]], "ship list still has it, marked packed");
  const pick = await (await call(worker, env, ctx, "/api/admin/orders?queue=pickup&includeTest=0")).json();
  assert.ok(pick.orders.find((o) => o.id === A).packedAt, "pick-up list still has it, marked packed");
  assert.deepEqual(await svc.setPacked(env, "adm", { orderNos: [A, C], packed: true }), { changed: 0 }, "a second tap changes nothing");
  assert.deepEqual(await svc.setPacked(env, "adm", { orderNos: [C], packed: false }), { changed: 1 });
  assert.equal(sqlite.prepare("SELECT packed_at FROM orders WHERE order_no=?").get(C).packed_at, null);
  assert.deepEqual(await svc.workflowCounts(env), { receive: 1, pack: 1, ship: 1, pickup: 1 });
  assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM audit_log WHERE action IN ('order.packed','order.unpacked')").get().n, 3);
  assert.equal(sqlite.prepare("SELECT fulfillment_status f FROM orders WHERE order_no=?").get(A).f, "ready_pickup", "packing never moves the order status");
});

test("packed: only boxes with goods in hand and not yet shipped; bad input refused; strangers and other sites refused", async () => {
  const { env, ctx, sqlite, B, C } = await received();
  assert.deepEqual(await svc.setPacked(env, "adm", { orderNos: [B], packed: true }), { changed: 0 }, "a short order can't be packed");
  const cId = sqlite.prepare("SELECT id FROM orders WHERE order_no=?").get(C).id;
  sqlite.prepare("INSERT INTO shipments(order_id,provider,tracking_no,shipped_at) VALUES (?,?,?,?)").run(cId, "Flash Express", "TH0000000001AA", new Date(NOW).toISOString());
  assert.deepEqual(await svc.setPacked(env, "adm", { orderNos: [C], packed: true }), { changed: 0 }, "a shipped box stays as it is");
  for (const bad of [{ orderNos: [], packed: true }, { orderNos: ["x"], packed: true }, { orderNos: [C], packed: "yes" }, { orderNos: Array(101).fill(C), packed: true }])
    await rejects(svc.setPacked(env, "adm", bad), /./);
  const stranger = { access: { aud: "aud", getIdentity: async () => ({ email: "someone@example.test" }) } };
  assert.equal((await call(worker, env, stranger, "/api/admin/packing/packed", { method: "POST", body: { orderNos: [C], packed: true } })).status, 403);
  const cross = await worker.fetch(new Request("https://orders.test/api/admin/packing/packed", { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://evil.test" }, body: "{}" }), env, ctx);
  assert.equal(cross.status, 403);
});

test("packed: before migration 0004 the pages work as before and the switch says it isn't ready", async () => {
  const { env, ctx, sqlite, A } = await received();
  sqlite.exec("ALTER TABLE orders DROP COLUMN packed_at");
  const p = await svc.packingList(env);
  assert.equal(p.packedReady, false); assert.ok(p.orders.every((o) => o.packed === false));
  assert.deepEqual(await svc.workflowCounts(env), { receive: 1, pack: 2, ship: 1, pickup: 1 });
  await rejects(svc.setPacked(env, "adm", { orderNos: [A], packed: true }), /ยังไม่ได้เพิ่มช่องแพ็กแล้ว/);
  const ship = await (await call(worker, env, ctx, "/api/admin/labels/orders?view=print&includeTest=0")).json();
  assert.ok(ship.orders.every((o) => !("packedAt" in o)));
  const pick = await (await call(worker, env, ctx, "/api/admin/orders?queue=pickup&includeTest=0")).json();
  assert.ok(pick.orders.every((o) => !("packedAt" in o)));
});

test("packing and receiving pages: one way to pack, one save to receive, plain words", async () => {
  const { readFileSync } = await import("node:fs");
  const pack = readFileSync(new URL("../admin-ui/packing.html", import.meta.url), "utf8"), packJs = readFileSync(new URL("../admin-ui/packing-app.mjs", import.meta.url), "utf8");
  const prod = readFileSync(new URL("../admin-ui/production.html", import.meta.url), "utf8"), recv = readFileSync(new URL("../admin-ui/receive-count.mjs", import.meta.url), "utf8");
  assert.match(pack, /รอแพ็ก/); assert.match(pack, /แพ็กแล้ว/); assert.doesNotMatch(pack, /หยิบเสื้อ|ยอดเสื้อ|pickSummary/);
  assert.match(packJs, /แพ็กครบตามใบ/); assert.match(packJs, /\/api\/admin\/packing\/packed/);
  assert.doesNotMatch(prod, /ตรวจก่อนบันทึก/); assert.match(recv, /"ครบ " \+ g\.waiting/);
  for (const [name, text] of [["packing.html", pack], ["packing-app.mjs", packJs], ["production.html", prod], ["receive-count.mjs", recv]]) {
    assert.doesNotMatch(text.replace(/\/\/.*$/gm, ""), /จัดส่ง|จัด/, name + " avoids จัด");
    assert.doesNotMatch(text, /[←→↗↓]/, name + " has no arrows");
  }
});
