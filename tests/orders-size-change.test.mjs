import test from "node:test";
import assert from "node:assert/strict";
import * as svc from "../src/orders-service.mjs";
import * as core from "../src/orders-core.mjs";
import worker from "../src/orders-admin-worker.mjs";
import { setupV1, orderInput, call, NOW, T0, DAY } from "./helpers/orders-env.mjs";

// Change a line's size from the admin (แมน, 24 Dec 2026) + the overview's open-round counts. All data is SYNTHETIC.
const S = core.STATUS;
const rejects = (p, re) => assert.rejects(p, (e) => e instanceof core.UserError && re.test(e.message));
const M = (qty, size = "M") => ({ product: "drop03", fit: "boxy", sleeve: "short", size, qty });
const lines = (sqlite, no) => sqlite.prepare("SELECT i.id, i.size, i.qty, i.line_total_baht t FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.order_no=? ORDER BY i.size").all(no).map((r) => ({ ...r }));
const total = (sqlite, no) => sqlite.prepare("SELECT subtotal_baht s, total_baht t FROM orders WHERE order_no=?").get(no);
async function paid(s, items, expectedTotal, now = NOW) {
  const o = await svc.submitOrder(s.env, orderInput({ items, expectedTotal }), { now });
  await svc.changeStatus(s.env, "adm", { orderNo: o.id, from: S.PENDING, to: S.PAID, amount: expectedTotal, now });
  return o.id;
}

test("size change: whole line through the admin route, total unchanged, audited and shown on the order card", async () => {
  const s = await setupV1(), no = await paid(s, [M(1)], 490), before = total(s.sqlite, no), [line] = lines(s.sqlite, no);
  const res = await call(worker, s.env, s.ctx, "/api/admin/orders/" + no + "/items/size", { method: "POST", body: { itemId: line.id, from: "M", to: "L" } });
  assert.equal(res.status, 200);
  assert.deepEqual(lines(s.sqlite, no).map((l) => [l.size, l.qty, l.t]), [["L", 1, 490]]);
  assert.deepEqual(total(s.sqlite, no), before);
  const audit = s.sqlite.prepare("SELECT action, entity, entity_id, before, after FROM audit_log WHERE action=?").get(svc.SIZE_EDIT_ACTION);
  assert.equal(audit.entity_id, no);
  assert.equal(JSON.parse(audit.before).size, "M"); assert.equal(JSON.parse(audit.after).size, "L");
  const o = (await svc.listOrders(s.env, {})).find((x) => x.id === no);
  assert.deepEqual(o.sizeEdits.map((e) => [e.from, e.to, e.qty]), [["M", "L", 1]]);
  assert.ok(o.items[0].sizes.includes("XL") && o.items[0].itemId > 0);
});

test("size change: part of a line splits it; into a size already on the order merges the lines", async () => {
  const s = await setupV1(), no = await paid(s, [M(2), M(1, "L")], 1470);
  const m = lines(s.sqlite, no).find((l) => l.size === "M");
  await svc.changeItemSize(s.env, "adm", { orderNo: no, itemId: m.id, from: "M", to: "XL", qty: 1 });
  assert.deepEqual(lines(s.sqlite, no).map((l) => [l.size, l.qty]), [["L", 1], ["M", 1], ["XL", 1]]);
  const m2 = lines(s.sqlite, no).find((l) => l.size === "M");
  await svc.changeItemSize(s.env, "adm", { orderNo: no, itemId: m2.id, from: "M", to: "L" });
  assert.deepEqual(lines(s.sqlite, no).map((l) => [l.size, l.qty, l.t]), [["L", 2, 980], ["XL", 1, 490]]);
  assert.equal(total(s.sqlite, no).s, 1470);
});

test("size change: refused when stale, not offered, out of range, cancelled, or the round went to the factory", async () => {
  const s = await setupV1(), no = await paid(s, [M(2)], 980), [line] = lines(s.sqlite, no);
  await rejects(svc.changeItemSize(s.env, "adm", { orderNo: no, itemId: line.id, from: "L", to: "XL" }), /โหลดหน้าใหม่/);
  await rejects(svc.changeItemSize(s.env, "adm", { orderNo: no, itemId: line.id, from: "M", to: "9XL" }), /ไม่มีไซต์/);
  await rejects(svc.changeItemSize(s.env, "adm", { orderNo: no, itemId: line.id, from: "M", to: "M" }), /ไม่ซ้ำ/);
  await rejects(svc.changeItemSize(s.env, "adm", { orderNo: no, itemId: line.id, from: "M", to: "L", qty: 3 }), /1 ถึง 2/);
  const other = await paid(s, [M(1)], 490), [otherLine] = lines(s.sqlite, other);
  await rejects(svc.changeItemSize(s.env, "adm", { orderNo: no, itemId: otherLine.id, from: "M", to: "L" }), /ไม่พบรายการ/);
  await svc.closeRound(s.env, "adm", "ROUND-001"); await svc.sendToShop(s.env, "adm", "ROUND-001", 3, T0 + 8 * DAY);
  await rejects(svc.changeItemSize(s.env, "adm", { orderNo: no, itemId: line.id, from: "M", to: "L" }), /ส่งยอดให้โรงงานแล้ว/);
  assert.deepEqual(lines(s.sqlite, no).map((l) => [l.size, l.qty]), [["M", 2]]);
  assert.deepEqual((await svc.listOrders(s.env, {})).find((x) => x.id === no).items[0].sizes, []);
  const s2 = await setupV1(), c = await svc.submitOrder(s2.env, orderInput({ items: [M(1)], expectedTotal: 490 }), { now: NOW });
  await svc.changeStatus(s2.env, "adm", { orderNo: c.id, from: S.PENDING, to: S.CANCEL, now: NOW });
  await rejects(svc.changeItemSize(s2.env, "adm", { orderNo: c.id, itemId: lines(s2.sqlite, c.id)[0].id, from: "M", to: "L" }), /ยกเลิกแล้ว/);
});

test("size change: a write that loses the race changes nothing", async () => {
  const s = await setupV1(), no = await paid(s, [M(1)], 490), [line] = lines(s.sqlite, no);
  s.hooks.onStatement = (sql) => { if (sql.startsWith("UPDATE orders SET updated_at")) { s.hooks.onStatement = null; s.sqlite.prepare("UPDATE orders SET updated_at='2099-01-01T00:00:00.000Z' WHERE order_no=?").run(no); } };
  await rejects(svc.changeItemSize(s.env, "adm", { orderNo: no, itemId: line.id, from: "M", to: "L" }), /เพิ่งมีการเปลี่ยนแปลง/);
  assert.deepEqual(lines(s.sqlite, no).map((l) => l.size), ["M"]);
  assert.equal(s.sqlite.prepare("SELECT COUNT(*) n FROM audit_log WHERE action=?").get(svc.SIZE_EDIT_ACTION).n, 0);
});

test("size change route: owner only and same origin", async () => {
  const s = await setupV1(), no = await paid(s, [M(1)], 490), [line] = lines(s.sqlite, no);
  const bad = await call(worker, s.env, s.ctx, "/api/admin/orders/" + no + "/items/size", { method: "POST", body: { itemId: line.id, from: "M", to: "L" }, headers: { Origin: "https://evil.test" } });
  assert.notEqual(bad.status, 200);
  const anon = await call(worker, s.env, { access: { aud: "aud", getIdentity: async () => ({ email: "someone@example.test" }) } }, "/api/admin/orders/" + no + "/items/size", { method: "POST", body: { itemId: line.id, from: "M", to: "L" } });
  assert.notEqual(anon.status, 200);
  assert.deepEqual(lines(s.sqlite, no).map((l) => l.size), ["M"]);
});

test("overview: a paid order in the round that is still taking orders is counted on top", async () => {
  const s = await setupV1();
  await paid(s, [M(2)], 980);
  await svc.submitOrder(s.env, orderInput({ items: [M(1)], expectedTotal: 490 }), { now: NOW + 1000 });
  const d = await svc.dashboard(s.env, { now: NOW + 2000 });
  assert.equal(d.round.code, "ROUND-001");
  assert.deepEqual(d.round.counts, { orders: 2, unpaid: 1, paid: 1, later: 0, pieces: 2 });
  assert.equal(d.work.production.length, 0); // still open: nothing to send to the factory yet
});
