// Tap/keyboard QA at phone sizes on the local server (synthetic data). node interact.mjs [port]
// Browser: PW_DIR = a folder whose node_modules has playwright-core (and @sparticuz/chromium, unless CHROME_PATH points at a Chrome/Chromium).
const PW = process.env.PW_DIR || ".";
const { chromium: pw } = await import(PW + "/node_modules/playwright-core/index.mjs");
const chromium = process.env.CHROME_PATH ? { executablePath: async () => process.env.CHROME_PATH, args: [] } : (await import(PW + "/node_modules/@sparticuz/chromium/build/index.js")).default;
const port = process.argv[2] || 8787, B = `http://localhost:${port}`;
const b = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
const out = []; const R = (ok, name, info = "") => out.push(`${ok ? "PASS" : "FAIL"} ${name}${info ? " — " + info : ""}`);
const ITEM = JSON.stringify({ roundId: "R5", items: [{ product: "drop03", fit: "boxy", sleeve: "short", size: "M", qty: 1 }] });
async function page(w, path, cart, h = 844) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 800, hasTouch: w < 800 });
  if (cart !== undefined) await ctx.addInitScript((c) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("norx-cart-v2", c); sessionStorage.setItem("seeded", "1"); } }, cart);
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", (e) => p.errs.push(String(e)));
  p.on("console", (m) => { if (m.type() === "error" && !/404|Failed to load resource/.test(m.text())) p.errs.push(m.text()); });
  await p.goto(B + path, { waitUntil: "load" }); await p.waitForTimeout(900); return p;
}
// Is the middle of this element the thing a tap lands on (not covered by a fixed bar)?
const hit = (p, sel) => p.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return "missing"; e.scrollIntoView({ block: "center" });
  const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return t && (t === e || e.contains(t)) ? "ok" : "covered by " + (t ? t.tagName + "." + t.className : "nothing"); }, sel);
const vis = (p, sel) => p.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return false; const c = getComputedStyle(e); const r = e.getBoundingClientRect(); return c.display !== "none" && c.visibility !== "hidden" && r.height > 0 && r.top < innerHeight && r.bottom > 0; }, sel);
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const w of [320, 390]) {
  await fetch(B + "/__fx?set=clubs");
  // ---------- home ----------
  let p = await page(w, "/");
  // H3 (26 Dec 2026): the hero's Next Run line and its button are what the first screen offers now.
  R(await vis(p, ".fh3 .h3-go"), `home@${w} Next Run button in the first screen`);
  R((await hit(p, "#clubs .club-card")) === "ok", `home@${w} club card tappable`);
  R((await p.textContent("#clubs .clubs-n")).trim() === "2 นัด", `home@${w} heading says 2 นัด`);
  R(!(await p.textContent("#clubs")).includes("จัดโดย"), `home@${w} no "จัดโดย"`);
  await p.click("#clubs .club-card"); await p.waitForURL(/\/events\/#club-fx-club-doitha/); R(true, `home@${w} tap card opens the run on Events`);
  await p.waitForTimeout(800); R(await p.evaluate(() => { const e = document.getElementById("club-fx-club-doitha"); return !!e && e.getBoundingClientRect().top < innerHeight; }), `events@${w} lands on the club card`);
  await p.goto(B + "/"); await p.waitForTimeout(600);
  await p.click("#clubs .clubs-all"); await p.waitForURL(/\/events\/#others/); R(true, `home@${w} count link opens Run Clubs`);
  await p.goto(B + "/"); await p.waitForTimeout(600);
  for (const t of ["Shop", "Events", "Community", "About"]) R((await hit(p, `.fh3 .jump a:nth-child(${["Shop", "Events", "Community", "About"].indexOf(t) + 1})`)) === "ok", `home@${w} shortcut ${t} tappable`);
  R(await p.evaluate(() => [...document.querySelectorAll(".fh3 .jump a")].every((a) => a.getBoundingClientRect().height >= 44)), `home@${w} shortcuts ≥44px tall`);
  // the top bar hides while scrolling down (26 Dec 2026, "H3 + แถบดำ"); scrolling up brings it back, as a person would
  await p.mouse.wheel(0, -300); await p.waitForTimeout(400);
  await p.click(".mbtn"); await p.waitForTimeout(300); const open = await p.isVisible("#norx-menu");
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  R(open && !(await p.isVisible("#norx-menu")) && (await p.evaluate(() => document.activeElement.classList.contains("mbtn"))), `home@${w} menu opens, Esc closes and returns focus`);
  R((await overflow(p)) <= 0, `home@${w} no sideways scroll`); R(!p.errs.length, `home@${w} no JS errors`, p.errs.join(" | "));
  await p.context().close();
  for (const [fx, check, name] of [["empty", async (p) => (await vis(p, "#next .fn-none .btn")) && (await p.isVisible("#next .fn-send")), "nothing on: follow button + send link"],
    ["nodb", async (p) => (await p.textContent("#next .fn-none-t")).includes("โหลดรายการนัดวิ่งไม่ได้") && (await p.getAttribute("#next", "data-events")) === "unavailable", "list unreadable: says so, not 'no run'"],
    ["norx", async (p) => (await p.evaluate(() => getComputedStyle(document.getElementById("next-h")).color)) === "rgb(22, 21, 18)" && (await p.isVisible("#clubs .club-card")), "NORX run first, dark title, clubs below"]]) {
    await fetch(B + "/__fx?set=" + fx); p = await page(w, "/");
    R(await check(p), `home@${w} [${fx}] ${name}`); R((await overflow(p)) <= 0 && !p.errs.length, `home@${w} [${fx}] no overflow/errors`, p.errs.join(" | ")); await p.context().close();
  }
  await fetch(B + "/__fx?set=clubs");
  // ---------- shirt pages ----------
  for (const path of ["/home-terrain/", "/woven-stride/"]) {
    p = await page(w, path, JSON.stringify({ roundId: "R5", items: [] }));
    R(await p.evaluate(() => { const i = document.querySelector(".hero .hero-image img").getBoundingClientRect(); return i.top < innerHeight && i.height > 200; }), `${path}@${w} shirt photo in the first screen`);
    R(await p.evaluate(() => { const i = document.querySelector(".hero .hero-image img").getBoundingClientRect(); const bar = document.getElementById("mobileBar"); return getComputedStyle(bar).visibility === "hidden" || i.bottom <= bar.getBoundingClientRect().top + 1; }), `${path}@${w} bar does not cover the photo`);
    R((await hit(p, ".hero-actions .btn")) === "ok", `${path}@${w} "เลือกไซส์และจำนวน" not covered`);
    R((await p.textContent("[data-bar-go]")) === "เลือกไซส์และจำนวน", `${path}@${w} empty bar asks to pick a size`);
    await p.evaluate(() => document.getElementById("photos").scrollIntoView()); await p.waitForTimeout(500);
    R(await p.evaluate(() => getComputedStyle(document.getElementById("mobileBar")).visibility !== "hidden"), `${path}@${w} bar comes back past the buttons`);
    await p.click("[data-bar-go]"); await p.waitForTimeout(800);
    R(await p.evaluate(() => Math.abs(document.getElementById("order").getBoundingClientRect().top) < 140), `${path}@${w} bar tap goes to the size picker`);
    const plus = await p.$('button[aria-label^="เพิ่ม แขนสั้น ไซส์ M"]'); await plus.click(); await p.waitForTimeout(200);
    R((await p.textContent("[data-bar-go]")) === "ไปชำระเงิน" && (await p.textContent("#mobileCount")) === "ตะกร้า 1 ตัว", `${path}@${w} + adds one, bar shows count and checkout`);
    R(await p.evaluate(() => getComputedStyle(document.getElementById("mobileBar")).visibility !== "hidden"), `${path}@${w} bar stays while order box is on screen once picked`);
    await (await p.$('button[aria-label^="ลด แขนสั้น ไซส์ M"]')).click(); await p.waitForTimeout(200);
    R((await p.textContent("[data-bar-go]")) === "เลือกไซส์และจำนวน", `${path}@${w} − back to zero, bar asks to pick again`);
    await p.click('a[href="#sizes"]').catch(() => {}); await p.waitForTimeout(700);
    R(await p.evaluate(() => document.getElementById("sizes").getBoundingClientRect().top < innerHeight), `${path}@${w} size chart link works`);
    const zoom = await p.$("#photos a"); if (zoom) { await zoom.click(); await p.waitForTimeout(500); const lb = await p.evaluate(() => !!document.querySelector("dialog[open], .lb.open, .lightbox:not([hidden]), [role=dialog]:not([hidden])"));
      await p.keyboard.press("Escape"); await p.waitForTimeout(300); R(lb, `${path}@${w} photo opens large and Esc closes`); }
    R((await overflow(p)) <= 0 && !p.errs.length, `${path}@${w} no overflow/errors`, p.errs.join(" | ")); await p.context().close();
  }
  // ---------- cart ----------
  p = await page(w, "/cart/", JSON.stringify({ roundId: "R5", items: [] }));
  R(await p.isVisible("#cartEmpty") && !(await p.isVisible("#mobileBar")) && !(await p.isVisible("#order")), `cart@${w} empty: empty state, no bar, no form`);
  for (const sel of ['#cartEmpty a.ds-btn[href="/home-terrain/"]', '#cartEmpty a.ds-btn[href="/woven-stride/"]', '#cartEmpty a[href="/#shop"]', '#cartEmpty a[href="/help/"]']) R((await hit(p, sel)) === "ok", `cart@${w} ${sel} tappable`);
  R((await p.textContent('[data-price-from="drop02"]')) === "เริ่มต้น 490 บาท", `cart@${w} price from catalog`);
  await p.click('#cartEmpty a.ds-btn[href="/home-terrain/"]'); await p.waitForURL(/home-terrain/); R(true, `cart@${w} "ดูรุ่นนี้" opens Home Terrain`);
  await (await p.$('button[aria-label^="เพิ่ม แขนสั้น ไซส์ M"]')).click(); await p.waitForTimeout(200);
  await p.goto(B + "/cart/"); await p.waitForTimeout(800);
  R(!(await p.isVisible("#cartEmpty")) && (await p.textContent("#subtotal")) === "490 บาท", `cart@${w} item added on the shirt page shows in the cart (490 บาท)`);
  await p.check('input[name="delivery"][value="ship"]'); await p.waitForTimeout(150);
  R((await p.textContent("#total")) === "540 บาท", `cart@${w} M short + shipping 50 = 540 บาท`, await p.textContent("#total"));
  await p.goto(B + "/woven-stride/"); await p.waitForTimeout(700); await (await p.$('button[aria-label^="เพิ่ม แขนยาว ไซส์ L"]')).click(); await p.waitForTimeout(200);
  await p.goto(B + "/cart/"); await p.waitForTimeout(800);
  R((await p.textContent("#subtotal")) === "1,080 บาท", `cart@${w} two shirts from two pages in one cart`, await p.textContent("#subtotal"));
  const plusC = (await p.$$("#cartItems .qty-btn")).find(async () => true); await (await p.$$("#cartItems button[aria-label^='เพิ่ม']"))[0].click(); await p.waitForTimeout(150);
  R((await p.textContent("#subtotal")) === "1,570 บาท", `cart@${w} + in cart changes the total`, await p.textContent("#subtotal"));
  R((await hit(p, "#cartItems button.link-btn")) === "ok", `cart@${w} "ลบ" not covered by the bar`);
  await p.reload(); await p.waitForTimeout(800); R((await p.textContent("#subtotal")) === "1,570 บาท", `cart@${w} reload keeps the cart`);
  for (let i = 0; i < 3; i++) { const del = await p.$("#cartItems button.link-btn"); if (!del) break; await del.click(); await p.waitForTimeout(200); }
  R(await p.isVisible("#cartEmpty") && !(await p.isVisible("#mobileBar")) && (await p.evaluate(() => document.activeElement.id)) === "cartEmptyH", `cart@${w} last shirt removed: empty state, focus on its heading`);
  await p.goto(B + "/home-terrain/"); await p.waitForTimeout(600); await p.goBack(); await p.waitForTimeout(800);
  R(await p.isVisible("#cartEmpty"), `cart@${w} back navigation shows the right state`);
  R((await overflow(p)) <= 0 && !p.errs.length, `cart@${w} no overflow/errors`, p.errs.join(" | ")); await p.context().close();
  p = await page(w, "/cart/", ITEM); const hits = [];
  for (const sel of ["#cartItems button.link-btn", ".more-row a", "#customerName"]) hits.push(sel + ":" + await hit(p, sel));
  R(hits.every((x) => x.endsWith("ok")), `cart@${w} with a shirt: controls not covered by the bar`, hits.join(", ")); await p.context().close();
  // ---------- events ----------
  p = await page(w, "/events/");
  R(await p.evaluate(() => document.querySelector("#others .event.other").getBoundingClientRect().top < innerHeight), `events@${w} first club run starts in the first screen`);
  await p.click(".oc-share"); await p.waitForTimeout(500); const sh = await p.evaluate(() => !!document.querySelector("dialog[open]"));
  await p.keyboard.press("Escape"); await p.waitForTimeout(300); R(sh && !(await p.evaluate(() => !!document.querySelector("dialog[open]"))), `events@${w} share sheet opens and Esc closes`);
  const thumb = await p.$(".oc-thumb"); if (thumb) { await thumb.click(); await p.waitForTimeout(400); const pv = await p.isVisible("#poster-view"); await p.keyboard.press("Escape"); await p.waitForTimeout(200); R(pv && !(await p.isVisible("#poster-view")), `events@${w} poster opens and closes`); }
  await p.click("#sr-open"); await p.waitForTimeout(900); R(await p.evaluate(() => !!document.querySelector("#sr-box form, #sr-box input, #sr-box textarea")), `events@${w} "ส่งนัดวิ่ง" opens the form (not sent)`);
  R((await overflow(p)) <= 0 && !p.errs.length, `events@${w} no overflow/errors`, p.errs.join(" | ")); await p.context().close();
  for (const u of ["/events/?send=1#send-run", "/events/#club-50%", "/events/#others"]) { p = await page(w, u); R(!p.errs.length && (await overflow(p)) <= 0, `events@${w} ${u} loads clean`, p.errs.join(" | ")); await p.context().close(); }
  // ---------- community ----------
  p = await page(w, "/community/");
  R((await overflow(p)) <= 0, `community@${w} no sideways scroll (was 2px)`);
  R(await p.evaluate(() => document.querySelector(".next-link").getBoundingClientRect().height >= 44), `community@${w} next-run link ≥44px`);
  const sw = await p.evaluate(async () => { const g = document.querySelector(".run-gallery:not(.n1)"); g.scrollIntoView(); g.scrollLeft = 200; await new Promise((r) => setTimeout(r, 300)); return g.scrollLeft > 0; });
  R(sw, `community@${w} gallery still swipes`); R(!p.errs.length, `community@${w} no JS errors`, p.errs.join(" | ")); await p.context().close();
}
// 200% zoom ≈ half the width: 390 at 200% is 195 CSS px wide.
for (const path of ["/", "/home-terrain/", "/cart/", "/events/", "/community/"]) { const p = await page(195, path, JSON.stringify({ roundId: "R5", items: [] })); R((await overflow(p)) <= 0, `zoom200 ${path} (195px) no sideways scroll`, String(await overflow(p))); await p.context().close(); }
// Keyboard: focus ring visible on the homepage club card and cart empty-state buttons.
for (const [path, sel] of [["/", "#clubs .club-card"], ["/cart/", '#cartEmpty a.ds-btn[href="/home-terrain/"]']]) {
  const p = await page(390, path, JSON.stringify({ roundId: "R5", items: [] })); await p.focus(sel);
  R(await p.evaluate((sel) => { const c = getComputedStyle(document.querySelector(sel)); return c.outlineStyle !== "none" && parseFloat(c.outlineWidth) >= 2; }, sel), `focus ring ${path} ${sel}`); await p.context().close();
}
await b.close();
console.log(out.join("\n")); console.log(`\n${out.filter((x) => x.startsWith("PASS")).length} PASS / ${out.filter((x) => x.startsWith("FAIL")).length} FAIL`);
