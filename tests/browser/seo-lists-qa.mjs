// [Claude] 1 Jan 2027, SEO task: Race Calendar and Run Clubs drawn by the Worker, then the page's script on top.
// Taps at 320/390/1280 on the local server (fixture set "lists", synthetic data). Also: the list is there with script off.
// (Pages are closed, not their contexts: @sparticuz/chromium runs single-process and a context close ends it.)
// PW_DIR=<folder with playwright-core and @sparticuz/chromium> node tests/browser/seo-lists-qa.mjs [port]
const PW = process.env.PW_DIR || ".";
const { chromium: pw } = await import(PW + "/node_modules/playwright-core/index.mjs");
const chromium = process.env.CHROME_PATH ? { executablePath: async () => process.env.CHROME_PATH, args: [] } : (await import(PW + "/node_modules/@sparticuz/chromium/build/index.js")).default;
const port = process.argv[2] || 8787, B = `http://localhost:${port}`;
const b = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
const out = []; const R = (ok, name, info = "") => out.push(`${ok ? "PASS" : "FAIL"} ${name}${info ? " — " + info : ""}`);
const shots = process.env.SHOTS || "";
async function page(w, path, js = true) {
  const ctx = await b.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, isMobile: w < 800, hasTouch: w < 800, javaScriptEnabled: js });
  const p = await ctx.newPage(); p.errs = []; p.reqs = []; p.on("pageerror", (e) => p.errs.push(String(e)));
  p.on("console", (m) => { if (m.type() === "error" && !/404|Failed to load resource/.test(m.text())) p.errs.push(m.text()); });
  p.on("request", (r) => p.reqs.push(new URL(r.url()).pathname));
  await p.goto(B + path, { waitUntil: "load" }); await p.waitForTimeout(700); return p;
}
const tap = async (p, sel) => { const e = p.locator(sel).first(); await e.scrollIntoViewIfNeeded(); if (p.viewportSize().width < 800) await e.tap(); else await e.click(); await p.waitForTimeout(150); };
const titles = (p, sel) => p.$$eval(sel, (es) => es.map((e) => e.textContent.trim()));
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const hit = (p, sel) => p.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return "missing"; e.scrollIntoView({ block: "center" });
  const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return t && (t === e || e.contains(t)) ? "ok" : "covered by " + (t ? t.tagName + "." + t.className : "nothing"); }, sel);

await fetch(B + "/__fx?set=lists");
for (const w of [320, 390, 1280]) {
  // ---------- Race Calendar ----------
  let p = await page(w, "/events/races/", false);
  R((await titles(p, "#rc-list h3")).length === 3, `races@${w} no script: 3 races in the first HTML`);
  R(await p.isVisible("#rc-filters"), `races@${w} no script: filter chips shown`);
  R(!(await p.isVisible("#rc-state")), `races@${w} no script: no loading line`);
  await p.close();
  p = await page(w, "/events/races/");
  R(!p.reqs.includes("/api/events/races"), `races@${w} no second request for the list`);
  R((await titles(p, "#rc-list h3")).join("|") === "ฮาล์ฟทดสอบ|เทรลทดสอบ|มินิทดสอบ", `races@${w} order soonest first`, (await titles(p, "#rc-list h3")).join("|"));
  R((await overflow(p)) <= 0, `races@${w} no sideways scroll`, String(await overflow(p)));
  if (shots) await p.screenshot({ path: `${shots}/races-${w}.png`, fullPage: true });
  await tap(p, '.rc-chip[data-type="trail"]');
  R((await titles(p, "#rc-list h3")).join("|") === "เทรลทดสอบ", `races@${w} tap เทรล shows the trail race only`);
  R((await p.getAttribute('.rc-chip[data-type="trail"]', "aria-pressed")) === "true" && (await p.getAttribute('.rc-chip[data-type=""]', "aria-pressed")) === "false", `races@${w} เทรล chip pressed, ทั้งหมด not`);
  await tap(p, '.rc-chip[data-dist="short"]');
  R((await titles(p, "#rc-list h3")).length === 0 && (await p.isVisible("#rc-state")), `races@${w} trail + ไม่เกิน 10K: empty line shown`);
  await tap(p, "#rc-state .rc-btn");
  R((await titles(p, "#rc-list h3")).length === 3 && !(await p.isVisible("#rc-state")), `races@${w} ดูทุกงาน brings all back`);
  R((await p.getAttribute('.rc-chip[data-type=""]', "aria-pressed")) === "true" && (await p.getAttribute('.rc-chip[data-dist=""]', "aria-pressed")) === "true", `races@${w} chips reset to ทั้งหมด/ทุกระยะ`);
  await tap(p, '.rc-chip[data-type="road"]'); await tap(p, '.rc-chip[data-type=""]');
  R((await titles(p, "#rc-list h3")).length === 3, `races@${w} ถนน then ทั้งหมด (untick) = 3 again`);
  R((await hit(p, "#rc-list .rc-ph")) === "ok", `races@${w} poster button not covered`);
  await tap(p, "#rc-list .rc-ph");
  R(await p.evaluate(() => document.getElementById("rc-box").open), `races@${w} tap poster opens the full-size view`);
  R((await p.getAttribute("#rc-box-img", "alt")) === "โปสเตอร์ ฮาล์ฟทดสอบ", `races@${w} full-size view is that race's poster`);
  await tap(p, "#rc-box-close");
  R(!(await p.evaluate(() => document.getElementById("rc-box").open)), `races@${w} ปิด closes it`);
  await tap(p, '.rc-chip[data-dist="half"]'); await tap(p, "#rc-list .rc-ph");
  R((await p.getAttribute("#rc-box-img", "alt")) === "โปสเตอร์ ฮาล์ฟทดสอบ", `races@${w} poster after a filter redraw opens the right race`);
  await tap(p, "#rc-box-close");
  R((await p.getAttribute("#rc-list .rc-btn", "href")) === "https://example.com/r", `races@${w} ดูหน้าสมัคร link intact`);
  R(p.errs.length === 0, `races@${w} no script errors`, p.errs.join(" / "));
  await p.close();
  // ---------- Run Clubs ----------
  p = await page(w, "/events/clubs/", false);
  R((await titles(p, "#cb-list h2")).join("|") === "คลับทดสอบ" && (await p.textContent("#cb-count")) === "1 คลับ", `clubs@${w} no script: club and count in the first HTML`);
  await p.close();
  p = await page(w, "/events/clubs/");
  R(!p.reqs.includes("/api/events/clubs"), `clubs@${w} no second request for the list`);
  R((await overflow(p)) <= 0, `clubs@${w} no sideways scroll`);
  if (shots) await p.screenshot({ path: `${shots}/clubs-${w}.png`, fullPage: true });
  await tap(p, '#cb-filters .rc-chip[data-f="road"]');
  R((await titles(p, "#cb-list h2")).length === 0 && (await p.isVisible("#cb-state")) && !(await p.isVisible("#cb-count")), `clubs@${w} ถนน: empty line, count hidden`);
  await tap(p, "#cb-state .rc-btn");
  R((await titles(p, "#cb-list h2")).length === 1 && (await p.textContent("#cb-count")) === "1 คลับ", `clubs@${w} ดูทุกคลับ brings it back`);
  await tap(p, '#cb-filters .rc-chip[data-f="new"]');
  R((await titles(p, "#cb-list h2")).length === 1, `clubs@${w} มือใหม่ keeps the beginner club`);
  R(p.errs.length === 0, `clubs@${w} no script errors`, p.errs.join(" / "));
  await p.close();
}
// Database down: the page's script still asks the API (unchanged behaviour).
await fetch(B + "/__fx?set=nodb");
const p = await page(390, "/events/races/");
R(p.reqs.includes("/api/events/races") && (await p.textContent("#rc-state")).includes("โหลดปฏิทินไม่ได้ตอนนี้"), "races@390 database down: script asks the API, says it can't load");
await p.close();
await fetch(B + "/__fx?set=clubs");
await b.close();
console.log(out.join("\n"));
console.log(out.filter((x) => x.startsWith("FAIL")).length ? "SOME FAILED" : "ALL OK");
