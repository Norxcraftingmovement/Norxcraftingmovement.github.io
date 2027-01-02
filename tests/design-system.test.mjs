// [Claude] Design System V1 (แมน approved Mockup V1 and DS V1, 26 Dec 2026): shared sheet, approved page order and the
// defects Codex measured (cart bar over the button, shirt photo under the bar, circled digits as boxes, Community 2px
// sideways scroll, 26px link). Static checks only; the browser checks are in tests/dom/cart-empty.dom.mjs and the QA report.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const PAGES = ["index.html", "home-terrain/index.html", "woven-stride/index.html", "cart/index.html", "events/index.html", "community/index.html", "story/index.html", "help/index.html"];
const CSS = read("assets/editorial/norx-ds.css");
const ARROWS = /[→←↗↘↓↑➜➔⟶]/;

test("every public page and the run page template load the shared sheet after the button sheet", () => {
  for (const p of PAGES) {
    const s = read(p), a = s.indexOf("/assets/editorial/v9-buttons.css"), b = s.indexOf("/assets/editorial/norx-ds.css");
    assert.ok(a > 0 && b > a, p);
  }
  assert.match(read("src/event-page.mjs"), /v9-buttons\.css"><link rel="stylesheet" href="\/assets\/editorial\/norx-ds\.css">/);
});

test("tokens: the approved palette and the three repo fonts, no outside font service", () => {
  for (const v of ["--ink:#161512", "--paper:#EEEAE1", "--stone:#E3DED3", "--line:#C9C3B7", "--orange:#EB7947", "--muted-dark:#524F49", "--muted-light:#D2CEC5"]) assert.ok(CSS.includes(v), v);
  assert.match(CSS, /--font-sans:Arimo,"Noto Sans Thai",Arial,sans-serif/);
  assert.match(CSS, /--font-mono:Cousine,"Noto Sans Thai",monospace/);
  assert.doesNotMatch(CSS, /fonts\.googleapis|@import|url\(https?:/);
  assert.doesNotMatch(CSS, ARROWS);
});

test("Thai type roles never get negative or wide tracking", () => {
  for (const role of [".ds-h-th", ".ds-title-th", "#clubs .club-card h3", "#clubs .club-name"]) {
    const rule = CSS.slice(CSS.indexOf(role + "{")).split("}")[0];
    assert.ok(rule.length > role.length, role);
    assert.match(rule, /letter-spacing:normal/, role);
  }
});

test("circled digits (drawn as empty boxes in Chromium) are gone from the shop pages", () => {
  for (const p of ["home-terrain/index.html", "woven-stride/index.html", "cart/index.html", "shop.js"]) assert.doesNotMatch(read(p), /[①②③④⑤]/, p);
  assert.match(read("cart/index.html"), /<span class="ds-n">1<\/span>เสื้อในตะกร้า/);
});

test("no back links on the shirt pages and the cart (แมน 25 Dec: no back buttons)", () => {
  for (const p of ["home-terrain/index.html", "woven-stride/index.html", "cart/index.html"]) assert.doesNotMatch(read(p), /กลับหน้ารวมทุกรุ่น|class="back"/, p);
});

test("shirt pages: label, name, price, photo, actions, preorder facts, in that order; nothing typed in from the catalog", () => {
  for (const [p, id] of [["home-terrain/index.html", "drop03"], ["woven-stride/index.html", "drop02"]]) {
    const s = read(p), hero = s.slice(s.indexOf('<section class="hero">'), s.indexOf("</section>", s.indexOf('<section class="hero">')));
    const at = (x) => { const i = hero.indexOf(x); assert.ok(i >= 0, p + " " + x); return i; };
    const order = [at('class="ds-label"'), at("<h1>"), at('class="ds-price-line"'), at("<figure>"), at('class="hero-actions"'), at('class="ds-round"'), at('class="notice"')];
    assert.deepEqual(order, [...order].sort((a, b) => a - b), p);
    assert.match(hero, new RegExp('<span data-price="' + id + '">—</span>'), "price comes from the catalog");
    assert.match(hero, new RegExp('<span data-size-range="' + id + '">'), "size range comes from the catalog");
    assert.match(hero, /<p class="pill" data-open-badge>/);
    for (const t of ["tOpen", "tClose", "tDue"]) assert.match(hero, new RegExp('id="' + t + '"'), t);
    assert.match(s, /<body [^>]*data-ds="product"/);
    assert.match(s, /<a href="\.\.\/cart\/" data-internal data-bar-go>ไปชำระเงิน<\/a>/);
    assert.doesNotMatch(hero, ARROWS);
  }
});

test("cart: an empty state with both shirts, the way to all shirts and the delivery line; prices and shipping from the catalog", () => {
  const s = read("cart/index.html");
  const box = s.slice(s.indexOf('<section class="ds-empty'), s.indexOf("</section>", s.indexOf('<section class="ds-empty')));
  assert.match(box, /id="cartEmpty"[^>]* hidden>/, "hidden until the catalog says the cart is empty");
  assert.match(box, /<h1 id="cartEmptyH" tabindex="-1">ตะกร้ายังว่างอยู่<\/h1>/);
  for (const href of ["/home-terrain/", "/woven-stride/", "/#shop", "/help/"]) assert.ok(box.includes('href="' + href + '"'), href);
  assert.match(box, /data-price-from="drop03"><\/p>/); assert.match(box, /data-price-from="drop02"><\/p>/);
  assert.match(box, /<p data-ship-note><\/p>/);
  assert.doesNotMatch(box, /\d+ บาท/, "no typed-in price or shipping");
  assert.match(s, /<section class="hub-hero" id="cartHead">/);
  assert.match(s, /<a class="btn alt" href="\/#shop" data-internal>\+ เลือกเสื้อเพิ่ม<\/a>/);
  const shop = read("shop.js");
  assert.match(shop, /box\.hidden=!empty;for\(const id of \['cartHead','order'\]\)/);
  assert.match(shop, /\$\('mobileBar'\)\.hidden=empty\|\|saved/, "no checkout bar over an empty cart");
});

test("homepage (Mockup V1): one row of shortcuts, a club strip headed by a count link, no organiser words", () => {
  const s = read("index.html");
  // 1 Jan 2027 (homepage flow): the shortcut row became Start here, four ways in named like the menu.
  assert.doesNotMatch(s, /<nav class="jump"/);
  assert.deepEqual([...s.matchAll(/<span class="hf-k">([^<]+)<\/span>/g)].map((m) => m[1]), ["Running Routes", "Race Calendar", "Shop", "Journal"]); // Routes took Community's row (2 Jan 2027)
  // C2 (26 Dec 2026): numbered header line, then the heading with the count (filled from the run list) and the link.
  assert.match(s, /<div class="ds-folio" aria-hidden="true"><span>\(01\)&#160;&#160;Local Run Clubs<\/span><span>NORX · <span class="ds-yr">2026<\/span><\/span><\/div><div class="clubs-top"><h2 id="clubs-h" class="c2-h">นัดวิ่ง <span class="clubs-n ac"><\/span>จากคลับในเชียงราย<\/h2><a class="clubs-all ds-link" href="\/events\/#others" data-internal>ดูนัดวิ่งทั้งหมด<\/a><\/div>/);
  assert.doesNotMatch(s.slice(s.indexOf('<section id="clubs"'), s.indexOf("</section>", s.indexOf('<section id="clubs"'))), /จัดโดย|ดูนัดจากรันคลับ/);
  assert.match(s, /<a class="fn-send ds-link" href="\/events\/\?send=1#send-run" data-internal>/, "nothing on at all: way to send a run");
  // Case B only after a good answer: an unloadable list keeps the full message.
  assert.match(CSS, /\.pair:has\(#next\.is-empty:not\(\[data-events\]\)\):has\(#clubs:not\(\[hidden\]\)\) #clubs\{order:-1/);
  assert.match(CSS, /#next \.row>#next-h\{color:var\(--ink\)!important/, "a NORX run without a picture: dark name on Paper");
});

test("Community: the gallery edge matches the 18px page edge on phones; the next-run link is 44px tall", () => {
  assert.match(CSS, /body\[data-ds=community\] \.run-gallery:not\(\.n1\)\{margin-inline:-18px;padding-inline:18px/);
  assert.match(read("community/community.css"), /\.community\{padding:38px 18px 44px\}/, "page edge is still 18px");
  assert.match(CSS, /body\[data-ds=community\] \.next-link\{display:inline-flex!important;align-items:center;min-height:var\(--tap\)/);
  assert.match(read("community/index.html"), /<body class="v9-skin" data-ds="community">/);
});

// ---------- Codex QA round 1 (26 Dec 2026, candidate 596c41a) ----------
import { renderHome, pairOrderHtml, markUnavailable } from "../src/home-next-run.mjs";
import { clubsFirst, pairOrder } from "../events/event-view.mjs";

test("P2-01: outline (.alt) buttons keep their own colours; only solid buttons turn orange", () => {
  const rule = CSS.split("\n").find((l) => l.includes("background:var(--orange);border-color:var(--orange);color:var(--ink)"));
  assert.ok(rule, "orange solid rule present");
  for (const sel of rule.slice(0, rule.indexOf("{")).split(",")) {
    if (/\.btn/.test(sel)) assert.match(sel, /:not\(\.alt\)/, sel.trim());
  }
  assert.doesNotMatch(CSS, /\.btn\.alt\{[^}]*color:var\(--ink\)/);
});

test("P2-02: a round list that can't be loaded is not a closed round", () => {
  const js = read("shop.js");
  assert.match(js, /function unavailable\(\)\{document\.body\.classList\.add\('shop-down'\)/);
  assert.match(js, /\.catch\(err=>\{unavailable\(\);/);
  assert.doesNotMatch(js, /closed\('โหลดข้อมูลรอบพรีออเดอร์ไม่ได้/, "no 'closed' wording on a load error");
  assert.match(js, /document\.body\.classList\.remove\('shop-down'\);start\(d\)/, "a retry that loads clears the state");
  assert.match(CSS, /body\.shop-down #order \.steps,body\.shop-down #orderForm/);
  for (const p of PAGES) assert.doesNotMatch(read(p), /shop\.js\?v=7/, p + " cache key bumped");
});

test("P2-03: Community grey text uses Muted Dark (#524F49, 7.0:1 on Paper), not #7A756B (3.81:1)", () => {
  const css = read("assets/editorial/v9-community.css");
  assert.doesNotMatch(css, /#7A756B/i);
  assert.match(css, /\.community \.mono\{color:#524F49\}/);
});

const HOME = read("index.html");
const club = (slug, date) => ({ slug, url: "https://www.facebook.com/x", showUntil: date + "T23:59:59+07:00", content: { type: "other", title: "วิ่งเช้า " + slug, organizer: "คลับสมมติ", date, startTime: "06:30", distanceKm: 5, place: "สวนสมมติ", area: "เชียงราย" } });
const norx = { slug: "norx-run", url: "/events/norx-run/", poster: null, cover: null, startsAt: "2027-01-12T06:30:00+07:00", showUntil: "2027-01-12T23:59:59+07:00",
  registration: { open: true, full: false, signedUp: 0 }, content: { type: "practice", title: "นัดซ้อมสมมติ", kind: "road", date: "2027-01-12", meetTime: "06:00", startTime: "06:30", distanceKm: 8, place: "จุดนัดสมมติ", area: "เชียงราย", fee: 0, mapUrl: "" } };
const NOW = Date.parse("2027-01-05T09:00:00+07:00");
const order = (h) => h.indexOf('<section id="clubs"') < h.indexOf('<section id="next"') ? "clubs" : "next";

test("P3-01: homepage reading order matches the screen in every case (SSR)", () => {
  assert.equal(order(renderHome(HOME, [club("a", "2027-01-10")], NOW, null)), "clubs", "B: no NORX run, club runs");
  assert.equal(order(renderHome(HOME, [norx, club("a", "2027-01-10")], NOW, null)), "next", "A: NORX run and club runs");
  assert.equal(order(renderHome(HOME, [], NOW, null)), "next", "C: nothing");
  assert.equal(order(markUnavailable(renderHome(HOME, [], NOW, null))), "next", "D: list unreadable");
  assert.equal(order(renderHome(HOME, [club("a", "2027-01-10")], NOW, "none")), "next", "?show=none");
  const b = renderHome(HOME, [club("a", "2027-01-10")], NOW, null);
  assert.equal(pairOrderHtml(b), b, "running it twice changes nothing");
  assert.doesNotMatch(HOME, /tabindex="[1-9]/, "no positive tabindex");
});

test("P3-01: the browser helper uses the same rule (stale or unavailable lists keep Next Run first)", () => {
  assert.equal(clubsFirst("fn sec is-empty", false, true), true);
  assert.equal(clubsFirst("fn sec is-empty", true, true), false, "data-events mark");
  assert.equal(clubsFirst("fn sec", false, true), false, "NORX run on");
  assert.equal(clubsFirst("fn sec is-empty", false, false), false, "no club strip");
  assert.equal(typeof pairOrder, "function");
  assert.match(read("events/events-live.mjs"), /\npairOrder\(document\);\n/);
});

test("P3-02: the shirt bar also stays out of the way while the shirt photo is on screen", () => {
  assert.match(read("shop.js"), /targets=\[document\.querySelector\('\.hero figure'\),document\.querySelector\('\.hero-actions'\),\$\('order'\)\]/);
});

test("P3-03: below 260px wide the header buttons fit; height and look stay", () => {
  const m = CSS.match(/@media \(max-width:259\.98px\)\{([\s\S]*?)\n\}/);
  assert.ok(m, "narrow header block");
  assert.doesNotMatch(m[1], /height|min-height|background|backdrop|font-size/, "only spacing changes");
});

test("one year style: ค.ศ. on the club date block and in the shop's dates (แมน, 26 Dec 2026)", async () => {
  const { dateParts } = await import("../events/event-view.mjs");
  assert.deepEqual(dateParts("2026-12-27"), ["อาทิตย์", "27", "ธ.ค. 2026"]);
  const js = read("shop.js");
  assert.match(js, /toLocaleDateString\('th-TH-u-ca-gregory'/);
  assert.doesNotMatch(js, /toLocaleDateString\('th-TH',/);
  assert.equal(new Date("2026-12-27T16:59:00Z").toLocaleDateString("th-TH-u-ca-gregory", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "numeric" }), "27 ธ.ค. 2026");
});

test("one year style: the payment panel's deadline is in ค.ศ. too (แมน, 26 Dec 2026); amounts untouched", () => {
  const js = read("assets/pay-panel.js");
  assert.match(js, /var when = function \(s\) \{ var d = new Date\(s\); return d\.toLocaleDateString\('th-TH-u-ca-gregory',/);
  assert.doesNotMatch(js, /toLocaleDateString\('th-TH',/);
  assert.match(js, /var baht = function \(n\) \{ return Number\(n\)\.toLocaleString\('th-TH'\) \+ ' บาท'; \};/, "money format unchanged");
  for (const p of ["cart/index.html", "pay/index.html"]) assert.match(read(p), /\/assets\/pay-panel\.js\?v=2"/, p + " cache key");
});

// [Claude] Codex QA P3-3 (28 Dec 2026): the design doc names the home sections in the order the page shows them.
test("home section numbers match the page and the design doc", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const doc = readFileSync(new URL("../docs/DESIGN-SYSTEM.md", import.meta.url), "utf8");
  // 1 Jan 2027 (homepage flow, แมน "ใช้ทั้งชุด"): preorder steps moved to /help/, Field Notes to /community/.
  assert.ok(html.indexOf("(01)&#160;&#160;Local Run Clubs") > 0, "(01) clubs stays");
  assert.ok(!html.includes("(02)&#160;&#160;Preorder") && !html.includes("(03)&#160;&#160;Field Notes"), "no (02)/(03) left on the homepage");
  assert.match(doc, /Local Run Clubs \(01\)\. Since 1 Jan 2027/);
});
