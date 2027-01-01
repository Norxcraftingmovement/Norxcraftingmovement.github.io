// [Claude] 30 Dec 2026. Tap test for /admin/inbox/ (run with tests/ui/inbox-serve.mjs; needs a Chromium). Not part of node --test.
import chromium from "/home/user/tools/node_modules/@sparticuz/chromium/build/index.js";
import { chromium as pw } from "/home/user/tools/node_modules/playwright-core/index.mjs";
import { writeFileSync } from "node:fs";
const PORT = process.argv[2], [w, h, tag] = [+process.argv[3], +process.argv[4], process.argv[5]];
const U = "http://127.0.0.1:" + PORT;
const exe = await chromium.executablePath();
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL " + tag + " " + m); } };
const b = await pw.launch({ executablePath: exe, args: chromium.args });
const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: w < 800, isMobile: w < 800 });
const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => { if (m.type() === "error" && !/status of (400|422)/.test(m.text())) errs.push(m.text()); });
const tap = (loc) => (w < 800 ? loc.tap() : loc.click());
const noOverflow = async (m) => ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no sideways scroll " + m);
// menu badge on another admin page
await p.goto(U + "/admin/event-manager/"); await p.waitForFunction(() => [...document.querySelectorAll("[data-inbox-count]")].some((b) => !b.hidden));
ok((await p.locator("[data-inbox-count]").first().textContent()) === "6", "menu badge shows 6");
await p.goto(U + "/admin/inbox/"); await p.waitForSelector(".ib-card");
ok((await p.locator(".ib-card").count()) === 6, "six cards");
ok((await p.textContent("#summary")) === "2 งานบนเว็บมีข้อมูลใหม่ และ 4 งานใหม่รอตรวจ", "summary " + await p.textContent("#summary"));
const titles = await p.locator(".ib-title").allTextContents();
ok(titles[0] === "วิ่งเย็นคลับตัวอย่าง C" && titles[1] === "ฮาล์ฟตัวอย่าง บนเว็บแล้ว", "live news first: " + titles.slice(0, 2));
await noOverflow("start");
await p.screenshot({ path: tag + "-1-all.png", fullPage: true });
// chips
const chip = (t) => p.locator("#chips button", { hasText: t });
ok((await chip("บทความ").count()) === 0, "no article chip when no article waits (แมน \"ทำไมมีศูนย์\", 1 Jan 2027)");
await tap(chip("งานแข่ง")); ok((await p.locator(".ib-card").count()) === 3, "race filter 3");
ok((await chip("งานแข่ง").getAttribute("aria-pressed")) === "true", "race chip pressed");
await tap(chip("นัดวิ่ง")); ok((await p.locator(".ib-card").count()) === 3, "run filter 3");
await tap(chip("ทั้งหมด")); ok((await p.locator(".ib-card").count()) === 6, "all again");
// live race card: table with 2 rows + kept note + warning
const live = p.locator(".ib-card", { hasText: "ฮาล์ฟตัวอย่าง" });
ok((await live.locator("tbody tr").count()) === 2, "live race 2 changed rows");
ok((await live.textContent()).includes("สถานที่: แก้เองไว้แล้ว ระบบไม่ทับ"), "kept note");
ok((await live.textContent()).includes("กดใช้แล้วหน้าเว็บเปลี่ยนทันที"), "live warning");
ok((await live.textContent()).includes("650 บาท") && (await live.textContent()).includes("ยังไม่รู้"), "now/new values");
// cancelled club card
const can = p.locator(".ib-card", { hasText: "วิ่งเย็นคลับตัวอย่าง C" });
ok((await can.textContent()).includes("คลับโพสต์ว่ายกเลิกนัดนี้"), "cancel note");
ok((await can.locator("button").first().textContent()) === "เอาออกจากเว็บ", "cancel button label");
// new race card: unknown line and source
const nr = p.locator(".ib-card", { hasText: "มาราธอนตัวอย่าง" });
ok((await nr.textContent()).includes("ยังไม่รู้เวลาปล่อยตัว ค่าสมัคร และวันปิดรับสมัคร"), "unknown line");
ok((await nr.locator(".ib-src a").getAttribute("href")) === "https://example.com/race-a", "source link");
ok((await nr.textContent()).includes("42.2K 21.1K 10.5K 5K"), "distances " + await nr.locator(".ib-meta").textContent());
// stale warning
ok((await p.locator(".ib-card", { hasText: "เช็กนานแล้ว" }).textContent()).includes("เช็กล่าสุดเกิน 14 วันแล้ว"), "stale warning");
// form card: edit is a link to Event Manager
const fc = p.locator(".ib-card", { hasText: "วิ่งริมน้ำจากฟอร์ม" });
ok((await fc.textContent()).includes("จากฟอร์ม") && (await fc.textContent()).includes("ฟอร์มส่งนัดวิ่งบนเว็บ"), "form tags");
ok((await fc.locator("a", { hasText: "แก้ก่อน" }).getAttribute("href")).startsWith("/admin/event-manager/?id="), "form edit link");
// race editor: open, cancel
await tap(nr.locator("button", { hasText: "แก้ก่อน" }));
ok(await nr.locator(".ib-edit").isVisible(), "editor opens");
ok(await p.evaluate(() => document.activeElement?.type === "time"), "focus on start time");
await noOverflow("editor");
await p.screenshot({ path: tag + "-2-editor.png", fullPage: true });
await tap(nr.locator("button", { hasText: "ยกเลิก" }));
ok((await nr.locator(".ib-edit").count()) === 0, "editor closes on cancel");
// editor: bad distance then good save
await tap(nr.locator("button", { hasText: "แก้ก่อน" }));
await nr.locator("input[id$='-distances']").fill("42 ห้า");
await tap(nr.locator("button", { hasText: "บันทึก" }));
ok((await nr.locator(".ib-warn").textContent()).includes("ระยะใส่เป็นตัวเลข"), "bad distance message");
await nr.locator("input[id$='-distances']").fill("42.195 21.1");
await nr.locator("input[id$='-startTime']").fill("04:30");
await nr.locator("input[id$='-priceNote']").fill("1,200 บาท");
await tap(nr.locator("button", { hasText: "บันทึก" }));
await p.waitForFunction(() => /บันทึกแล้ว/.test(document.getElementById("notice").textContent));
const nr2 = p.locator(".ib-card", { hasText: "มาราธอนตัวอย่าง" });
ok((await nr2.locator(".ib-meta").textContent()).includes("42.2K 21.1K"), "saved distances show");
ok((await nr2.textContent()).includes("ยังไม่รู้วันปิดรับสมัคร"), "unknown line updates to one item");
ok((await p.locator(".ib-card").count()) === 6, "edit keeps the item in the inbox");
// poster: needs the owner's tick, then shows a tag; can be taken off again
{
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  writeFileSync("/tmp/" + tag + "-poster.png", png);
  const rc = () => p.locator(".ib-card", { hasText: "มาราธอนตัวอย่าง" });
  await tap(rc().locator("button", { hasText: "แก้ก่อน" }));
  ok((await rc().locator("input[id$='-credit']").inputValue()) === "", "credit empty when no owner name");
  await rc().locator("input[type=file]").setInputFiles("/tmp/" + tag + "-poster.png");
  ok(await rc().locator(".ib-thumb").isVisible(), "chosen poster shows a preview");
  ok(await rc().locator("button", { hasText: "เอารูปออก" }).isHidden(), "no remove button before a poster is saved");
  await tap(rc().locator("button", { hasText: "บันทึก" }));
  ok((await rc().locator(".ib-warn").textContent()).includes("ติ๊กว่าเจ้าของงานอนุญาต"), "no tick -> message");
  await rc().locator("input[id$='-credit']").fill("ทีมงานตัวอย่าง");
  await tap(rc().locator(".ib-ok span"));
  ok(await rc().locator(".ib-ok input").isChecked(), "tapping the words ticks the box");
  ok(await rc().locator(".ib-warn").isHidden(), "message clears after the tick");
  await noOverflow("poster");
  await p.screenshot({ path: tag + "-6-poster.png", fullPage: true });
  await p.evaluate(() => { document.getElementById("notice").textContent = ""; });
  await tap(rc().locator("button", { hasText: "บันทึก" }));
  await p.waitForFunction(() => /บันทึกแล้ว/.test(document.getElementById("notice").textContent));
  ok((await rc().textContent()).includes("มีโปสเตอร์แล้ว"), "poster tag after save");
  await tap(rc().locator("button", { hasText: "แก้ก่อน" }));
  ok((await rc().locator("input[id$='-credit']").inputValue()) === "ทีมงานตัวอย่าง", "credit kept");
  ok(await rc().locator(".ib-ok input").isChecked(), "tick kept");
  await p.waitForFunction(() => { const i = document.querySelector(".ib-thumb"); return i && i.complete && i.naturalWidth > 0; });
  await tap(rc().locator("button", { hasText: "เอารูปออก" }));
  ok((await rc().locator("button", { hasText: "เก็บรูปไว้" }).count()) === 1, "remove toggles to keep");
  await p.evaluate(() => { document.getElementById("notice").textContent = ""; });
  await tap(rc().locator("button", { hasText: "บันทึก" }));
  await p.waitForFunction(() => /บันทึกแล้ว/.test(document.getElementById("notice").textContent));
  ok(!(await rc().textContent()).includes("มีโปสเตอร์แล้ว"), "poster tag gone after remove");
}
// archive: confirm then cancel, then archive
const cb = p.locator(".ib-card", { hasText: "วิ่งเช้าคลับตัวอย่าง B" });
await tap(cb.locator("button", { hasText: "ไม่ใช้" }));
ok((await cb.textContent()).includes("ไม่ใช้งานนี้ใช่ไหม"), "archive asks on card");
await p.screenshot({ path: tag + "-3-confirm.png", fullPage: true });
await tap(cb.locator("button", { hasText: "ยกเลิก" }));
ok((await cb.locator("button", { hasText: "แสดงบนเว็บ" }).count()) === 1, "confirm cancel restores buttons");
await tap(cb.locator("button", { hasText: "ไม่ใช้" })); await tap(cb.locator("button.danger", { hasText: "ไม่ใช้" }));
await p.waitForFunction(() => /ไม่ใช้งานนี้แล้ว/.test(document.getElementById("notice").textContent));
ok((await p.locator(".ib-card").count()) === 5, "archived leaves inbox");
// publish a new race
await tap(nr2.locator("button", { hasText: "แสดงบนเว็บ" }));
await p.waitForFunction(() => /แสดงบนเว็บแล้ว/.test(document.getElementById("notice").textContent));
ok((await p.locator(".ib-card").count()) === 4, "published leaves inbox");
// apply news on the live race, skip the cancel
await tap(live.locator("button", { hasText: "ใช้ข้อมูลใหม่" }));
await p.waitForFunction(() => /ใช้ข้อมูลใหม่แล้ว/.test(document.getElementById("notice").textContent));
await tap(can.locator("button", { hasText: "ข้ามไปก่อน" }));
await p.waitForFunction(() => /ข้ามข้อมูลใหม่แล้ว/.test(document.getElementById("notice").textContent));
ok((await p.locator(".ib-card").count()) === 2, "two left after apply and skip");
ok((await p.textContent("#total")) === "2", "count updates");
// server agrees
const srv = await p.evaluate(async () => (await (await fetch("/api/admin/event-manager/inbox")).json()).items.length);
ok(srv === 2, "server inbox 2, got " + srv);
const ev = await p.evaluate(async () => (await (await fetch("/api/admin/event-manager")).json()).events);
const lr = ev.find((e) => e.content.title === "ฮาล์ฟตัวอย่าง บนเว็บแล้ว");
ok(lr.content.startTime === "05:30" && lr.content.priceNote === "650 บาท" && lr.content.place === "สนามตัวอย่าง ประตู 2", "applied news kept owner venue");
ok(ev.find((e) => e.content.title.startsWith("มาราธอนตัวอย่าง")).status === "published", "race published");
// a published race opened from นัดวิ่ง gets its own edit card
{
  const rid = ev.find((e) => e.content.title.startsWith("มาราธอนตัวอย่าง")).id;
  await p.goto(U + "/admin/inbox/?race=" + rid); await p.waitForSelector("#solo:not([hidden]) .ib-card");
  const sc = p.locator("#solo .ib-card");
  ok((await sc.textContent()).includes("บนเว็บ") && (await sc.locator("button", { hasText: "แก้" }).count()) === 1, "solo race card");
  ok((await sc.locator("button", { hasText: "แสดงบนเว็บ" }).count()) === 0, "no publish on a live race");
  await tap(sc.locator("button", { hasText: "แก้" })); ok(await sc.locator(".ib-poster").isVisible(), "solo editor has poster");
  await tap(sc.locator("button", { hasText: "ยกเลิก" }));
  await noOverflow("solo");
  await p.goto(U + "/admin/event-manager/"); await p.waitForSelector("#list li");
  await tap(p.locator("#list li button", { hasText: "มาราธอนตัวอย่าง" }));
  await p.waitForURL(/\/admin\/inbox\/\?race=/); ok(true, "event manager opens race editor");
  await p.goto(U + "/admin/inbox/"); await p.waitForSelector(".ib-card");
}
// file import: dry look then import
const file = { schema: "norx-intake-v1", batchId: "file-" + tag, generatedAt: new Date().toISOString(), items: [
  { kind: "race", id: "race-file-" + tag, title: "งานจากไฟล์ " + tag, organizer: null, raceType: "road", date: "2027-04-04", endDate: null, startTime: "05:00", venue: null, district: null, province: "เชียงราย",
    distances: [10], distanceBasis: "exact", registrationUrl: "https://example.com/f", registrationStatus: "open", registrationDeadline: null, priceNote: null, eventStatus: "scheduled", previousDate: null,
    checkedAt: new Date().toISOString(), evidenceStatus: "SUPPORTED", evidence: [{ url: "https://example.com/f", sourceType: "official-registration", checkedAt: new Date().toISOString() }] },
  { kind: "race", id: "race-lead-" + tag, title: "lead", raceType: "road", date: "2027-04-05", distances: [5], registrationUrl: "https://www.runlah.com/x", checkedAt: new Date().toISOString(), evidenceStatus: "PARTIAL",
    evidence: [{ url: "https://www.runlah.com/x", sourceType: "secondary", checkedAt: new Date().toISOString() }] }] };
writeFileSync("/tmp/" + tag + "-file.json", JSON.stringify(file));
await p.setInputFiles("#file", "/tmp/" + tag + "-file.json");
await p.waitForSelector("#file-box:not([hidden])");
ok((await p.textContent("#file-sum")).includes("เข้ากล่องรอตรวจ 1") && (await p.textContent("#file-sum")).includes("พักไว้ 1"), "dry summary " + await p.textContent("#file-sum"));
ok((await p.locator(".ib-card").count()) === 2, "dry look adds nothing");
await noOverflow("file");
await p.screenshot({ path: tag + "-4-file.png", fullPage: true });
await tap(p.locator("#file-go"));
await p.waitForFunction(() => /นำเข้าแล้ว/.test(document.getElementById("notice").textContent));
ok((await p.locator(".ib-card").count()) === 3, "import adds one card");
// cancel path of file box
await p.setInputFiles("#file", "/tmp/" + tag + "-file.json"); await p.waitForSelector("#file-box:not([hidden])");
ok(await p.isDisabled("#file-go"), "nothing new -> import disabled");
await tap(p.locator("#file-cancel")); ok(await p.isHidden("#file-box"), "file box closes");
// tap targets
const small = await p.evaluate(() => [...document.querySelectorAll("main button, main a.btn")].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 44).map((b) => b.textContent));
ok(!small.length, "all buttons >= 44px: " + small);
await noOverflow("end");
await p.screenshot({ path: tag + "-5-end.png", fullPage: true });
ok(!errs.length, "js errors " + errs.join(" | "));
await b.close();
console.log(tag + (fails ? " fails " + fails : " ALL OK"));
