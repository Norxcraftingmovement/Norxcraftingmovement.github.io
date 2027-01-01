// [Claude] 1 Jan 2027. Tap test for /admin/inbox/ideas/ (run tests/ui/inbox-serve.mjs with IDEAS=1; needs a Chromium). Not part of node --test.
import chromium from "/home/user/tools/node_modules/@sparticuz/chromium/build/index.js";
import { chromium as pw } from "/home/user/tools/node_modules/playwright-core/index.mjs";
const PORT = process.argv[2], [w, h, tag] = [+process.argv[3], +process.argv[4], process.argv[5]];
const U = "http://127.0.0.1:" + PORT;
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL " + tag + " " + m); } };
const b = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args });
const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: w < 800, isMobile: w < 800 });
const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => { if (m.type() === "error" && !/status of (400|404|409|422)/.test(m.text())) errs.push(m.text()); });
const tap = (loc) => (w < 800 ? loc.tap() : loc.click());
const noOverflow = async (m) => ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no sideways scroll " + m);
const small = async () => p.evaluate(() => [...document.querySelectorAll(".ji-main button, .ji-main a.btn")].filter((e) => e.offsetParent)
  .map((e) => e.getBoundingClientRect()).filter((r) => r.height < 44 || r.width < 44).length);
const rows = () => p.locator("#ideas .ji-row");
const row = (t) => rows().filter({ hasText: t });
const filter = (t) => p.locator("#filters button", { hasText: t });

await p.goto(U + "/admin/inbox/ideas/"); await p.waitForSelector("#ideas .ji-row");
ok(/ไอเดียบทความ/.test(await p.textContent("h1")), "heading");
ok(/^ไอเดียบทความ/.test(await p.locator(".ji-tabs a[aria-current=page]").textContent()), "current tab");
ok((await p.locator('.ji-tabs [data-jcount="ideas"]').textContent()) === String(await rows().count()), "ideas tab shows how many ideas: " + await p.locator('.ji-tabs [data-jcount="ideas"]').textContent());
ok((await p.getAttribute(".ji-tabs a >> nth=0", "href")) === "/admin/inbox/?type=article", "tab to articles waiting");
ok(/รอบถัดไปคือเช้าวัน(จันทร์|พฤหัส)/.test(await p.textContent("#next-run")), "next run shown: " + await p.textContent("#next-run"));
ok((await rows().count()) === 5, "five ideas: " + await rows().count());
ok(/ทั้งหมด 5/.test(await filter("ทั้งหมด").textContent()) && /รอเขียน 2/.test(await filter("รอเขียน").textContent()) && /รอตรวจ 2/.test(await filter("รอตรวจ").textContent()) && /ขึ้นเว็บแล้ว 1/.test(await filter("ขึ้นเว็บแล้ว").textContent()), "filter counts");
ok((await row("ดอยปางขอน").locator(".ji-st").textContent()) === "ขึ้นเว็บแล้ว", "live state");
ok((await row("ดอยปางขอน").locator("a.btn").getAttribute("href")).startsWith("/journal/"), "live opens the article");
ok((await row("ซ้อมขึ้นเขา").locator(".ji-st").textContent()) === "ส่งกลับให้แก้" && /เพิ่มเรื่องเดินขึ้นชัน/.test(await row("ซ้อมขึ้นเขา").textContent()), "returned with note");
ok((await row("ขวดน้ำ").locator(".ji-st").textContent()) === "รอแมนตรวจ" && (await row("ขวดน้ำ").locator("a.btn").textContent()) === "อ่านร่าง", "review links to the draft");
ok((await row("ดอยช้างมูบ").locator("button").count()) === 2, "waiting idea: edit and remove");
ok((await row("ดอยปางขอน").locator("button").count()) === 0, "written idea: no edit or remove");
ok((await small()) === 0, "44px targets " + await small());
await noOverflow("list");
await p.screenshot({ path: "/home/user/shots/ji-" + tag + "-1.png", fullPage: true });

// filters
await tap(filter("รอเขียน")); ok((await rows().count()) === 2 && (await filter("รอเขียน").getAttribute("aria-pressed")) === "true", "filter waiting");
await tap(filter("ขึ้นเว็บแล้ว")); ok((await rows().count()) === 1, "filter live");
await tap(filter("ทั้งหมด")); ok((await rows().count()) === 5, "filter all");

// form: empty title, kind chip toggles, author pick
await tap(p.locator("#send"));
ok(/พิมพ์หัวข้อ/.test(await p.textContent("#notice")) && await p.evaluate(() => document.activeElement?.id === "f-title"), "empty title stops and focuses");
const kind = (t) => p.locator("#kinds button", { hasText: t }), who = (t) => p.locator("#authors button", { hasText: t });
ok((await who("NORX").getAttribute("aria-pressed")) === "true", "NORX byline by default");
await tap(kind("เส้นทาง")); ok((await kind("เส้นทาง").getAttribute("aria-pressed")) === "true", "kind on");
await tap(kind("เส้นทาง")); ok((await kind("เส้นทาง").getAttribute("aria-pressed")) === "false", "kind taps off again");
await tap(kind("อุปกรณ์")); ok((await kind("อุปกรณ์").getAttribute("aria-pressed")) === "true" && (await kind("เส้นทาง").getAttribute("aria-pressed")) === "false", "one kind at a time");
await tap(who("แมน")); ok((await who("แมน").getAttribute("aria-pressed")) === "true" && (await who("NORX").getAttribute("aria-pressed")) === "false", "byline แมน");
await p.fill("#f-link", "http://not-secure.example/");
await p.fill("#f-title", "รองเท้าวิ่งเทรลคู่แรก");
await tap(p.locator("#send"));
await p.waitForFunction(() => /https/.test(document.getElementById("notice").textContent));
ok((await rows().count()) === 5, "bad link: nothing added");
await p.fill("#f-link", "https://example.com/shoe?utm_source=x");
await p.fill("#f-note", "เล่าว่าเลือกยังไง ดอกยาง ไซส์");
await tap(p.locator("#send"));
await p.waitForFunction(() => document.querySelectorAll("#ideas .ji-row").length === 6);
ok(/ส่งให้นักเขียนแล้ว/.test(await p.textContent("#notice")), "sent notice");
const added = row("รองเท้าวิ่งเทรลคู่แรก");
ok((await added.locator(".ji-st").textContent()) === "รอเขียน" && /อุปกรณ์ · ในชื่อ แมน/.test(await added.textContent()) && /ดอกยาง/.test(await added.textContent()), "new idea waiting with kind, byline, note");
ok((await p.inputValue("#f-title")) === "" && (await who("NORX").getAttribute("aria-pressed")) === "true" && (await kind("อุปกรณ์").getAttribute("aria-pressed")) === "false", "form resets after send");

// edit
await tap(added.locator("button", { hasText: "แก้ไข" }));
ok((await p.inputValue("#f-title")) === "รองเท้าวิ่งเทรลคู่แรก" && (await p.inputValue("#f-link")) === "https://example.com/shoe", "edit loads the idea (tracking taken off)");
ok(await p.isVisible("#cancel-edit") && (await p.textContent("#send")) === "บันทึกการแก้" && (await p.textContent("#form-h")) === "แก้ไอเดีย", "edit mode");
await tap(p.locator("#cancel-edit"));
ok(!(await p.isVisible("#cancel-edit")) && (await p.inputValue("#f-title")) === "", "cancel edit clears the form");
await tap(added.locator("button", { hasText: "แก้ไข" }));
await p.fill("#f-title", "รองเท้าวิ่งเทรลคู่แรก เลือกยังไง");
await tap(p.locator("#send"));
await p.waitForFunction(() => [...document.querySelectorAll("#ideas h3")].some((x) => x.textContent === "รองเท้าวิ่งเทรลคู่แรก เลือกยังไง"));
ok(/บันทึกการแก้แล้ว/.test(await p.textContent("#notice")) && (await rows().count()) === 6, "edit saved, no duplicate");
await noOverflow("after edit");

// remove: confirm, cancel, confirm
const edited = row("เลือกยังไง");
await tap(edited.locator("button", { hasText: "ลบ" }));
ok(/ลบไอเดียนี้ใช่ไหม/.test(await edited.textContent()), "remove asks first");
await p.screenshot({ path: "/home/user/shots/ji-" + tag + "-2.png", fullPage: true });
await tap(edited.locator("button", { hasText: "ยกเลิก" }));
ok((await rows().count()) === 6 && (await row("เลือกยังไง").locator("button", { hasText: "ลบ" }).count()) === 1, "cancel keeps it");
await tap(row("เลือกยังไง").locator("button", { hasText: "ลบ" }));
await tap(row("เลือกยังไง").locator("button", { hasText: "ลบไอเดีย" }));
await p.waitForFunction(() => document.querySelectorAll("#ideas .ji-row").length === 5);
ok(/ลบไอเดียแล้ว/.test(await p.textContent("#notice")), "removed");
ok((await small()) === 0, "44px targets after actions " + await small());
if (w >= 960) ok(await p.evaluate(() => getComputedStyle(document.querySelector(".ji-form")).position === "sticky"), "form sticks beside the list on desktop");
await noOverflow("end");
await p.screenshot({ path: "/home/user/shots/ji-" + tag + "-3.png", fullPage: true });

// tabs go to the inbox article view
await tap(p.locator(".ji-tabs a", { hasText: "รอตรวจ" }));
await p.waitForSelector(".ib-card");
ok((await p.locator("#chips button", { hasText: "บทความ" }).getAttribute("aria-pressed")) === "true", "inbox opens on articles");
ok(await p.locator("#arts-link a.btn", { hasText: "ไอเดียบทความ" }).isVisible(), "inbox links back to ideas");

ok(!errs.length, "no page errors: " + errs.join(" | "));
await b.close();
console.log(fails ? "FAILED " + fails : tag + " ALL OK");
process.exit(fails ? 1 : 0);
