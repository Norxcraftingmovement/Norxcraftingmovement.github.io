// [Claude] Design System V1 (26 Dec 2026): runs the real shop.js on the cart and shirt pages in jsdom with a synthetic
// catalog (no network, no order is sent anywhere). Covers Codex's cart finding (the checkout bar sat over "+ เลือกเสื้อเพิ่ม"
// on an empty cart) and the new shirt-page bar. Not part of `node --test tests/*.test.mjs` (it needs jsdom). Run:
//   JSDOM_DIR=/path/with/node_modules/jsdom NORX_WEB_FIXTURE=<web checkout> node --test tests/dom/cart-empty.dom.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const web = resolve(process.env.NORX_WEB_FIXTURE || new URL("../..", import.meta.url).pathname);
const { JSDOM, VirtualConsole } = createRequire(resolve(process.env.JSDOM_DIR || ".", "x.js"))("jsdom");
const PROD = "https://norxcraftingmovement.com";
const ROUND = { id: "R5", name: "รอบที่ 5", opensAt: "2026-12-20T00:00:00+07:00", closesAt: "2099-12-27T23:59:00+07:00", paymentDue: "2099-12-28T10:00:00+07:00",
  shipping: 50, deliveries: ["city", "ship"], readyText: "พร้อมส่งตามรอบ", eventName: "" };
const CONFIG = { ok: true, testOnly: false, rolling: true, serverNow: Date.now(), bank: { name: "ธนาคารทดสอบ", account: "000-0-00000-0", holder: "บัญชีทดสอบ" },
  products: [{ id: "drop03", name: "Home Terrain", short: "Home Terrain", fit: "boxy", sizes: ["XS", "S", "M", "L", "XL", "2XL"], prices: { short: 490, long: 590 } },
    { id: "drop02", name: "Woven Stride", short: "Woven Stride", fit: "regular", sizes: ["XXS", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "6XL"], prices: { short: 490, long: 590 } }],
  round: ROUND, nextRound: null };
const opened = [];
test.after(() => { for (const w of opened) w.close(); });
const ITEM = { product: "drop03", fit: "boxy", sleeve: "short", size: "M", qty: 1 };

// Load a page, put a cart in localStorage, then run shop.js (inline scripts first, as the browser does).
async function open(path, file, items, posts = [], api = { down: false }) {
  const html = readFileSync(resolve(web, file), "utf8").replace(/<script src="[^"]*(bot-check|pay-panel|v9-|norx-overlay)[^"]*"[^>]*><\/script>/g, "").replace(/<script src="[^"]*shop\.js[^"]*"><\/script>/, "");
  const dom = new JSDOM(html, { url: PROD + path, runScripts: "dangerously", virtualConsole: new VirtualConsole(), pretendToBeVisual: true });
  const w = dom.window; opened.push(w);
  w.localStorage.setItem("norx-cart-v2", JSON.stringify({ roundId: "R5", items }));
  w.fetch = async (url, opt) => {
    if (opt && opt.method === "POST") { posts.push(JSON.parse(opt.body)); const o = JSON.parse(opt.body).order;
      return { json: async () => ({ ok: true, id: "T-0001", name: o.name, items: o.items, total: o.expectedTotal, paymentDue: ROUND.paymentDue }) }; }
    if (api.down) return { json: async () => ({ ok: false, error: "unavailable" }) };
    return { json: async () => JSON.parse(JSON.stringify(CONFIG)) };
  };
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.eval(readFileSync(resolve(web, "shop.js"), "utf8"));
  await new Promise((r) => setTimeout(r, 30));
  return w;
}
const shown = (el) => { for (let n = el; n && n.nodeType === 1; n = n.parentElement) if (n.hidden) return false; return true; };

test("empty cart: the empty state shows, the form and the checkout bar do not", async () => {
  const w = await open("/cart/", "cart/index.html", []);
  const $ = (id) => w.document.getElementById(id);
  assert.ok(shown($("cartEmpty")), "empty state shown");
  assert.equal($("order").hidden, true); assert.equal($("cartHead").hidden, true);
  assert.equal($("mobileBar").hidden, true, "no bar over an empty cart (Codex: .mobile-summary took the tap)");
  assert.equal(w.document.querySelector('[data-price-from="drop03"]').textContent, "เริ่มต้น 490 บาท");
  assert.equal(w.document.querySelector('[data-size-range="drop02"]').textContent, "XXS–6XL");
  assert.equal(w.document.querySelector("[data-ship-note]").textContent, "ค่าส่ง 50 บาท ต่อออเดอร์ · นัดรับในเมืองเชียงรายไม่มีค่าส่ง");
  assert.doesNotMatch(w.document.querySelector("#cartEmpty").textContent, /(^|[^0-9,])0 บาท/, "no 0-baht total");
});

test("cart with a shirt: the form and bar show; removing the last shirt brings the empty state back and moves focus to it", async () => {
  const w = await open("/cart/", "cart/index.html", [ITEM]);
  const $ = (id) => w.document.getElementById(id);
  assert.equal($("cartEmpty").hidden, true); assert.equal($("order").hidden, false); assert.equal($("mobileBar").hidden, false);
  assert.equal($("subtotal").textContent, "490 บาท");
  const del = [...w.document.querySelectorAll("#cartItems button.link-btn")].find((b) => b.textContent === "ลบ");
  del.focus(); del.click();
  assert.equal($("cartEmpty").hidden, false); assert.equal($("order").hidden, true); assert.equal($("mobileBar").hidden, true);
  assert.equal(w.document.activeElement, $("cartEmptyH"), "focus lands on the empty-state heading, not the page top");
  assert.deepEqual(JSON.parse(w.localStorage.getItem("norx-cart-v2")).items, []);
});

test("after an order is saved the payment box stays; the empty state does not cover it", async () => {
  const posts = [];
  const w = await open("/cart/", "cart/index.html", [ITEM], posts);
  const d = w.document, $ = (id) => d.getElementById(id);
  $("customerName").value = "ทดสอบ สมมติ"; $("phone").value = "0800000000";
  d.querySelector('input[name="delivery"][value="city"]').checked = true;
  for (const id of ["preorder", "sizing", "privacy"]) $(id).checked = true;
  $("orderForm").dispatchEvent(new w.Event("submit", { cancelable: true }));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(posts.length, 1, "one synthetic POST to the stubbed fetch");
  assert.equal($("payment").hidden, false); assert.equal($("cartEmpty").hidden, true); assert.equal($("order").hidden, false);
  assert.equal($("mobileBar").hidden, true);
});

test("shirt page bar: asks to pick a size while nothing is picked, then goes to the cart", async () => {
  const w = await open("/home-terrain/", "home-terrain/index.html", []);
  const a = w.document.querySelector("[data-bar-go]");
  assert.equal(a.textContent, "เลือกไซส์และจำนวน"); assert.equal(a.getAttribute("href"), "#order");
  assert.equal(w.document.querySelector('[data-size-range="drop03"]').textContent, "XS–2XL");
  assert.equal(w.document.querySelector('[data-price="drop03"]').textContent, "แขนสั้น 490 บาท · แขนยาว 590 บาท");
  w.document.querySelector('button[aria-label="เพิ่ม แขนสั้น ไซส์ M"]').click();
  assert.equal(a.textContent, "ไปชำระเงิน"); assert.equal(a.getAttribute("href"), "../cart/");
  assert.equal(w.document.getElementById("mobileCount").textContent, "ตะกร้า 1 ตัว");
});

// Codex QA round 1 (P2-02, 26 Dec 2026): /__fx?orders=down showed the checkout steps and "ปิดรับพรีออเดอร์" next to the
// load error. A list that can't be loaded is its own state: no steps, no form, a retry and a way back; the cart stays.
const visible = (w, el) => !!el && shown(el) && w.getComputedStyle(el).display !== "none";
for (const [label, items] of [["empty cart", []], ["cart with a shirt", [ITEM]]]) {
  test("round list down (" + label + "): no checkout steps, a retry and a way back; the saved cart stays; a good retry recovers", async () => {
    const api = { down: true };
    const w = await open("/cart/", "cart/index.html", items, [], api);
    const d = w.document, $ = (id) => d.getElementById(id);
    assert.ok(d.body.classList.contains("shop-down"));
    assert.doesNotMatch(d.querySelector("[data-open-badge]").textContent, /ปิดรับ/, "not called closed");
    assert.match($("availability").textContent, /โหลดข้อมูลรอบพรีออเดอร์ไม่ได้/);
    if (items.length) assert.match($("availability").textContent, /ยังอยู่ในตะกร้า/);
    const retry = [...$("availability").querySelectorAll("button")].find((b) => b.textContent === "ลองอีกครั้ง");
    const back = [...$("availability").querySelectorAll("a")].find((a) => a.textContent === "กลับหน้าร้าน");
    assert.ok(retry && back, "retry and back to shop");
    assert.equal(back.getAttribute("href"), "/#shop");
    assert.equal($("mobileBar").hidden, true, "no checkout bar");
    assert.equal($("orderFields").disabled, true);
    assert.deepEqual(JSON.parse(w.localStorage.getItem("norx-cart-v2")).items, items, "saved cart untouched");
    // the sheet hides the steps and the form while the list is down
    const css = readFileSync(resolve(web, "assets/editorial/norx-ds.css"), "utf8");
    assert.match(css, /body\.shop-down #order \.steps,body\.shop-down #orderForm,body\.shop-down #order \.order-layout,body\.shop-down #cartEmpty\{display:none!important\}/);
    // recovery
    api.down = false; retry.click();
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(d.body.classList.contains("shop-down"), false, "state cleared after a good answer");
    assert.equal($("availability").hidden, true);
    if (items.length) { assert.equal($("subtotal").textContent, "490 บาท"); assert.equal($("mobileBar").hidden, false); assert.equal($("orderFields").disabled, false); }
    else { assert.equal($("cartEmpty").hidden, false, "empty state after recovery"); assert.equal($("mobileBar").hidden, true); }
  });
}

test("round list down on a shirt page: retry shown, not 'closed'; the bar stays hidden", async () => {
  const w = await open("/home-terrain/", "home-terrain/index.html", [], [], { down: true });
  const d = w.document, $ = (id) => d.getElementById(id);
  assert.ok(d.body.classList.contains("shop-down"));
  for (const b of d.querySelectorAll("[data-open-badge]")) assert.doesNotMatch(b.textContent, /ปิดรับ/);
  assert.ok([...$("availability").querySelectorAll("button")].some((b) => b.textContent === "ลองอีกครั้ง"));
  assert.equal($("mobileBar").hidden, true);
});
