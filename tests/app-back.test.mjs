import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import worker from "../src/orders-admin-worker.mjs";
import { setup, call } from "./helpers/orders-env.mjs";

// 19 Dec 2026 (แมน): opened from a Home Screen icon there is no browser Back, so every admin page gets "ย้อนกลับ".
const SRC = readFileSync(new URL("../admin-ui/back-close.mjs", import.meta.url), "utf8");
function page({ standalone, path = "/admin/orders/", referrer = "https://orders.test/admin/", length = 3, header = "admin-shell", ciBack = false }) {
  const kids = [], header$ = { prepend: (b) => kids.unshift(b) };
  const ctx = {
    navigator: { standalone }, matchMedia: () => ({ matches: false }), history: { length, back() { ctx.wentBack = true; } },
    location: { pathname: path, hostname: "orders.test", origin: "https://orders.test", search: "", href: "" }, URL, URLSearchParams, sessionStorage: { getItem: () => null, setItem() {} },
    document: { readyState: "complete", referrer, addEventListener() {}, getElementById: (id) => (id === "ci-back" && ciBack ? {} : null),
      querySelector: (sel) => (sel === "header." + header ? header$ : sel === ".app-back" ? kids.find((k) => k.className === "app-back") || null : null),
      createElement: () => { const l = {}; return { addEventListener: (k, f) => { l[k] = f; }, click: () => l.click(), type: "", className: "", textContent: "" }; } },
    addEventListener() {},
  };
  vm.createContext(ctx); vm.runInContext(SRC, ctx);
  return { ctx, kids };
}
test("Home Screen app: one ย้อนกลับ at the start of the top bar; it goes back", () => {
  const p = page({ standalone: true });
  assert.equal(p.kids.length, 1); assert.equal(p.kids[0].textContent, "ย้อนกลับ");
  p.kids[0].click(); assert.equal(p.ctx.wentBack, true);
});
test("in the browser (not from the icon) nothing is added", () => { assert.equal(page({ standalone: false }).kids.length, 0); });
test("nothing to go back to: goes to the overview; on the overview itself no button", () => {
  const p = page({ standalone: true, referrer: "", length: 1 });
  p.kids[0].click(); assert.equal(p.ctx.location.href, "/admin/");
  assert.equal(page({ standalone: true, referrer: "", length: 1, path: "/admin/" }).kids.length, 0);
});
test("print page gets it too; the check-in desk keeps its own back link only", () => {
  assert.equal(page({ standalone: true, header: "print-top", path: "/admin/print/" }).kids.length, 1);
  assert.equal(page({ standalone: true, ciBack: true }).kids.length, 0);
});
test("print page can load its shared script (common.mjs imports back-close.mjs)", async () => {
  const c = await setup();
  assert.equal((await call(worker, c.env, c.ctx, "/admin/print/assets/back-close.mjs")).status, 200);
});
