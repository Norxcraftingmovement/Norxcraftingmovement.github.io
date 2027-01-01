// [Claude] 1 Jan 2027. Tap test for the drag-and-zoom cover crop in /admin/inbox/ (run tests/ui/inbox-serve.mjs with ART=1
// COVER=<square jpeg>; needs a Chromium). Not part of node --test. Args: repo port width height tag tallJpeg [shotDir]
import chromium from "/home/user/tools/node_modules/@sparticuz/chromium/build/index.js";
import { chromium as pw } from "/home/user/tools/node_modules/playwright-core/index.mjs";
const [R, PORT] = process.argv.slice(2, 4), [w, h, tag, tall, shots] = [+process.argv[4], +process.argv[5], process.argv[6], process.argv[7], process.argv[8]];
const { jpegSize } = await import(R + "/src/journal.mjs");
const U = "http://127.0.0.1:" + PORT, phone = w < 800;
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL " + tag + " " + m); } };
const b = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args });
const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone });
const cdp = await p.context().newCDPSession(p);
const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => { if (m.type() === "error" && !/status of (400|404|422)/.test(m.text())) errs.push(m.text()); });
p.on("dialog", (d) => d.accept());
const tap = (loc) => (phone ? loc.tap() : loc.click());
const shot = async (name) => { if (shots) await p.screenshot({ path: shots + "/" + tag + "-" + name + ".png", fullPage: false }); };
const noOverflow = async (m) => ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no sideways scroll " + m);
const small = async () => p.evaluate(() => [...document.querySelectorAll(".ib-cv button, .ib-cv input:not([type=file]):not([type=checkbox])")].filter((e) => e.offsetParent)
  .map((e) => [e.getAttribute("aria-label") || e.textContent || e.id, e.getBoundingClientRect(), e.tagName]).filter(([, r, t]) => r.height < 44 || (t === "BUTTON" && r.width < 44))
  .map(([t, r]) => t + " " + Math.round(r.width) + "x" + Math.round(r.height)));
// crop as the frame shows it (object-position + scale), read back from the image style
const shown = (img) => img.evaluate((e) => { const [x, y] = e.style.objectPosition.split(" ").map(parseFloat); const z = /scale\(([\d.]+)\)/.exec(e.style.transform)?.[1];
  return { x: x / 100, y: y / 100, z: z ? +z : 1, o: e.style.transformOrigin }; });
const near = (a, b, d = 0.02) => Math.abs(a - b) <= d;
async function drag(frame, dx, dy) {
  await frame.scrollIntoViewIfNeeded(); const r = await frame.boundingBox(), x = r.x + r.width / 2, y = r.y + r.height / 2;
  if (phone) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
    // moves 16ms apart like a real finger (instant moves read as a huge fling, and Chrome then drops the next tap)
    for (let i = 1; i <= 6; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + (dx * i) / 6, y: y + (dy * i) / 6, id: 1 }] }); await p.waitForTimeout(16); }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await p.waitForTimeout(150);
  } else { await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx, y + dy, { steps: 6 }); await p.mouse.up(); }
}
async function pinch(frame, grow) {
  await frame.scrollIntoViewIfNeeded(); const r = await frame.boundingBox(), x = r.x + r.width / 2, y = r.y + r.height / 2, d0 = 30;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x - d0, y, id: 1 }, { x: x + d0, y, id: 2 }] });
  for (let i = 1; i <= 6; i++) { const d = d0 + (grow * i) / 6; await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - d, y, id: 1 }, { x: x + d, y, id: 2 }] }); await p.waitForTimeout(16); }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await p.waitForTimeout(150);
}

await p.goto(U + "/admin/inbox/"); await p.waitForSelector(".ib-card");
// ---- 1. the article on the website: its old "bottom" cover reads as a crop, in a 16:9 frame ----
await p.goto(U + "/admin/inbox/articles/"); await p.waitForSelector("#arts .ib-mrow");
const live = p.locator("#arts .ib-mrow").filter({ hasText: "ดอยปางขอน" });
await live.scrollIntoViewIfNeeded();
const thumb = live.locator(".ib-cover-frame img");
await thumb.waitFor();
let t0 = await shown(thumb); ok(near(t0.x, 0.5) && near(t0.y, 1) && t0.z === 1, "old bottom cover shows as y=1 " + JSON.stringify(t0));
ok(await live.locator(".ib-cover-frame").evaluate((e) => Math.abs(e.clientWidth / e.clientHeight - 16 / 9) < 0.02), "thumbnail is 16:9");
await tap(live.locator("button", { hasText: "เปลี่ยนภาพปก" }));
const ed = live.locator(".ib-cv"), frame = ed.locator(".cc-frame"), img = frame.locator("img");
await p.waitForFunction(() => { const i = document.querySelector(".ib-cv .cc-frame img"); return i && i.complete && i.naturalWidth > 0; });
ok(await ed.locator(".ib-chip").count() === 0, "top/middle/bottom buttons are gone");
ok(await ed.getByText("รูปนี้เป็นแนวตั้ง").count() === 0 && await ed.locator(".cc-hint").isVisible(), "one hint under the frame for a wide or square photo");
let c = await shown(img); ok(near(c.y, 1) && near(c.x, 0.5) && c.z === 1, "editor starts from the saved place " + JSON.stringify(c));
ok(await ed.locator(".cc-reset").isEnabled(), "reset on when not centred");
ok(await ed.locator(".cc-step[aria-label='ซูมออก']").isDisabled(), "zoom out off at 1x");
await shot("open");
await noOverflow("editor open");
const tiny = await small(); ok(!tiny.length, "44px targets: " + tiny.join(", "));
// ---- 2. drag: the photo follows the finger; a square photo in 16:9 only moves up and down ----
await frame.scrollIntoViewIfNeeded(); const y0 = await p.evaluate(() => window.scrollY);
await drag(frame, 40, 60);
c = await shown(img); ok(c.y < 0.9 && near(c.x, 0.5), "drag down shows more of the top, no sideways move at 1x " + JSON.stringify(c));
if (phone) ok(Math.abs((await p.evaluate(() => window.scrollY)) - y0) < 2, "the page does not scroll while dragging the photo");
const pv = ed.locator(".ib-pv img");
for (let i = 0; i < 2; i++) { const v = await shown(pv.nth(i)); ok(near(v.y, c.y, 0.001) && v.z === c.z, "preview " + i + " follows the frame"); }
ok(await ed.locator(".ib-pv-f.pv-share .ib-pv-frame").evaluate((e) => Math.abs(e.clientWidth / e.clientHeight - 1200 / 630) < 0.03), "share preview is 1.91:1");
ok(await ed.locator(".ib-pv-f.pv-card .ib-pv-frame").evaluate((e) => Math.abs(e.clientWidth / e.clientHeight - 16 / 9) < 0.02), "card preview is 16:9");
// ---- 3. zoom: pinch on a phone, the + button and the bar everywhere ----
if (phone) { await pinch(frame, 60); c = await shown(img); ok(c.z > 1.3, "pinch zooms in " + c.z); }
else { await tap(ed.locator(".cc-step[aria-label='ซูมเข้า']")); c = await shown(img); ok(near(c.z, 1.25, 0.01), "+ zooms to 1.25 " + c.z); }
ok(near(+(await ed.locator(".cc-tools input[type=range]").inputValue()), c.z, 0.01), "the zoom bar shows the zoom");
await drag(frame, -70, 0); const c2 = await shown(img); ok(c2.x > c.x + 0.02, "zoomed in, drag left moves to the right side " + JSON.stringify(c2));
await ed.locator(".cc-tools input[type=range]").fill("3"); c = await shown(img); ok(c.z === 3, "bar to 3x");
ok(await ed.locator(".cc-step[aria-label='ซูมเข้า']").isDisabled(), "+ off at the most");
ok(await ed.locator(".cc-soft").isVisible(), "3x warns the share picture may look soft");
for (let i = 0; i < 20; i++) { await drag(frame, 140, 100); c = await shown(img); if (c.x === 0 && c.y === 0) { await drag(frame, 140, 100); c = await shown(img); break; } } ok(c.x === 0 && c.y === 0, "a long drag stops at the edge, never past it " + JSON.stringify(c));
await shot("zoomed");
// ---- 4. reset, then again (tap twice), colours after tap ----
await tap(ed.locator(".cc-reset")); c = await shown(img); ok(c.x === 0.5 && c.y === 0.5 && c.z === 1, "reset goes back to the centre, no zoom");
ok(await ed.locator(".cc-reset").isDisabled(), "reset off once centred");
ok(!(await ed.locator(".cc-soft").isVisible()), "warning gone after reset");
if (!phone) { // keyboard: arrows move, + and - zoom
  await frame.focus(); await p.keyboard.press("+"); await p.keyboard.press("ArrowDown"); c = await shown(img);
  ok(near(c.z, 1.1, 0.01) && c.y > 0.5, "keyboard + and arrow " + JSON.stringify(c));
  await p.keyboard.press("0"); c = await shown(img); ok(c.z === 1 && c.y === 0.5, "0 resets");
  ok(await frame.evaluate((e) => getComputedStyle(e).outlineStyle !== "none"), "frame shows keyboard focus");
}
await drag(frame, 0, -50); const want = await shown(img);
await shot("before-save");
// ---- 5. save: crop stored, then the 1200x630 share picture ----
const sent = []; p.on("request", (q) => { if (q.method() === "POST") sent.push(q.url()); });
await tap(ed.locator("button", { hasText: "บันทึกภาพปก" }));
await p.waitForFunction(() => /บันทึกภาพปกแล้ว/.test(document.querySelector("#notice")?.textContent || ""));
ok(!/แต่ภาพตอนแชร์/.test(await p.textContent("#notice")), "share picture went too");
ok(sent.some((u) => /\/cover$/.test(u)) && sent.some((u) => /\/cover\/share\?revision=/.test(u)), "cover then share " + sent.join(" "));
let st = await (await fetch(U + "/__test/share")).json();
ok(near(st.cover.crop.y, want.y, 0.002) && st.cover.crop.z === 1 && st.cover.focus === "bottom" && st.cover.shareKey, "stored crop " + JSON.stringify(st.cover.crop) + " focus " + st.cover.focus);
const jp = new Uint8Array(await (await fetch(U + "/__test/file/" + encodeURIComponent(st.cover.shareKey))).arrayBuffer());
ok(jpegSize(jp)?.w === 1200 && jpegSize(jp)?.h === 630 && jp.length > 20000, "share picture is a real 1200x630 JPEG " + jp.length);
const live2 = p.locator("#arts .ib-mrow").filter({ hasText: "ดอยปางขอน" });
await live2.locator(".ib-cover-frame img").waitFor(); t0 = await shown(live2.locator(".ib-cover-frame img"));
ok(near(t0.y, want.y, 0.002), "thumbnail shows the new crop");
await noOverflow("after save");
// ---- 6. a new tall NORX photo on a draft: starts centred, says it is tall, saves its crop with the upload ----
await p.goto(U + "/admin/inbox/?type=article"); await p.waitForSelector(".ib-card.art");
const cold = p.locator(".ib-card.art").filter({ hasText: "ตอนวิ่งไม่หนาว" });
await tap(cold.locator("button", { hasText: /ใส่ภาพปก|เปลี่ยนภาพปก/ }));
const ed2 = cold.locator(".ib-cv");
await tap(ed2.locator(".ib-seg button", { hasText: "รูปของ NORX" }));
ok(await ed2.locator(".ib-crop").isHidden() && await ed2.getByText("ตรวจรูปหรือเลือกรูปก่อน").isVisible(), "no photo yet: no frame, a hint");
await ed2.locator("input[type=file]").setInputFiles(tall);
await p.waitForFunction(() => { const i = [...document.querySelectorAll(".ib-card.art .cc-frame img")].find((x) => x.offsetParent); return i && i.complete && i.naturalWidth > 0; });
const f2 = ed2.locator(".cc-frame"), i2 = f2.locator("img");
c = await shown(i2); ok(c.x === 0.5 && c.y === 0.5 && c.z === 1, "new photo starts centred");
ok(await ed2.getByText("รูปนี้เป็นแนวตั้ง").isVisible(), "tall photo hint");
await drag(f2, 0, 80); c = await shown(i2); ok(c.y < 0.45, "drag a tall photo down " + JSON.stringify(c));
await tap(ed2.locator(".ib-chk"));
sent.length = 0;
const shareReq = p.waitForRequest((q) => /running-cold-wind-wet-weather\/cover\/share/.test(q.url()));
await tap(ed2.locator("button", { hasText: "บันทึกภาพปก" }));
await shareReq; await p.waitForFunction(() => /บันทึกภาพปกแล้ว: ตอนวิ่ง/.test(document.querySelector("#notice")?.textContent || ""));
const upl = sent.find((u) => /\/cover\/photo\?/.test(u)); ok(upl && new URL(upl).searchParams.get("crop") === [c.x, Math.round(c.y * 1000) / 1000, c.z].join(","), "upload carries the crop " + upl);
ok(sent.some((u) => /running-cold-wind-wet-weather\/cover\/share/.test(u)), "share picture for the new photo");
await shot("draft-saved");
ok(!(await p.locator(".cc-frame.is-moving").count()), "no frame left in the moving state");
ok(!errs.length, "no page errors: " + errs.join(" | "));
await b.close();
console.log(fails ? tag + " FAILS " + fails : tag + " ALL OK");
process.exit(fails ? 1 : 0);
