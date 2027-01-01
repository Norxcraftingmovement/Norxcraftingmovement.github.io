// [Claude] 1 Jan 2027. Journal taps and keys at phone and desktop sizes on tests/browser/journal-server.mjs, plus axe-core WCAG 2 A/AA.
// PW_DIR=<folder with playwright-core, @sparticuz/chromium, axe-core> node tests/browser/journal-tap.mjs <base>
const PW = process.env.PW_DIR || ".";
const { chromium: pw } = await import(PW + "/node_modules/playwright-core/index.mjs");
const chromium = (await import(PW + "/node_modules/@sparticuz/chromium/build/index.js")).default;
import { readFileSync } from "node:fs";
const AXE = readFileSync(PW + "/node_modules/axe-core/axe.min.js", "utf8");
const base = process.argv[2], Q = "?demo=journal";
const b = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
const out = []; const ok = (c, m) => out.push((c ? "OK   " : "FAIL ") + m);
process.on("uncaughtException", (e) => { console.log(out.join("\n")); console.log("CRASH", e.message.split("\n")[0]); process.exit(1); });
for (const [w, h, touch] of [[360, 780, true], [390, 844, true], [430, 932, true], [768, 1024, true], [1440, 900, false]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: touch && w < 800, hasTouch: touch, permissions: ["clipboard-read", "clipboard-write"] });
  const p = await ctx.newPage(); const tap = (sel) => (touch ? p.tap(sel) : p.click(sel));
  const nav = (fn) => Promise.all([p.waitForNavigation({ waitUntil: "networkidle" }), fn()]); // a tap does not wait for the page it opens
  await p.goto(base + "/journal/" + Q, { waitUntil: "networkidle" });
  // chips: tap ความปลอดภัย, then ทั้งหมด
  await nav(() => tap('.jn-chip[href*="c=safety"]'));
  ok(p.url().includes("c=safety") && (await p.locator("article.jn-card").count()) === 5, `${w} chip ความปลอดภัย shows 5`);
  ok((await p.getAttribute('.jn-chip[href*="c=safety"]', "aria-current")) === "page", `${w} chip marked current`);
  await nav(() => tap('.jn-chips li:first-child .jn-chip'));
  ok((await p.locator("article.jn-card").count()) === 11, `${w} chip ทั้งหมด shows 11`);
  // a tap on the photo of a card opens the article (the whole card is the link)
  const photo = p.locator("article.jn-card").nth(2).locator(".jn-frame, .jn-blank").first(); await photo.scrollIntoViewIfNeeded();
  const box = await photo.boundingBox();
  await nav(() => (touch ? p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2) : p.mouse.click(box.x + box.width / 2, box.y + box.height / 2)));
  ok(p.url().includes("/journal/solo-trail-run-safety-plan/"), `${w} tap on a card photo opens the article (${p.url().split("/journal/")[1]})`);
  // share: no navigator.share here, so it copies the link and says so, then the label comes back
  await tap("#jn-share"); await p.waitForTimeout(200);
  ok((await p.textContent("#jn-share")) === "คัดลอกลิงก์แล้ว", `${w} share copies the link`);
  const clip = await p.evaluate(() => navigator.clipboard.readText().catch(() => ""));
  ok(clip === base + "/journal/solo-trail-run-safety-plan/", `${w} copied link has no query (${clip.split("/journal/")[1]})`);
  await p.waitForTimeout(2200); ok((await p.textContent("#jn-share")) === "แชร์บทความ", `${w} share label returns`);
  // related card, then crumb, then the back button
  await nav(() => tap(".jn-rcard:first-child h3 a"));
  ok(/\/journal\/[a-z0-9-]+\/\?demo=journal$/.test(p.url()) && !p.url().includes("solo-trail"), `${w} related opens another article`);
  await nav(() => tap(".jn-crumb a:last-child"));
  ok(/c=/.test(p.url()), `${w} crumb label opens its chip`);
  await p.goto(base + "/journal/heatstroke-runners-warning-signs/" + Q, { waitUntil: "networkidle" });
  await nav(() => tap('.jn-acts a[href*="/journal/"]'));
  ok(/\/journal\/\?demo=journal$/.test(p.url()), `${w} ดูบทความทั้งหมด goes to the list`);
  // keyboard: every focusable in main shows a visible ring
  await p.goto(base + "/journal/" + Q, { waitUntil: "networkidle" });
  const rings = await p.evaluate(async () => {
    const els = [...document.querySelectorAll("main a, main button")].filter((e) => e.offsetParent); const bad = [];
    for (const e of els.slice(0, 20)) { e.focus(); const c = e.closest(".jn-card") || e; const s = getComputedStyle(c); if (s.outlineStyle === "none" || parseFloat(s.outlineWidth) < 2) bad.push(e.textContent.trim().slice(0, 20)); }
    return bad;
  });
  ok(!rings.length, `${w} focus ring on list links ${rings.join("|")}`);
  // tap targets ≥ 44px tall outside running text
  for (const path of ["/journal/", "/journal/first-trail-race-by-elevation/"]) {
    await p.goto(base + path + Q, { waitUntil: "networkidle" });
    const small = await p.evaluate(() => [...document.querySelectorAll("main a, main button")].filter((e) => e.offsetParent && !e.closest(".jn-body,.jn-src li,.jn-card,.jn-rcard,figcaption")).filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.textContent.trim().slice(0, 20)));
    ok(!small.length, `${w} ${path} tap targets ≥44px ${small.join("|")}`);
    await p.addScriptTag({ content: AXE });
    const v = await p.evaluate(async () => (await axe.run(document.querySelector("main"), { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] })).violations.map((x) => x.id + ":" + x.nodes.length));
    ok(!v.length, `${w} ${path} axe ${v.join(", ")}`);
  }
  await ctx.close();
}
await b.close();
console.log(out.join("\n")); console.log(out.some((l) => l.startsWith("FAIL")) ? "SOME FAIL" : "ALL OK");
