import chromium from "/home/user/tools/node_modules/@sparticuz/chromium/build/index.js";
import { chromium as pw } from "/home/user/tools/node_modules/playwright-core/index.mjs";
const [port, w, h, tag, mode = "data"] = process.argv.slice(2); const B = "http://127.0.0.1:" + port;
const b = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
const errs = []; p.on("pageerror", (e) => errs.push(e.message));
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL " + tag + ": " + m); } };
const over = () => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
await p.goto(B + "/events/clubs/"); await p.waitForTimeout(700);
if (mode === "error") { ok((await p.textContent("#cb-state")).includes("โหลดรายชื่อคลับไม่ได้"), "error text"); ok(await p.isVisible("#cb-state button"), "retry button"); }
else if (mode === "empty") { ok((await p.textContent("#cb-state")).includes("ยังไม่มีคลับ"), "empty text"); ok(!(await p.isVisible("#cb-filters")), "no filters when empty"); }
else {
  ok((await p.locator(".cb-card").count()) === 3, "three cards");
  ok((await p.textContent("#cb-count")).includes("3 คลับ"), "count");
  ok(!(await over()), "no sideways scroll");
  const small = await p.evaluate(() => [...document.querySelectorAll("main a, main button")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 44 && !e.closest(".rc-note"); }).map((e) => e.textContent.trim().slice(0, 20)));
  ok(!small.length, "44px: " + JSON.stringify(small));
  ok(await p.locator(".cb-card").first().locator(".cb-logo img").isVisible(), "logo shown");
  ok((await p.locator(".cb-card").nth(2).locator(".cb-logo").textContent()) === "ค", "letter when no logo");
  ok((await p.locator(".cb-card").nth(2).textContent()).includes("ยังไม่ได้เช็กวันวิ่งประจำ"), "no schedule line");
  ok((await p.locator(".cb-card").first().locator(".cb-sched li").first().textContent()).startsWith("จันทร์ถึงศุกร์"), "days sorted, Mon-Fri label");
  ok((await p.locator(".cb-card").first().locator(".cb-sched li").nth(1).textContent()).startsWith("ทุกวันอาทิตย์"), "old one-day row still reads");
  ok((await p.locator(".cb-card").nth(1).locator(".cb-day").first().textContent()) === "ทุกวัน", "all seven = ทุกวัน");
  const map = p.locator(".cb-card").first().locator(".cb-map");
  ok((await map.count()) === 1 && (await map.getAttribute("href")).startsWith("https://www.google.com/maps/search/?api=1&query=19.907000,99.833000") && (await map.getAttribute("target")) === "_blank", "map link");
  ok((await p.locator(".cb-card").nth(1).locator(".cb-map").count()) === 0, "no pin, no map link");
  ok(await p.locator(".cb-next").first().isVisible(), "next run shown");
  const tapChip = async (f) => { await p.click(`[data-f="${f}"]`); };
  await tapChip("trail"); ok((await p.locator(".cb-card").count()) === 2, "trail = 2");
  ok((await p.getAttribute('[data-f="trail"]', "aria-pressed")) === "true" && (await p.getAttribute('[data-f=""]', "aria-pressed")) === "false", "chip states");
  await tapChip("xc"); ok((await p.locator(".cb-card").count()) === 1 && (await p.locator(".cb-card").first().textContent()).includes("ครอสคันทรี่"), "xc = 1");
  ok((await p.getAttribute('[data-f="xc"]', "aria-pressed")) === "true" && (await p.getAttribute('[data-f="trail"]', "aria-pressed")) === "false", "xc chip state");
  await tapChip("new"); ok((await p.locator(".cb-card").count()) === 1, "beginners = 1");
  await tapChip("road"); ok((await p.locator(".cb-card").count()) === 2, "road = 2");
  await tapChip(""); ok((await p.locator(".cb-card").count()) === 3, "all again");
  const fb = p.locator(".cb-links a").first(); ok((await fb.getAttribute("target")) === "_blank" && (await fb.getAttribute("rel")).includes("noopener"), "links open safely");
  ok(!(await p.content()).includes("→"), "no arrows");
  await p.screenshot({ path: "/home/user/shots/clubs-web-" + tag + ".png", fullPage: true });
}
ok(!errs.length, "js errors " + JSON.stringify(errs));
console.log(fails ? tag + " " + mode + " fails " + fails : tag + " " + mode + " ALL OK"); await b.close();
