// [Claude] 1 Jan 2027. Tap test for articles in /admin/inbox/ (run tests/ui/inbox-serve.mjs with ART=1; needs a Chromium). Not part of node --test.
import chromium from "/home/user/tools/node_modules/@sparticuz/chromium/build/index.js";
import { chromium as pw } from "/home/user/tools/node_modules/playwright-core/index.mjs";
const PORT = process.argv[2], [w, h, tag] = [+process.argv[3], +process.argv[4], process.argv[5]];
const U = "http://127.0.0.1:" + PORT;
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL " + tag + " " + m); } };
const b = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args });
const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: w < 800, isMobile: w < 800 });
const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => { if (m.type() === "error" && !/status of (400|404|422)/.test(m.text())) errs.push(m.text()); });
const tap = (loc) => (w < 800 ? loc.tap() : loc.click());
const noOverflow = async (m) => ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no sideways scroll " + m);
const small = async () => p.evaluate(() => [...document.querySelectorAll(".ib-card.art button, #arts button, #arts a.btn, #arts-chips button, #arts-link a, .ji-tabs a")].filter((e) => e.offsetParent)
  .map((e) => e.getBoundingClientRect()).filter((r) => r.height < 44 || r.width < 44).length);
await p.goto(U + "/admin/inbox/"); await p.waitForSelector(".ib-card");
const chip = (t) => p.locator("#chips button", { hasText: t });
ok(!(await chip("บทความ").isDisabled()), "article chip enabled");
ok(/บทความ/.test(await p.textContent("#summary")), "summary counts articles: " + await p.textContent("#summary"));
await tap(chip("บทความ"));
const cards = p.locator(".ib-card.art");
ok((await cards.count()) === 2, "two article drafts: " + await cards.count());
ok((await chip("บทความ").getAttribute("aria-pressed")) === "true", "article chip pressed");
ok(await p.locator("#arts-link").isVisible() && (await p.locator("#arts").count()) === 0, "inbox links to บทความบนเว็บ instead of listing them (1 Jan 2027)");
const cold = cards.filter({ hasText: "ตอนวิ่งไม่หนาว" }), flask = cards.filter({ hasText: "ขวดน้ำ" });
ok(/บทความใหม่/.test(await cold.locator(".ib-tags").textContent()) && /ความปลอดภัย/.test(await cold.locator(".ib-tags").textContent()), "new + safety tags");
ok(/ฉบับแก้/.test(await flask.locator(".ib-tags").textContent()), "revision tag");
ok(/เพิ่มเรื่องการล้างถุงน้ำ/.test(await flask.textContent()), "earlier fix shown");
ok((await cold.locator(".ib-warn").count()) === 1, "no-cover warning");
ok(/แหล่งที่มา 2 แหล่ง/.test(await cold.textContent()), "source count");
ok((await small()) === 0, "44px targets " + await small());
await noOverflow("articles");
await p.screenshot({ path: "/home/user/shots/ia-" + tag + "-1.png", fullPage: true });
// read the whole article
const read = cold.locator("button.ib-read");
ok((await read.getAttribute("aria-expanded")) === "false", "read closed");
await tap(read);
ok((await read.getAttribute("aria-expanded")) === "true" && await cold.locator(".ib-art").isVisible(), "read opens");
ok((await cold.locator(".ib-art-h").count()) === 4 && (await cold.locator(".ib-art-sum li").count()) === 4, "sections and summary");
ok(!/utm_source/.test(await cold.locator(".ib-art").innerHTML()), "no tracking in links");
await noOverflow("reading");
await tap(read); ok(!(await cold.locator(".ib-art").isVisible()), "read closes");
// แก้ก่อน: empty note is refused, cancel brings the buttons back, a note sends it back
await tap(cold.locator("button", { hasText: "แก้ก่อน" }));
ok(await cold.locator("textarea").isVisible(), "note box opens");
ok(await p.evaluate(() => document.activeElement?.tagName === "TEXTAREA"), "note box focused");
await tap(cold.locator("button", { hasText: "ส่งให้นักเขียน" }));
ok(/พิมพ์สิ่งที่อยากให้แก้ก่อน/.test(await cold.locator("[role=alert]").textContent()), "empty note refused");
await tap(cold.locator("button", { hasText: "ยกเลิก" }));
ok(await cold.locator("button", { hasText: "แสดงบนเว็บ" }).isVisible(), "cancel restores buttons");
await tap(cold.locator("button", { hasText: "แก้ก่อน" }));
await cold.locator("textarea").fill("เพิ่มเรื่องถุงมือ");
await tap(cold.locator("button", { hasText: "ส่งให้นักเขียน" }));
await p.waitForFunction(() => ![...document.querySelectorAll(".ib-card.art")].some((c) => /ตอนวิ่งไม่หนาว/.test(c.textContent)) || /ส่งกลับ/.test(document.body.textContent));
await p.waitForTimeout(600);
ok(/ส่งกลับให้นักเขียนแก้แล้ว/.test(await p.textContent("body")), "returned notice");
// ไม่ใช้: confirm step, cancel keeps it, then reject
await tap(flask.locator("button", { hasText: "ไม่ใช้" }));
ok(/ไม่ใช้บทความนี้ใช่ไหม/.test(await flask.textContent()), "reject asks");
await tap(flask.locator("button", { hasText: "ยกเลิก" }));
ok(await flask.locator("button", { hasText: "แสดงบนเว็บ" }).isVisible(), "reject cancel");
// publish the revision
await tap(flask.locator("button", { hasText: "แสดงบนเว็บ" }));
await p.waitForTimeout(800);
ok((await p.locator(".ib-card.art").count()) === 0, "no drafts left");
await tap(chip("งานแข่ง")); ok(await p.locator("#arts-link").isHidden(), "link hidden on race chip");
await tap(chip("บทความ"));
// บทความบนเว็บ is its own page now (แมน "แยก ควรแยก", 1 Jan 2027 18:39)
await tap(p.locator("#arts-link a", { hasText: "บทความบนเว็บ" }));
await p.waitForURL(/\/admin\/inbox\/articles\/$/); await p.waitForSelector("#arts .ib-mrow");
ok((await p.locator("#arts .ib-mrow", { hasText: "บนเว็บ" }).count()) === 2, "two on the website");
ok((await p.locator("#arts .ib-mrow", { hasText: "รอนักเขียนแก้" }).count()) === 1, "returned shows in the list");
ok((await p.locator("#arts-chips button").allTextContents()).join("|") === "ทั้งหมด 3|บนเว็บ 2|รอนักเขียนแก้ 1", "status chips " + (await p.locator("#arts-chips button").allTextContents()).join("|"));
await tap(p.locator("#arts-chips button", { hasText: "รอนักเขียนแก้" }));
ok((await p.locator("#arts .ib-mrow").count()) === 1 && (await p.locator("#arts-chips button[aria-pressed=true]").textContent()) === "รอนักเขียนแก้ 1", "filter to returned");
await tap(p.locator("#arts-chips button", { hasText: "ทั้งหมด" }));
ok((await p.locator(".ji-tabs a[aria-current=page]").textContent()) === "บทความบนเว็บ", "tab marks this page");
ok((await p.locator("nav.desktop-nav a[aria-current=page], details.mobile-nav nav a[aria-current=page]").first().textContent()) === "บทความ", "menu marks บทความ");
await p.screenshot({ path: "/home/user/shots/ia-" + tag + "-2.png", fullPage: true });
// take one off and put it back
const live = p.locator("#arts .ib-mrow", { hasText: "ขวดน้ำ" });
ok((await live.locator("a.btn", { hasText: "เปิดหน้าเว็บ" }).getAttribute("href")) === "/journal/flask-vs-bladder/", "web link");
await tap(live.locator("button", { hasText: "เอาออกจากเว็บ" }));
ok(/เอาบทความนี้ออกจากเว็บใช่ไหม/.test(await live.textContent()), "hide asks");
await tap(live.locator("button", { hasText: "ยกเลิก" }));
ok(await live.locator("button", { hasText: "เอาออกจากเว็บ" }).isVisible(), "hide cancel");
await tap(live.locator("button", { hasText: "เอาออกจากเว็บ" })); await tap(live.locator("button", { hasText: "เอาออก" }).first());
await p.waitForTimeout(800);
const off = p.locator("#arts .ib-mrow", { hasText: "ขวดน้ำ" });
ok(/เอาออกแล้ว/.test(await off.textContent()), "hidden state");
await tap(off.locator("button", { hasText: "ขึ้นเว็บอีกครั้ง" })); await p.waitForTimeout(800);
ok(/บนเว็บ/.test(await p.locator("#arts .ib-mrow", { hasText: "ขวดน้ำ" }).textContent()), "shown again");
ok((await small()) === 0, "44px targets after " + await small());
await noOverflow("end");
// old links to the list on รอตรวจ land on the new page
await p.goto(U + "/admin/inbox/?type=article#arts"); await p.waitForURL(/\/admin\/inbox\/articles\/$/);
ok((await p.locator("h1").textContent()) === "บทความบนเว็บ", "old #arts link goes to the new page");
ok(errs.length === 0, "no JS errors: " + errs.join(" | "));
await b.close();
console.log(fails ? tag + " fails " + fails : tag + " ALL OK");
process.exit(fails ? 1 : 0);
