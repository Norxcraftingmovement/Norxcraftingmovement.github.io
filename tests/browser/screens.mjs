// Screenshots + layout probes. node shoot.mjs <base> <outdir> [fx]
// Browser: PW_DIR = a folder whose node_modules has playwright-core (and @sparticuz/chromium, unless CHROME_PATH points at a Chrome/Chromium).
const PW = process.env.PW_DIR || ".";
const { chromium: pw } = await import(PW + "/node_modules/playwright-core/index.mjs");
const chromium = process.env.CHROME_PATH ? { executablePath: async () => process.env.CHROME_PATH, args: [] } : (await import(PW + "/node_modules/@sparticuz/chromium/build/index.js")).default;
import { mkdirSync, writeFileSync } from "node:fs";
const [base, out] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const CART = JSON.stringify({ roundId: "R5", items: [{ product: "drop03", fit: "boxy", sleeve: "short", size: "M", qty: 1 }, { product: "drop02", fit: "regular", sleeve: "long", size: "L", qty: 2 }] });
const pages = [["home", "/"], ["home-terrain", "/home-terrain/"], ["woven-stride", "/woven-stride/"], ["cart-empty", "/cart/"], ["cart-items", "/cart/", CART], ["events", "/events/"], ["community", "/community/"]];
const vps = [[320, 844], [390, 844], [1440, 900]];
const b = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
await fetch(base + "/__fx?set=clubs&orders=open");
const report = [];
for (const [name, path, cart] of pages) for (const [w, hgt] of vps) {
  const ctx = await b.newContext({ viewport: { width: w, height: hgt }, deviceScaleFactor: 1, isMobile: w < 800, hasTouch: w < 800 });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  if (cart) await ctx.addInitScript((c) => { try { localStorage.setItem("norx-cart-v2", c); } catch {} }, cart);
  await p.goto(base + path, { waitUntil: "networkidle" }); await p.waitForTimeout(600);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: `${out}/${name}-${w}.png` });
  if (w !== 1440 || name === "home") await p.screenshot({ path: `${out}/${name}-${w}-full.png`, fullPage: true });
  const m = await p.evaluate(() => ({ overflow: document.documentElement.scrollWidth - innerWidth,
    firstImg: (() => { const im = [...document.querySelectorAll("main img")].find((i) => i.getBoundingClientRect().height > 80); return im ? Math.round(im.getBoundingClientRect().top) : null; })(),
    bar: (() => { const m = document.getElementById("mobileBar"); return m && !m.hidden && getComputedStyle(m).display !== "none" ? Math.round(m.getBoundingClientRect().top) : null; })() }));
  report.push({ name, w, ...m, errs });
  await ctx.close();
}
await b.close();
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 1));
console.log(report.map((r) => `${r.name}@${r.w} overflow=${r.overflow} img=${r.firstImg} bar=${r.bar} errs=${r.errs.length}`).join("\n"));
