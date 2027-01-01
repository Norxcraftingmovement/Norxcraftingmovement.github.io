// Print-only helper role (synthetic identities and data only).
import test from "node:test";
import assert from "node:assert/strict";
import worker, { ROUTE_TABLE } from "../src/orders-admin-worker.mjs";
import { verifiedOwner, verifiedPrintRole, printerDigests } from "../src/orders-access.mjs";
import { setup, call, origin } from "./helpers/orders-env.mjs";

const hash = async (e) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(e))), (b) => b.toString(16).padStart(2, "0")).join("");
const PRINT_AUD = "b".repeat(64);
const as = (email, aud) => ({ access: { aud, getIdentity: async () => ({ email }) } });
async function printSetup() {
  const c = await setup();
  Object.assign(c.env, { ORDERS_PRINT_ACCESS_AUD: PRINT_AUD, ORDERS_PRINTER_EMAIL_HASHES: await hash("helper@example.test") });
  c.helper = as("helper@example.test", PRINT_AUD);
  // TEST-0002 paid + ready; TEST-0003 paid, still at the factory; TEST-0001 unpaid; 0004/0005 are not shipping orders.
  c.sqlite.exec("UPDATE orders SET fulfillment_status='in_production' WHERE id=3");
  return c;
}
// One concrete path per route pattern, so every owner route is exercised (the table is read from the Worker itself).
const sample = (re) => re.source.replace(/^\^|\$$/g, "")
  .replace("((?:NORX|TEST)-[A-Za-z0-9-]{1,60})", "TEST-0002").replace("(ROUND-\\d{3,})", "ROUND-001")
  .replace("(open|close|cancel-unpaid|send-to-shop)", "open").replace("([a-f0-9]{32})", "0".repeat(32)).replace("([0-9a-f-]{36}\\.(?:jpg|png|webp))", [8, 4, 4, 4, 12].map((n) => "0".repeat(n)).join("-") + ".jpg")
  .replace("(idea-[a-z0-9]{10,32})", "idea-0000000000").replace("([a-z0-9][a-z0-9-]{1,59})", "test-club").replace("([a-zA-Z0-9_-]{1,100})", "test-article").replace("(publish|return|reject|hide|show)", "publish").replace("([A-Za-z0-9._-]+)", "style.css").replace(/\(\\d\{1,12\}\)|\\d\{1,12\}/g, "2").replace(/\\\/\?/g, "/").replace(/\\\//g, "/").replace(/\\\./g, ".");

test("role check: owner via either audience; helper only via the print audience; everything else fails closed", async () => {
  const H = await hash("owner@example.test"), P = await hash("helper@example.test");
  const env = { MEDIA_ADMIN_ENABLED: "1", MEDIA_ACCESS_AUD: "aud", MEDIA_ADMIN_EMAIL_HASH: H, ORDERS_PRINT_ACCESS_AUD: PRINT_AUD, ORDERS_PRINTER_EMAIL_HASHES: P };
  assert.deepEqual(await verifiedPrintRole(as("owner@example.test", "aud"), env), { role: "owner", actor: H });
  assert.deepEqual(await verifiedPrintRole(as("OWNER@example.test", PRINT_AUD), env), { role: "owner", actor: H });
  assert.deepEqual(await verifiedPrintRole(as("HELPER@example.test", PRINT_AUD), env), { role: "printer", actor: P });
  const denied = [
    [as("helper@example.test", "aud"), env], // helper through the owner app: never
    [as("stranger@example.test", PRINT_AUD), env], [as("helper@example.test", "x".repeat(64)), env],
    [as("helper@example.test", PRINT_AUD), { ...env, ORDERS_PRINTER_EMAIL_HASHES: undefined }],
    [as("helper@example.test", PRINT_AUD), { ...env, ORDERS_PRINTER_EMAIL_HASHES: P + ",not-a-hash" }], // any bad entry disables the list
    [as("helper@example.test", PRINT_AUD), { ...env, ORDERS_PRINT_ACCESS_AUD: "REPLACE_WITH_PRINT_ACCESS_AUD" }],
    [as("helper@example.test", "aud"), { ...env, ORDERS_PRINT_ACCESS_AUD: "aud" }], // print app must be a different app
    [as("helper@example.test", PRINT_AUD), { ...env, MEDIA_ADMIN_ENABLED: "0" }],
    [as("owner@example.test", PRINT_AUD), { ...env, ORDERS_PRINT_ACCESS_AUD: undefined }],
    [as("owner@example.test", "aud"), { ...env, MEDIA_ADMIN_EMAIL_HASH: "REPLACE_WITH_SHA256_OF_OWNER_EMAIL" }],
    [{}, env], [undefined, env], [{ access: { aud: PRINT_AUD, getIdentity: async () => { throw new Error("x"); } } }, env],
  ];
  for (const identity of [{ common_name: "x.access", type: "app" }, { type: "app", service_token_id: "t" }, { email: "" }, { email: ["helper@example.test"] }, { sub: "helper@example.test" }, {}])
    denied.push([{ access: { aud: PRINT_AUD, getIdentity: async () => identity } }, env]);
  for (const [ctx, e] of denied) assert.equal(await verifiedPrintRole(ctx, e), null, JSON.stringify(ctx?.access?.aud));
  // the owner-only check is unchanged: the helper never passes it, with any audience
  for (const aud of ["aud", PRINT_AUD]) assert.equal(await verifiedOwner(as("helper@example.test", aud), env), false);
  assert.deepEqual(printerDigests({ ...env, ORDERS_PRINTER_EMAIL_HASHES: [P, H].join(",") }), [P], "the owner digest is never a printer");
  assert.deepEqual(printerDigests({ ...env, ORDERS_PRINTER_EMAIL_HASHES: Array(6).fill(P).join(",") }), [], "at most five helpers");
});

test("helper is refused on EVERY owner route (pages, assets, read and write APIs) and nothing leaks", async () => {
  const { env, helper } = await printSetup();
  assert.ok(ROUTE_TABLE.owner.length >= 57, "route table read from the Worker");
  for (const [method, re] of ROUTE_TABLE.owner) {
    const path = sample(re); assert.ok(re.test(path), "sample matches " + re.source);
    for (const ctx of [helper, as("helper@example.test", "aud")]) {
      const r = await call(worker, env, ctx, path, { method, body: method === "GET" ? undefined : { ids: [2] } });
      assert.equal(r.status, 403, method + " " + path);
      const text = await r.text(); assert.ok(!/TEST-000|ทดสอบ/.test(text), "no data in the refusal: " + path);
    }
  }
  // the owner still reaches the same routes (sanity: the table and samples are real)
  const owner = await printSetup();
  assert.equal((await call(worker, owner.env, owner.ctx, "/api/admin/dashboard")).status, 200);
  assert.equal((await call(worker, owner.env, owner.ctx, "/admin/assets/style.css")).status, 200);
});

test("print routes: anonymous, strangers, wrong audience, cross-origin writes and other hosts are refused", async () => {
  const { env } = await printSetup();
  for (const [method, re] of ROUTE_TABLE.print) {
    const path = sample(re); assert.ok(re.test(path));
    for (const ctx of [{}, as("stranger@example.test", PRINT_AUD), as("helper@example.test", "aud"), as("owner@example.test", "wrong")]) {
      const r = await call(worker, env, ctx, path, { method, body: method === "GET" ? undefined : { ids: [2] } });
      assert.equal(r.status, 403, method + " " + path); assert.ok(!(await r.text()).includes("TEST-000"));
    }
  }
  const { helper } = await printSetup();
  const cross = await worker.fetch(new Request(origin + "/api/admin/print/printed", { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://evil.test" }, body: JSON.stringify({ ids: [2] }) }), env, helper);
  assert.equal(cross.status, 403); assert.equal((await cross.json()).error, "CROSS_ORIGIN");
  assert.equal((await worker.fetch(new Request("https://evil.test/admin/print/"), env, helper)).status, 404);
  assert.equal((await call(worker, env, helper, "/admin/print/", { method: "DELETE" })).status, 405);
  // feature off (no helper configured): helper refused, owner still uses the print page through the owner app
  const off = await setup();
  assert.equal((await call(worker, off.env, as("helper@example.test", PRINT_AUD), "/admin/print/")).status, 403);
  assert.equal((await call(worker, off.env, off.ctx, "/admin/print/")).status, 200);
});

test("helper page and assets: strict CSP, print-scoped asset paths, only the modules the page needs", async () => {
  const { env, helper } = await printSetup();
  const p = await call(worker, env, helper, "/admin/print/"); assert.equal(p.status, 200);
  const csp = p.headers.get("content-security-policy"); assert.match(csp, /script-src 'self'/); assert.ok(!/unsafe-inline|unsafe-eval/.test(csp));
  const html = await p.text();
  assert.ok(!/<script(?![^>]*src=)/.test(html) && !/\sstyle=/.test(html), "no inline script/style");
  assert.ok(!html.includes('"/admin/assets/') && html.includes("/admin/print/assets/theme.css") && html.includes("/admin/print/assets/print-app.mjs"));
  assert.ok(!/href="\/admin\/(orders|settings|production|products|website|shipping)/.test(html), "no links into owner pages");
  const css = await (await call(worker, env, helper, "/admin/print/assets/style.css")).text();
  assert.ok(css.includes("url(/admin/print/assets/sarabun-thai-400-normal.woff2)") && !css.includes("url(/admin/assets/"));
  const app = await call(worker, env, helper, "/admin/print/assets/print-app.mjs"); assert.equal(app.status, 200);
  const src = await app.text(); assert.ok(!/\/api\/admin\/(?!print\/)/.test(src), "the page calls only print APIs");
  for (const f of ["label-canvas.mjs", "label-layout.mjs", "pdf-writer.mjs", "png-meta.mjs", "common.mjs", "theme.css", "norx-logo.png", "sarabun-latin-700-normal.woff2"])
    assert.equal((await call(worker, env, helper, "/admin/print/assets/" + f)).status, 200, f);
  for (const f of ["settings-app.mjs", "orders-app.mjs", "shipping-app.mjs", "print.html", "nope.js", "..%2Fx"])
    assert.equal((await call(worker, env, helper, "/admin/print/assets/" + f)).status, 404, f);
});

test("data minimisation: helper sees only paid, unshipped, non-cancelled shipping orders and only label fields", async () => {
  const { env, sqlite, helper } = await printSetup();
  const list = (await (await call(worker, env, helper, "/api/admin/print/orders")).json()).orders;
  assert.deepEqual(list.map((o) => o.orderNo), ["TEST-0002", "TEST-0003"], "ready first; unpaid/pickup excluded");
  assert.deepEqual(Object.keys(list[0]).sort(), ["id", "isTest", "itemCount", "orderNo", "printedCount", "ready", "recipient"]);
  assert.deepEqual(list.map((o) => o.ready), [true, false]);
  const r = await (await call(worker, env, helper, "/api/admin/print/labels", { method: "POST", body: { ids: [2, 3, 1, 4, 999] } })).json();
  assert.deepEqual(r.labels.map((l) => l.orderNo), ["TEST-0002", "TEST-0003"]); assert.deepEqual(r.missing, [1, 4, 999]);
  assert.deepEqual(Object.keys(r.labels[0]).sort(), ["address", "id", "itemCount", "items", "orderNo", "phone", "postalCode", "recipient"]);
  assert.ok(r.labels[0].items.length > 0 && !("unit_price" in r.labels[0].items[0]) && !("priceBaht" in r.labels[0].items[0]));
  const all = JSON.stringify(r) + JSON.stringify(list);
  assert.ok(!/payment|amount|total|bank|tracking|provider|email|notes?\b/i.test(all.replace(/"sender":\{[^}]*\}/, "")), "no money, payment, tracking or contact extras");
  // shipped and cancelled orders drop out at once
  sqlite.exec("INSERT INTO shipments(order_id,shipped_at,provider,tracking_no) VALUES (2,'2026-12-02','Flash Express','TH0000000001') ON CONFLICT(order_id) DO UPDATE SET shipped_at=excluded.shipped_at");
  sqlite.exec("UPDATE orders SET fulfillment_status='cancelled' WHERE id=3");
  assert.deepEqual((await (await call(worker, env, helper, "/api/admin/print/orders")).json()).orders, []);
  assert.deepEqual((await (await call(worker, env, helper, "/api/admin/print/labels", { method: "POST", body: { ids: [2, 3] } })).json()).labels, []);
  // search and printed filters work inside the scope only
  const c2 = await printSetup();
  assert.deepEqual((await (await call(worker, c2.env, c2.helper, "/api/admin/print/orders?q=TEST-0003")).json()).orders.map((o) => o.orderNo), ["TEST-0003"]);
  assert.deepEqual((await (await call(worker, c2.env, c2.helper, "/api/admin/print/orders?q=TEST-0001")).json()).orders, []);
  assert.equal((await call(worker, c2.env, c2.helper, "/api/admin/print/labels", { method: "POST", body: { ids: [] } })).status, 400);
  assert.equal((await call(worker, c2.env, c2.helper, "/api/admin/print/labels", { method: "POST", body: { ids: Array.from({ length: 51 }, (_, i) => i + 1) } })).status, 400);
});

test("mark printed: only the reprint counter changes, all-or-nothing inside the scope, audit records WHO printed", async () => {
  const { env, sqlite, helper } = await printSetup();
  const P = await hash("helper@example.test");
  const statuses = () => JSON.stringify(sqlite.prepare("SELECT id,payment_status,fulfillment_status,updated_at FROM orders ORDER BY id").all());
  const before = statuses(), paymentsBefore = sqlite.prepare("SELECT COUNT(*) n FROM payments").get().n;
  const bad = await call(worker, env, helper, "/api/admin/print/printed", { method: "POST", body: { ids: [2, 1] } });
  assert.equal(bad.status, 400); assert.equal((await bad.json()).error, "OUT_OF_SCOPE");
  assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM shipments WHERE label_printed_count>0").get().n, 0, "nothing written on refusal");
  const ok = await call(worker, env, helper, "/api/admin/print/printed", { method: "POST", body: { ids: [2, 3] } });
  assert.equal(ok.status, 200); assert.equal((await ok.json()).marked, 2);
  await call(worker, env, helper, "/api/admin/print/printed", { method: "POST", body: { ids: [2] } });
  assert.deepEqual(sqlite.prepare("SELECT order_id,label_printed_count c,shipped_at FROM shipments ORDER BY order_id").all().map((r) => [r.order_id, r.c, r.shipped_at]), [[2, 2, null], [3, 1, null]]);
  assert.equal(statuses(), before, "no order/payment status change"); assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM payments").get().n, paymentsBefore);
  const audit = sqlite.prepare("SELECT actor_hash,action,entity_id FROM audit_log WHERE action='label.printed' ORDER BY id").all();
  assert.deepEqual(audit.map((a) => [a.actor_hash, a.entity_id]), [[P, "2,3"], [P, "2"]]);
  const printed = (await (await call(worker, env, helper, "/api/admin/print/orders?printed=1")).json()).orders;
  assert.deepEqual(printed.map((o) => [o.orderNo, o.printedCount]), [["TEST-0002", 2], ["TEST-0003", 1]]);
  assert.deepEqual((await (await call(worker, env, helper, "/api/admin/print/orders?printed=0")).json()).orders, []);
});

test("owner uses the same print page; owner routes keep owner-only behaviour with the print audience refused", async () => {
  const { env, ctx } = await printSetup();
  const ownerViaPrintApp = as("owner@example.test", PRINT_AUD);
  for (const c of [ctx, ownerViaPrintApp]) assert.equal((await call(worker, env, c, "/api/admin/print/orders")).status, 200);
  const ok = await call(worker, env, ownerViaPrintApp, "/api/admin/print/printed", { method: "POST", body: { ids: [2] } });
  assert.equal(ok.status, 200);
  // owner pages stay bound to the owner Access app exactly as before
  assert.equal((await call(worker, env, ownerViaPrintApp, "/api/admin/dashboard")).status, 403);
  assert.equal((await call(worker, env, ctx, "/api/admin/dashboard")).status, 200);
});

test("label print CSS never adds a trailing blank page", async () => {
  const { readFile } = await import("node:fs/promises");
  const css = await readFile(new URL("../admin-ui/style.css", import.meta.url), "utf8");
  assert.match(css, /\.print-page:last-child\{break-after:auto\}/);
  assert.doesNotMatch(css, /@page a[456]|page:a[456]/); // named pages made Chrome's print dialog add a blank sheet
  const js = await readFile(new URL("../admin-ui/label-canvas.mjs", import.meta.url), "utf8");
  assert.match(js, /replaceSync\(`@page\{size:/);
  assert.match(js, /addEventListener\("afterprint"/);
  assert.doesNotMatch(js, /\}, 1000\);/); // no short timer that empties the page while mobile Chrome builds the preview
  // each label image stays a hair shorter than its sheet so rounding cannot spill onto an extra page
  for (const [cls, h] of [["a6", 148], ["a5", 210], ["a4", 297]]) {
    const rule = css.slice(css.indexOf(`.print-page.${cls}{`)).split("}")[0];
    const height = Number(/height:([0-9.]+)mm/.exec(rule)?.[1]);
    assert.ok(height > 0 && height < h, cls);
  }
});
