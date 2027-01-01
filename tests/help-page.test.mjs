import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("help page: static, script-free, keeps the order rules from the cart page", () => {
  const html = read("help/index.html");
  // [Claude] the only script allowed is the shared v9 header fade (no network calls); nothing that loads the shop or calls the API
  const header = '<script src="/assets/editorial/v9-header.js" defer></script>';
  assert.equal(html.split(header).length - 1, 1, "help page should use the shared v9 header script once");
  // [Claude] cart count: a tiny script that only reads the saved cart in this browser (no network)
  const count = '<script src="/assets/editorial/cart-count.js" defer></script>';
  assert.equal(html.split(count).length - 1, 1, "help page should load the cart-count script once");
  // [Claude] 28 Dec 2026 (Codex QA P2-4): the shared menu script, so Escape closes the menu and focus stays inside it, like every other page (no network)
  const menu = '<script src="/assets/editorial/v9-menu.js" defer></script>';
  assert.equal(html.split(menu).length - 1, 1, "help page should load the shared menu script once");
  assert.doesNotMatch(read("assets/editorial/v9-menu.js"), /fetch\(|XMLHttpRequest|sendBeacon|\/api\/|import\(/, "menu script must not call the network");
  assert.doesNotMatch(html.replace(header, "").replace(count, "").replace(menu, ""), /<script/i, "help page must not load other scripts or call the API");
  assert.doesNotMatch(read("assets/editorial/cart-count.js"), /fetch\(|XMLHttpRequest|sendBeacon|\/api\/|import\(/, "cart-count script must not call the network");
  assert.match(html, /data-cart-count/, "help page header should show the cart count");
  assert.doesNotMatch(html, /src="[^"]*shop\.js|NORX_API|fetch\(/, "help page must not load the shop or call the API");
  assert.doesNotMatch(read("assets/editorial/v9-header.js"), /fetch\(|XMLHttpRequest|sendBeacon|\/api\//, "header script must not call the network");
  // [Claude] Codex QA round 2 P3-01: the header never loads the click counter on the help page, even from a tagged link
  assert.match(read("assets/editorial/v9-header.js"), /getAttribute\('data-ds'\)==='help'\)return;/, "header script should skip the click counter on help");
  assert.match(html, /<body[^>]*data-ds="help"/);
  assert.match(html, /<meta name="viewport"/);
  // the same rules the cart asks the customer to accept
  for (const rule of ["ส่ง ชื่อที่ใช้สั่งซื้อพร้อมสลิป", "หลังเวลานี้ออเดอร์ถูกยกเลิก", "ไม่รับเปลี่ยนหรือคืนสินค้า", "จัดส่งคิดค่าส่งครั้งเดียวต่อออเดอร์", "เห็นข้อมูลเฉพาะทีม NORX และผู้ให้บริการขนส่ง"])
    assert.ok(html.replace(/<[^>]*>/g, "").includes(rule), "missing rule: " + rule);
  // no bank account or payee details on a static page (those come from live settings)
  assert.doesNotMatch(html, /\d{3}-\d-\d{5}-\d|พร้อมเพย์|PromptPay/);
  for (const href of ["../cart/", "../home-terrain/", "../woven-stride/"]) assert.ok(html.includes('href="' + href + '"'), "missing link " + href);
});

test("help page: linked from the homepage and included in both storefront builds", () => {
  const home = read("index.html");
  // v9 editorial home: how-to-order section, menu and footer all link the help page
  assert.match(home, /<a class="(arrow|ds-link)[^"]*" href="\/help\/" data-internal/);
  assert.match(home, /<a href="\/help\/" data-internal>วิธีสั่งซื้อ<\/a>/);
  assert.match(read("scripts/build-cloudflare.mjs"), /'help'/);
});
