import chromium from "/home/user/tools/node_modules/@sparticuz/chromium/build/index.js";
import { chromium as pw } from "/home/user/tools/node_modules/playwright-core/index.mjs";
const b = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args });
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL " + m); } };
const p = await b.newPage({ viewport: { width: 320, height: 740 }, isMobile: true, hasTouch: true });
for (const [port, mode] of [[8811, "empty"], [8812, "error"]]) {
  await p.goto("http://127.0.0.1:" + port + "/events/races/"); await p.waitForFunction(() => !/กำลังโหลด/.test(document.getElementById("rc-state").textContent));
  const t = await p.textContent("#rc-state");
  ok(await p.locator("#rc-filters").isHidden(), mode + " filters hidden");
  if (mode === "empty") ok(t === "ตอนนี้ยังไม่มีงานแข่งในปฏิทิน", "empty text " + t);
  else { ok(t.startsWith("โหลดปฏิทินไม่ได้ตอนนี้"), "error text " + t); const btn = p.locator("#rc-state .rc-btn"); ok((await btn.boundingBox()).height >= 44, "retry 44px"); await btn.tap(); await p.waitForFunction(() => /โหลดปฏิทินไม่ได้/.test(document.getElementById("rc-state").textContent)); }
  await p.screenshot({ path: "mode-" + mode + ".png" });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), mode + " no sideways");
}
console.log(fails ? fails + " fails" : "MODES OK"); await b.close();
