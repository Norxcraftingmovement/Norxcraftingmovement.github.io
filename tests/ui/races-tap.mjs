import chromium from "/home/user/tools/node_modules/@sparticuz/chromium/build/index.js";
import { chromium as pw } from "/home/user/tools/node_modules/playwright-core/index.mjs";
const PORT = process.argv[2], [w, h, tag] = [+process.argv[3], +process.argv[4], process.argv[5]];
const U = "http://127.0.0.1:" + PORT;
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL " + tag + " " + m); } };
const b = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args });
const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: w < 800, isMobile: w < 800 });
const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => { if (m.type() === "error" && !/404|Failed to load resource/.test(m.text())) errs.push(m.text()); });
const tap = (loc) => (w < 800 ? loc.tap() : loc.click());
const noOverflow = async (m) => ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no sideways scroll " + m);
const small = async (m) => { const bad = await p.evaluate(() => [...document.querySelectorAll(".rc button,.rc a")].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44 && !e.closest(".rc-crumb")).map((e) => e.textContent.trim().slice(0, 20))); ok(!bad.length, "44px targets " + m + " " + bad); };
await p.goto(U + "/events/races/"); await p.waitForSelector(".rc-card");
ok((await p.locator(".rc-card").count()) === 6, "6 cards");
ok((await p.locator(".rc-mhead h2").allTextContents()).join("|") === "มกราคม 2027|กุมภาพันธ์ 2027|มีนาคม 2027", "months");
ok((await p.locator(".rc-count").allTextContents()).join("|") === "2 งาน|3 งาน|1 งาน", "counts");
ok((await p.locator(".rc-ph img").count()) === 2, "2 posters");
ok(await p.locator(".rc-ph img").first().evaluate((i) => i.complete && i.naturalWidth > 0 ? true : new Promise((r) => { i.onload = () => r(i.naturalWidth > 0); i.onerror = () => r(false); })), "poster loads");
const first = p.locator(".rc-card").first();
ok((await first.locator(".rc-info").textContent()) === "ปล่อยตัว 05:00 · ปิดรับสมัครแล้ว", "info closed: " + await first.locator(".rc-info").textContent());
ok((await first.locator(".rc-cred").textContent()) === "ภาพ: ทีมงานทดสอบ A", "credit");
ok((await first.locator(".rc-src").textContent()) === "ที่มา: หน้าสมัครของงาน · เช็กล่าสุด 30 ธ.ค. 2026", "source " + await first.locator(".rc-src").textContent());
ok((await first.locator(".rc-dists li").allTextContents()).join(" ") === "21.1K 10.5K 5.5K", "dists");
ok((await first.locator(".rc-date").textContent()).includes("อาทิตย์"), "17 Jan 2027 is Sunday");
const acm = p.locator(".rc-card", { hasText: "Amazing" });
ok((await acm.locator(".rc-dists li").allTextContents()).join(" ") === "42.2K 21.1K 10K 5K", "acm dists");
ok((await acm.locator(".rc-info").textContent()) === "เวลาปล่อยตัว ค่าสมัคร และวันปิดรับสมัคร ดูที่หน้าสมัคร", "acm info");
ok((await acm.locator(".rc-src").textContent()).startsWith("ที่มา: เพจของงาน"), "organizer page source");
const mfu = p.locator(".rc-card", { hasText: "MFU" });
ok((await mfu.locator(".rc-info").textContent()) === "ปล่อยตัว 17:30 · รับสมัครถึง 1 ก.พ. 2027 · ค่าสมัคร 450 บาท", "mfu info");
const post = p.locator(".rc-card", { hasText: "เลื่อนวัน" });
ok((await post.locator(".rc-flag").textContent()).includes("จากเดิม 14 ก.พ. 2027"), "postponed flag");
const off = p.locator(".rc-card.is-off");
ok((await off.count()) === 1 && (await off.locator(".rc-dists").count()) === 0, "cancelled card no distances");
ok((await off.locator(".rc-btn").textContent()) === "ดูประกาศ" && (await off.locator(".rc-btn").getAttribute("href")) === "https://example.com/e-news", "cancelled links announcement");
ok((await p.locator(".rc-card", { hasText: "สองวัน" }).locator(".rc-date").textContent()).includes("ถึง 7 มี.ค."), "two-day end");
ok((await first.locator(".rc-btn").getAttribute("target")) === "_blank", "opens new tab");
await noOverflow("start"); await small("start");
await p.screenshot({ path: tag + "-1-all.png", fullPage: true });
// desktop: poster column lines up
if (w >= 800) {
  const xs = await p.locator(".rc-card h3").evaluateAll((hs) => hs.map((x) => Math.round(x.getBoundingClientRect().left)));
  ok(new Set(xs).size === 1, "titles line up " + xs);
}
// filters
const chip = (t) => p.locator(".rc-chip", { hasText: new RegExp("^" + t + "$") });
await tap(chip("เทรล")); ok((await p.locator(".rc-card").count()) === 2, "trail 2");
ok((await chip("เทรล").getAttribute("aria-pressed")) === "true" && (await chip("ทั้งหมด").getAttribute("aria-pressed")) === "false", "trail pressed");
await tap(chip("42K ขึ้นไป")); ok((await p.locator(".rc-card").count()) === 2, "trail+42 = 2 (50K and 100K)");
await tap(chip("21K")); ok((await p.locator(".rc-card").count()) === 0, "trail+21K = 0 (25K is not 21K) " + await p.locator(".rc-card").count());
await tap(chip("ถนน")); await tap(chip("21K")); ok((await p.locator(".rc-card").count()) === 3, "road+21 = 3 " + await p.locator(".rc-card").count());
await tap(chip("เทรล")); await tap(chip("ไม่เกิน 10K"));
ok(await p.locator("#rc-state").isVisible() && (await p.locator("#rc-state").textContent()).includes("ไม่มีงานที่ตรงกับตัวกรองนี้"), "empty filter");
await p.screenshot({ path: tag + "-2-empty.png" });
await tap(p.locator("#rc-state .rc-btn")); ok((await p.locator(".rc-card").count()) === 6, "show all again");
ok((await chip("ทั้งหมด").getAttribute("aria-pressed")) === "true" && (await chip("ทุกระยะ").getAttribute("aria-pressed")) === "true", "chips reset");
await noOverflow("after filters");
// poster viewer
await tap(p.locator(".rc-ph").first()); await p.waitForSelector("#rc-box[open]");
ok(await p.locator("#rc-box-img").evaluate((i) => i.naturalWidth > 0), "viewer image");
ok((await p.textContent("#rc-box-cap")) === "ภาพ: ทีมงานทดสอบ A", "viewer credit");
await p.screenshot({ path: tag + "-3-viewer.png" });
await tap(p.locator("#rc-box-close")); ok(!(await p.locator("#rc-box").evaluate((d) => d.open)), "viewer closes");
await tap(p.locator(".rc-ph").nth(1)); await p.waitForSelector("#rc-box[open]"); await p.keyboard.press("Escape"); ok(!(await p.locator("#rc-box").evaluate((d) => d.open)), "escape closes");
// menu link
const menuHas = await p.evaluate(() => !!document.querySelector('.msub a[href="/events/races/"]') && !!document.querySelector('.fnav a[href="/events/races/"]'));
ok(menuHas, "menu and footer links");
ok(!errs.filter((e) => !/ระบบสั่งซื้อยังไม่พร้อม|"nf" is not valid JSON/.test(e)).length, "js errors " + errs); // shop.js errors: the test server has no orders system
console.log(tag, fails ? fails + " fails" : "ALL OK");
await b.close();
