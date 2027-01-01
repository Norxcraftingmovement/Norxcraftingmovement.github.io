// [Claude] 1 Jan 2027. One check per Codex web-audit finding fixed on the website (01 02 08 09 12 16 17 18), at 360/390/430/768/1440.
// Synthetic data only (tests/browser/local-server.mjs); the order POST is caught in the browser and never leaves it.
// Usage: PW_DIR=<folder with node_modules/playwright-core and @sparticuz/chromium> node tests/browser/audit-0101-qa.mjs 8787
const PW = process.env.PW_DIR;
const { chromium: pw } = await import(PW + "/node_modules/playwright-core/index.mjs");
const chromium = (await import(PW + "/node_modules/@sparticuz/chromium/build/index.js")).default;
const B = "http://127.0.0.1:" + (process.argv[2] || 8787);
const b = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
let fails = 0, passes = 0; const ok = (c, m) => { if (c) passes++; else { fails++; console.log("FAIL " + m); } };
await fetch(B + "/__fx?set=lists&orders=open");
for (const w of [360, 390, 430, 768, 1440]) {
  const h = w < 700 ? 800 : 900, ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 700, isMobile: w < 700 });
  const errs = []; ctx.on("page", (p) => p.on("pageerror", (e) => errs.push(e.message)));
  const tag = (m) => "@" + w + " " + m;
  // 01: two tabs, one shirt each, the cart keeps both (980 บาท); a removal in one tab is not brought back by the other.
  const t1 = await ctx.newPage(), t2 = await ctx.newPage();
  await t1.goto(B + "/home-terrain/"); await t2.goto(B + "/woven-stride/"); await t1.waitForSelector("#qty-drop03-short-XS"); await t2.waitForSelector("#qty-drop02-short-XXS");
  await t1.click('[aria-label="เพิ่ม แขนสั้น ไซส์ XS"]'); await t2.click('[aria-label="เพิ่ม แขนสั้น ไซส์ XXS"]');
  const c = await ctx.newPage(); await c.goto(B + "/cart/"); await c.waitForSelector("#cartItems .cart-item");
  ok((await c.locator("#cartItems .cart-item").count()) === 2, tag("01 two lines in the cart"));
  ok((await c.textContent("#subtotal")).replace(/\D/g, "") === "980", tag("01 subtotal 980"));
  await t2.bringToFront(); await t2.click('[aria-label="ลด แขนสั้น ไซส์ XXS"]'); // remove Woven Stride in tab 2
  await t1.bringToFront(); await t1.click('[aria-label="เพิ่ม แขนสั้น ไซส์ S"]');  // tab 1 writes again
  await c.reload(); await c.waitForSelector("#cartItems .cart-item");
  const lines = await c.locator("#cartItems .cart-item").allTextContents();
  ok(lines.length === 2 && !lines.some((l) => l.includes("Woven")), tag("01 removed line stays removed: " + JSON.stringify(lines)));
  ok((await t2.inputValue("#qty-drop02-short-XXS")) === "0", tag("01 other tab follows (storage event)"));
  await t1.close(); await t2.close();
  // 09: keyboard + in the cart keeps focus on the same button; − to 0 moves focus to the next row
  await c.bringToFront();
  const plus = c.locator('#cartItems [data-act="plus"]').first(); await plus.focus(); await c.keyboard.press("Enter");
  ok(await c.evaluate(() => document.activeElement?.dataset?.act === "plus"), tag("09 focus stays on + after Enter"));
  ok((await c.textContent("#subtotal")).replace(/\D/g, "") === "1470", tag("09 qty went up"));
  // 18: at 99 the + stops and the note says why
  await c.evaluate(() => { const v = JSON.parse(localStorage.getItem("norx-cart-v2")); v.items[0].qty = 99; localStorage.setItem("norx-cart-v2", JSON.stringify(v)); });
  await c.reload(); await c.waitForSelector("#cartItems .cart-item");
  ok(await c.locator('#cartItems [data-act="plus"]').first().isDisabled(), tag("18 + disabled at 99"));
  ok(await c.isVisible("#qtyLimit") && (await c.textContent("#qtyLimit")).includes("สูงสุด 99 ตัวต่อรายการ"), tag("18 note shown"));
  // 02: ship with an address, switch to city, the request carries no address; switch back, the typed address is still there
  let sent = null;
  await c.route("**/api/orders", async (r) => { if (r.request().method() === "POST") { sent = JSON.parse(r.request().postData()); await r.fulfill({ json: { ok: false, error: "QA: not sent" } }); } else await r.continue(); });
  await c.fill("#customerName", "ทดสอบ สมมติ"); await c.fill("#phone", "0800000000");
  await c.check('input[name="delivery"][value="ship"]'); await c.fill("#address", "99/9 ถนนสมมติ ตำบลสมมติ จังหวัดสมมติ 50000");
  await c.check('input[name="delivery"][value="city"]');
  ok(await c.isHidden("#addressField"), tag("02 address box hidden for city"));
  for (const id of ["preorder", "sizing", "privacy"]) await c.check("#" + id);
  await c.evaluate(() => { if (window.NORX_BOT) window.NORX_BOT.on = () => false; });
  await c.click("#submitButton"); await c.waitForTimeout(400);
  ok(sent && sent.order.delivery === "city" && sent.order.address === "", tag("02 city request has an empty address: " + JSON.stringify(sent && sent.order.address)));
  await c.check('input[name="delivery"][value="ship"]');
  ok((await c.inputValue("#address")).startsWith("99/9"), tag("02 typed address kept for switching back"));
  ok(!(await c.evaluate(() => document.documentElement.scrollWidth > innerWidth)), tag("cart no sideways scroll"));
  // 16: the first Tab on a shop page is the skip link, and Enter lands in main
  const s = await ctx.newPage(); await s.goto(B + "/woven-stride/"); await s.keyboard.press("Tab");
  ok(await s.evaluate(() => document.activeElement?.classList.contains("norx-skip")), tag("16 first Tab = skip link"));
  ok(await s.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return r.top >= 0 && r.height >= 40; }), tag("16 skip link visible when focused"));
  await s.keyboard.press("Enter"); await s.waitForTimeout(300);
  ok(await s.evaluate(() => document.activeElement?.id === "top"), tag("16 focus moved to main"));
  await s.close(); await c.close();
  // 12 + 17: Run Clubs keeps the Events tabs; the contact link is 44 px tall
  const k = await ctx.newPage(); await k.goto(B + "/events/clubs/"); await k.waitForTimeout(400);
  const tabs = await k.locator(".ev-tabs a").allTextContents();
  ok(JSON.stringify(tabs) === JSON.stringify(["Upcoming Runs", "Race Calendar", "Past Runs", "Run Clubs"]), tag("12 four tabs on Run Clubs " + JSON.stringify(tabs)));
  ok((await k.getAttribute('.ev-tabs a[href="/events/clubs/"]', "aria-current")) === "page", tag("12 Run Clubs is current"));
  ok(await k.isVisible(".ev-tabs a[href='/events/races/']"), tag("12 Race Calendar tab reachable"));
  ok(await k.evaluate(() => { const c = document.querySelector('.ev-tabs [aria-current="page"]'), s = c.parentElement.getBoundingClientRect(), r = c.getBoundingClientRect(); return r.left >= s.left - 1 && r.right <= s.right + 1; }), tag("12 current tab in view"));
  const ch = await k.locator(".cb-chat").boundingBox(); ok(ch && ch.height >= 44, tag("17 contact link 44px: " + (ch && ch.height)));
  ok((await k.textContent(".cb-chat")).trim() === "เปิดเพจ NORX", tag("13 link says what it opens"));
  ok(!(await k.evaluate(() => document.documentElement.scrollWidth > innerWidth)), tag("clubs no sideways scroll"));
  await k.close();
  // 08: Race Calendar: closed and lapsed races don't say "ดูหน้าสมัคร"; distances list is "ระยะวิ่ง"
  const r = await ctx.newPage(); await r.goto(B + "/events/races/"); await r.waitForSelector(".rc-card");
  const card = (t) => r.locator(".rc-card", { hasText: t });
  ok((await card("มินิทดสอบ").locator(".rc-btn").textContent()) === "ดูรายละเอียดงาน", tag("08 closed race button"));
  ok((await card("ไนท์รันทดสอบ").locator(".rc-info").textContent()).includes("เลยวันปิดรับที่แจ้งไว้"), tag("08 lapsed race says so"));
  ok((await card("ไนท์รันทดสอบ").locator(".rc-btn").textContent()) === "ดูรายละเอียดงาน", tag("08 lapsed race button"));
  ok((await card("ฮาล์ฟทดสอบ").locator(".rc-btn").textContent()) === "ดูหน้าสมัคร", tag("08 open race button"));
  ok(!(await r.locator('[aria-label="ระยะที่เปิดรับ"]').count()) && (await r.locator('[aria-label="ระยะวิ่ง"]').count()) > 0, tag("08 ระยะวิ่ง label"));
  ok(!(await r.textContent(".rc-lead")).includes("กดไปสมัครได้เลย"), tag("08 lead no longer says sign up now"));
  await r.close();
  // 08 homepage: rows by race date with each one's state; the count says "งานในปฏิทิน"
  const hp = await ctx.newPage(); await hp.goto(B + "/"); await hp.waitForTimeout(900);
  const meta = await hp.textContent('[data-hf="races"]'); ok(meta.includes("งานในปฏิทิน"), tag("08 home count wording: " + meta));
  const rows = await hp.locator("#races .hf-rlist li").allTextContents();
  ok(rows.length === 3 && rows.some((x) => x.includes("ปิดรับสมัครแล้ว")), tag("08 home rows with state " + JSON.stringify(rows.map((x) => x.slice(0, 40)))));
  ok((await hp.textContent("#start .hf-m, .hf-m >> nth=3").catch(() => "")) !== "ทักแชทเพจ NORX", tag("13 Start here subtitle"));
  await hp.close();
  ok(!errs.length, tag("no page errors " + JSON.stringify(errs.slice(0, 3))));
  await ctx.close();
}
await b.close();
console.log(passes + " checks passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
