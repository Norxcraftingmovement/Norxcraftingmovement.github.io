// [Claude] 2 Jan 2027. Taps and looks for "วิ่งประจำวันนี้" at one screen size, at two fixed Chiang Rai times.
import chromium from "/home/user/tools/node_modules/@sparticuz/chromium/build/index.js";
import { chromium as pw } from "/home/user/tools/node_modules/playwright-core/index.mjs";
const [port, w, h, tag, mode = "ok"] = process.argv.slice(2); const B = "http://127.0.0.1:" + port;
const b = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL " + tag + ": " + m); } };
for (const [hm, when] of [["05:00", "วันนี้"], ["20:00", "พรุ่งนี้"]]) {
  const ctx = await b.newContext({ viewport: { width: +w, height: +h } }); const p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.clock.setFixedTime(new Date("2027-01-02T" + hm + ":00+07:00"));
  await p.goto(B + "/events/"); await p.waitForSelector("#club-today:not([hidden])", { timeout: 5000 }).catch(() => {});
  const box = p.locator("#club-today");
  ok(await box.isVisible(), when + ": box shows");
  ok((await box.locator(".ct-h").textContent()) === "วิ่งประจำ" + when, when + ": heading");
  const rows = await box.locator(".ct-list li").count();
  ok(when === "วันนี้" ? rows === 1 : rows === 2, when + ": rows " + rows);
  if (when === "วันนี้") ok((await box.locator(".ct-date").textContent()) === "เสาร์ 2 ม.ค.", "date Saturday");
  else ok((await box.locator(".ct-date").textContent()) === "อาทิตย์ 3 ม.ค.", "date Sunday");
  const over = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth); ok(!over, when + ": no sideways scroll");
  const small = await p.evaluate(() => [...document.querySelectorAll("#club-today a")].filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.textContent));
  ok(!small.length, when + ": 44px " + JSON.stringify(small));
  if (mode === "listfail") ok((await p.isVisible("#others .others-none")) && (await p.getAttribute("#others", "data-events")) === "unavailable", when + ": load warning still shows (Codex #145)");
  else ok(!(await p.isVisible("#others .others-none")), when + ": no 'no club runs' line beside the list");
  const all = box.locator(".ct-all"); ok((await all.getAttribute("href")) === "/events/clubs/", "all clubs link");
  if (when === "พรุ่งนี้") {
    const map = box.locator(".ct-map"); ok((await map.count()) === 1 && (await map.getAttribute("target")) === "_blank" && (await map.getAttribute("href")).includes("query=19.917000,99.795000"), "one map link (club B's pin)");
  }
  ok(!(await p.content()).includes("→"), "no arrows");
  await p.locator("#others").scrollIntoViewIfNeeded();
  await box.screenshot({ path: "/home/user/shots/today-" + tag + "-" + (when === "วันนี้" ? "today" : "tomorrow") + ".png" });
  await all.click(); await p.waitForURL(/\/events\/clubs\/$/); ok(true, "");
  ok(!errs.length, when + ": js errors " + JSON.stringify(errs));
  await ctx.close();
}
console.log(fails ? tag + " fails " + fails : tag + " ALL OK"); await b.close();
