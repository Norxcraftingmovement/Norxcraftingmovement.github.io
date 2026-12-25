import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/orders-admin-worker.mjs";
import { setup, call } from "./helpers/orders-env.mjs";

// The Home Screen "ย้อนกลับ" button was taken out on 25 Dec 2026 (แมน: "เอาปุ่มย้อนกลับออก ไม่เข้า").
// The print page fix that shipped with it stays: common.mjs imports back-close.mjs, so the print surface must serve it.
test("print page can load its shared script (common.mjs imports back-close.mjs)", async () => {
  const c = await setup();
  assert.equal((await call(worker, c.env, c.ctx, "/admin/print/assets/back-close.mjs")).status, 200);
});
