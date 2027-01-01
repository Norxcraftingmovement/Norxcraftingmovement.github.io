// [Claude] 1 Jan 2027. Journal screenshots + layout probes at 360/390/430/768/1440.
// PW_DIR=<folder with node_modules/playwright-core and @sparticuz/chromium> node tests/browser/journal-shots.mjs <base> <outdir> [query]
const PW = process.env.PW_DIR || ".";
const { chromium: pw } = await import(PW + "/node_modules/playwright-core/index.mjs");
const chromium = process.env.CHROME_PATH ? { executablePath: async () => process.env.CHROME_PATH, args: [] } : (await import(PW + "/node_modules/@sparticuz/chromium/build/index.js")).default;
import { mkdirSync, writeFileSync } from "node:fs";
const [base, out, query = "?demo=journal"] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const pages = [["list", "/journal/"], ["list-safety", "/journal/", "&c=safety"], ["spots13", "/journal/chiang-rai-13-trail-training-spots/"], ["heat", "/journal/heatstroke-runners-warning-signs/"],
  ["15k-21k", "/journal/first-trail-race-by-elevation/"], ["pm25", "/journal/running-pm25-haze-season/"], ["solo", "/journal/solo-trail-run-safety-plan/"], ["dplus", "/journal/trail-race-info-dplus-cutoff/"]];
const vps = (process.env.W || "360,390,430,768,1440").split(",").map(Number);
const b = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
const report = [];
for (const [name, path, extra = ""] of pages) for (const w of vps) {
  const ctx = await b.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, deviceScaleFactor: 1, isMobile: w < 800, hasTouch: w < 800 });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await p.goto(base + path + query + extra, { waitUntil: "networkidle" }); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
  await p.screenshot({ path: `${out}/${name}-${w}.png` });
  if (!process.env.NOFULL) await p.screenshot({ path: `${out}/${name}-${w}-full.png`, fullPage: true });
  const m = await p.evaluate(() => {
    const over = document.documentElement.scrollWidth - innerWidth;
    const wide = [...document.querySelectorAll("main *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 3).map((e) => e.tagName + "." + e.className);
    const body = document.querySelector(".jn-body p"), cs = body && getComputedStyle(body);
    const col = document.querySelector(".jn-body");
    const firstCard = document.querySelector(".jn-card");
    const small = [...document.querySelectorAll("main a, main button")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height < 24 && !e.closest(".jn-card,.jn-rcard,.jn-src li,.jn-body p,.jn-body li"); }).map((e) => e.textContent.trim().slice(0, 20));
    return { over, wide, font: cs && cs.fontSize + "/" + cs.lineHeight + " " + cs.fontFamily.split(",")[0], colW: col && Math.round(col.getBoundingClientRect().width),
      firstCardTop: firstCard && Math.round(firstCard.getBoundingClientRect().top + scrollY), ledeTop: (() => { const l = document.querySelector(".jn-lede"); return l && Math.round(l.getBoundingClientRect().top + scrollY); })(), small };
  });
  report.push({ name, w, ...m, errs });
  await ctx.close();
}
await b.close();
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 1));
console.log(report.map((r) => `${r.name}@${r.w} over=${r.over} font=${r.font} col=${r.colW} card=${r.firstCardTop} lede=${r.ledeTop} wide=${r.wide.join(",")} small=${r.small.join("|")} errs=${r.errs.length}`).join("\n"));
