import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("help page: static, script-free, keeps the order rules from the cart page", () => {
  const html = read("help/index.html");
  assert.doesNotMatch(html, /<script/i, "help page must not load scripts or call the API");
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
  assert.match(home, /<a class="arrow" href="\/help\/" data-internal/);
  assert.match(home, /<a href="\/help\/" data-internal>วิธีสั่งซื้อ<\/a>/);
  assert.match(read("scripts/build-cloudflare.mjs"), /'help'/);
});
