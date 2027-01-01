// [Claude] 1 Jan 2027. Taps for the Codex web-audit fixes in the back office (03 04 05 06 07 10 11 19 20) at one width.
// Harnesses (made-up data, in memory): orders-audit-serve.mjs on ORD, inbox-serve.mjs (ART=1 IDEAS=1) on IB, clubs-serve.mjs on CL.
// Usage: node tests/ui/audit-0101-tap.mjs <ORD> <IB> <CL> <width> <height>
import chromium from "/home/user/tools/node_modules/@sparticuz/chromium/build/index.js";
import { chromium as pw } from "/home/user/tools/node_modules/playwright-core/index.mjs";
const [ORD, IB, CL, w, h] = process.argv.slice(2), tag = "@" + w;
const b = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
let fails = 0, passes = 0; const ok = (c, m) => { if (c) passes++; else { fails++; console.log("FAIL " + tag + " " + m); } };
const page = async () => { const p = await b.newPage({ viewport: { width: +w, height: +h }, hasTouch: +w < 700 }); p.errs = []; p.on("pageerror", (e) => p.errs.push(e.message)); return p; };
const over = (p) => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
// ---- orders: #11 partial list and load more, search finds the oldest, #03 status filter, #10 CSV scope ----
{
  const p = await page(), U = "http://127.0.0.1:" + ORD;
  await p.goto(U + "/admin/orders/"); await p.waitForSelector("#orders li:not(.muted)");
  ok(await p.isVisible("#partial") && (await p.textContent("#partialText")).includes("จาก 524"), "11 says it shows part: " + (await p.textContent("#partialText")));
  // Codex review on #142: a page asked for before the round changed is dropped, not added under the new round
  await p.route("**/api/admin/orders?*offset=*", async (r) => { await new Promise((z) => setTimeout(z, 1200)); await r.continue(); });
  await p.click("#loadMore"); await p.selectOption("#round", "ROUND-000"); await p.waitForTimeout(2500);
  ok(!(await p.locator("#orders li strong").allTextContents()).some((t) => t.startsWith("NORX-OLD")), "11 late page of the old round is dropped");
  await p.unroute("**/api/admin/orders?*offset=*"); await p.selectOption("#round", ""); await p.waitForSelector("#partial:not([hidden])");
  // Codex review round 3: "โหลดเพิ่ม" pressed while a new round is still loading asks for no page of the new round from the old offset
  const offs = []; p.on("request", (r) => { const u = new URL(r.url()); if (u.pathname === "/api/admin/orders" && u.searchParams.get("offset")) offs.push(u.searchParams.get("round") + "@" + u.searchParams.get("offset")); });
  await p.route("**/api/admin/orders?*round=ROUND-000*", async (r) => { await new Promise((z) => setTimeout(z, 1200)); await r.continue(); });
  await p.click("#loadMore"); await p.waitForFunction(() => document.getElementById("partial").hidden);
  await p.selectOption("#round", "ROUND-000"); await p.click("#loadMore", { force: true }).catch(() => {}); await p.waitForTimeout(2500);
  ok(!offs.some((x) => x.startsWith("ROUND-000@")), "11 no page of the new round from the old offset " + JSON.stringify(offs));
  await p.unroute("**/api/admin/orders?*round=ROUND-000*"); await p.selectOption("#round", ""); await p.waitForSelector("#partial:not([hidden])");
  await p.click("#loadMore"); await p.waitForFunction(() => document.getElementById("partial").hidden);
  ok(true, "11 load more reaches all 524");
  await p.fill("#q", "OLD0520"); await p.waitForFunction(() => [...document.querySelectorAll("#orders li strong")].some((e) => e.textContent === "NORX-OLD0520"));
  ok((await p.locator("#orders li strong").allTextContents()).includes("NORX-OLD0520"), "11 search finds the oldest clone");
  // Codex review on #142: a second search typed while the first is still loading still ends on the second one's result
  await p.route("**/api/admin/orders?*", async (r) => { if (r.request().url().includes("q=OLD0001")) await new Promise((z) => setTimeout(z, 900)); await r.continue(); });
  await p.fill("#q", "OLD0001"); await p.waitForTimeout(500); await p.fill("#q", "OLD0519"); await p.waitForTimeout(2500);
  ok((await p.locator("#orders li strong").allTextContents()).includes("NORX-OLD0519"), "11 the newest search wins");
  await p.unroute("**/api/admin/orders?*");
  await p.fill("#q", ""); await p.waitForTimeout(600);
  await p.click("#moreFilter summary"); ok((await p.textContent("#moreFilter summary")).trim() === "กรองสถานะออเดอร์", "03 filter name");
  await p.selectOption("#status", "ยกเลิก"); await p.waitForFunction(() => [...document.querySelectorAll("#orders li strong")].some((e) => e.textContent === "NORX-OLDCANCEL"));
  ok(await p.isHidden("#stepTabs"), "03 step tabs step aside while a status filter is on");
  ok(!(await p.textContent("#orders")).includes("ทุกออเดอร์เสร็จแล้ว"), "03 no 'all done' under a filter");
  ok(new URL(p.url()).searchParams.get("status") === "ยกเลิก", "03 filter kept in the address");
  // CSV: dialog names the scope and the count, cancel downloads nothing
  await p.click("#csv"); await p.waitForSelector("#dlg[open]");
  ok((await p.textContent("#dlgT")).includes("ส่งออก 1 ออเดอร์"), "10 CSV count: " + (await p.textContent("#dlgT")));
  const txt = await p.textContent("#dlgP"); ok(txt.includes("สถานะ ยกเลิก") && txt.includes("ไม่รวมออเดอร์ทดสอบ") && txt.includes("ที่อยู่"), "10 CSV scope and PII note");
  // (this headless Chromium raises no download event, so the file the page asks for is read on its way)
  // (this headless Chromium raises no download event and route() misses some download navigations, so the test notes the
  // address the page asked for and reads that same address itself)
  let asked = null; p.on("request", (r) => { if (r.url().includes("/export.csv")) asked = r.url(); });
  await p.click("#dlgNo"); await p.waitForTimeout(300); ok(!asked, "10 cancel downloads nothing");
  await p.click("#csv"); await p.waitForSelector("#dlg[open]"); await p.click("#dlgOk");
  for (let i = 0; i < 100 && !asked; i++) await p.waitForTimeout(100);
  const res = asked ? await fetch(asked) : null, body = res ? await res.text() : "";
  ok(/attachment/.test(res?.headers.get("content-disposition") || ""), "10 CSV comes as a file");
  ok(body.trimEnd().split("\r\n").length === 2 && body.includes("NORX-OLDCANCEL") && !body.includes("NORX-OLD0001"), "10 CSV holds only the filtered order");
  // empty filter: says "ไม่พบ…ตรงกับตัวกรอง" with a clear button that brings the list back
  await p.fill("#q", "ไม่มีชื่อนี้แน่นอน"); await p.waitForTimeout(700);
  ok((await p.textContent("#orders")).includes("ไม่พบออเดอร์ที่ตรงกับตัวกรอง"), "03 empty filter message");
  await p.click("#orders .empty-filter button"); await p.waitForSelector("#stepTabs:not([hidden])");
  ok((await p.inputValue("#q")) === "" && (await p.inputValue("#status")) === "", "03 clear empties both filters");
  ok(!(await over(p)), "orders no sideways scroll");
  ok(!p.errs.length, "orders page errors " + p.errs.join(" | "));
  await p.close();
}
// ---- articles #06: list fails first, then works ----
{
  const p = await page(), U = "http://127.0.0.1:" + IB; let fail = true;
  await p.route((u) => u.pathname === "/api/admin/journal", (r) => (fail && r.request().method() === "GET" ? r.fulfill({ status: 500, json: { ok: false, error: "QA" } }) : r.continue()));
  await p.goto(U + "/admin/inbox/articles/"); await p.waitForSelector("#arts-empty:not([hidden])");
  const t = await p.textContent("#arts-empty"); ok(t.includes("โหลดรายการบทความไม่ได้") && !t.includes("ยังไม่มีบทความบนเว็บ"), "06 failed read is not 'no articles': " + t);
  ok(await p.isHidden("#arts-total"), "06 no zero total");
  const live = await p.locator('[data-jcount="live"]').first(); ok(!(await live.count()) || (await live.isHidden()) || (await live.textContent()) !== "0", "06 count beside บทความ is not 0");
  fail = false; await p.click("#arts-empty button"); await p.waitForSelector("#arts-list li");
  ok(await p.isHidden("#arts-empty"), "06 retry shows the list");
  ok(!p.errs.length, "articles page errors " + p.errs.join(" | "));
  await p.close();
}
// ---- inbox #19: the chip goes into the address and survives a reload ----
{
  const p = await page(), U = "http://127.0.0.1:" + IB;
  await p.goto(U + "/admin/inbox/?type=article"); await p.waitForSelector("#chips button");
  await p.locator("#chips button", { hasText: "งานแข่ง" }).click();
  ok(new URL(p.url()).searchParams.get("type") === "race", "19 address says race");
  await p.reload(); await p.waitForSelector("#chips button[aria-pressed=true]");
  ok((await p.locator("#chips button[aria-pressed=true]").textContent()).startsWith("งานแข่ง"), "19 reload keeps งานแข่ง");
  await p.locator("#chips button", { hasText: "ทั้งหมด" }).click(); ok(!new URL(p.url()).searchParams.has("type"), "19 ทั้งหมด clears it");
  await p.close();
}
// ---- ideas #07: typed text is not lost by opening another idea ----
{
  const p = await page(), U = "http://127.0.0.1:" + IB;
  await p.goto(U + "/admin/inbox/ideas/"); await p.waitForSelector("#ideas li");
  await p.fill("#f-title", "ไอเดียที่พิมพ์ค้างไว้");
  let asked = 0; p.on("dialog", (d) => { asked++; d.dismiss(); });
  await p.locator("#ideas li button", { hasText: "แก้ไข" }).first().click();
  ok(asked === 1 && (await p.inputValue("#f-title")) === "ไอเดียที่พิมพ์ค้างไว้", "07 asks and keeps the typed text");
  p.removeAllListeners("dialog"); p.on("dialog", (d) => d.accept());
  await p.locator("#ideas li button", { hasText: "แก้ไข" }).first().click();
  ok((await p.inputValue("#f-title")) !== "ไอเดียที่พิมพ์ค้างไว้", "07 yes opens the other idea");
  ok(!p.errs.length, "ideas page errors " + p.errs.join(" | "));
  await p.close();
}
// ---- stats #05: a failed 30-day load keeps the 7-day numbers and says so ----
{
  const p = await page(), U = "http://127.0.0.1:" + IB;
  await p.route("**/api/admin/stats?*", (r) => (r.request().url().includes("days=30") ? r.fulfill({ status: 500, json: { ok: false, error: "QA" } }) : r.continue()));
  await p.goto(U + "/admin/stats/"); await p.waitForTimeout(900);
  await p.click("[data-days='30']"); await p.waitForSelector("#notice:not([hidden])");
  ok((await p.getAttribute("[data-days='7']", "aria-pressed")) === "true" && (await p.getAttribute("[data-days='30']", "aria-pressed")) === "false", "05 pressed button goes back to 7 วัน");
  ok((await p.textContent("#notice")).includes("ยังแสดงข้อมูล 7 วัน"), "05 says which range is on screen: " + (await p.textContent("#notice")));
  ok(await p.isVisible("#notice button"), "05 retry button");
  await p.close();
}
// ---- clubs #04 #20: club saved but logo failed, the next บันทึก updates it (no second POST) ----
{
  const p = await page(), U = "http://127.0.0.1:" + CL; let posts = 0, logoFail = true;
  await p.route("**/api/admin/event-manager/clubs", (r) => { if (r.request().method() === "POST") posts++; return r.continue(); });
  await p.route("**/api/admin/event-manager/clubs/*/logo", (r) => (logoFail && r.request().method() === "POST" ? r.fulfill({ status: 500, json: { ok: false, error: "QA" } }) : r.continue()));
  await p.goto(U + "/admin/event-manager/clubs/"); await p.waitForSelector("#list li"); const before = await p.locator("#list li").count();
  await p.click("#add"); await p.fill("#name", "คลับทดสอบโลโก้"); await p.fill("#slug", "qa-logo"); await p.check("#logoOk");
  await p.click("#add-day"); const del = p.locator("#sched li button");
  ok((await del.textContent()) === "ลบวันวิ่งนี้" && (await del.getAttribute("aria-label")).includes("ออกจากตาราง"), "20 row button label: " + (await del.getAttribute("aria-label")));
  await p.setInputFiles("#logo-file", { name: "l.jpg", mimeType: "image/jpeg", buffer: Buffer.from([255, 216, 255, 224, 0, 16, 1, 2, 255, 217]) });
  await p.click("#save"); await p.waitForSelector("#form-err:not([hidden])");
  ok((await p.textContent("#form-err")).includes("บันทึกข้อมูลคลับแล้ว แต่ยังเปลี่ยนโลโก้ไม่ได้"), "04 says the club is saved and only the logo failed");
  ok((await p.locator("#list li").count()) === before + 1, "04 club is in the list at once");
  ok(await p.locator("#slug").evaluate((e) => e.readOnly), "04 form now edits the saved club");
  logoFail = false; await p.click("#save"); await p.waitForSelector("#editor", { state: "hidden" });
  ok(posts === 1, "04 one create only (POST count " + posts + ")");
  ok((await p.locator("#list li").count()) === before + 1, "04 still one club");
  ok(!p.errs.length, "clubs page errors " + p.errs.join(" | "));
  await p.close();
}
await b.close();
console.log(tag + " " + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
