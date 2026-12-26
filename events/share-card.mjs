// [Claude] Share button on event pages (/events/<slug>/): draws a story card (1080x1920) and a post card (1080x1350)
// in the browser from the facts already on the page (#share-card-data), then hands the picture to the phone's share menu
// (Instagram, Facebook, LINE …). Where the browser can't share files, the picture is saved instead.
// แมน, 19 Dec 2026: the story card uses the event's poster when there is one ("ใช้โปสเตอร์ถ้ามี"), text card otherwise.
// Free: no server, no paid service. No names or phone numbers of the people who signed up.

export const SIZES = { story: [1080, 1920], post: [1080, 1350] };
// v9 colours only: black ground, cream type, cream band with black type (แมน 19 Dec asked why the band was orange).
const INK = "#161512", PAPER = "#EEEAE1", MUTED = "#CFC9BC", RULE = "#4A4740", BAND = PAPER, BAND_TEXT = INK;
const HEAD = '"NORX Arimo", "NORX Thai", sans-serif', THAI = '"NORX Thai", "NORX Arimo", sans-serif';

// Word pieces for line breaks. Thai has no spaces, so the browser's word splitter is used where it exists.
export function pieces(text) {
  const t = String(text || "");
  if (typeof Intl !== "undefined" && Intl.Segmenter) return Array.from(new Intl.Segmenter("th", { granularity: "word" }).segment(t), (s) => s.segment);
  return t.split(/(\s+)/).filter(Boolean);
}
const chars = (t) => (typeof Intl !== "undefined" && Intl.Segmenter ? Array.from(new Intl.Segmenter("th", { granularity: "grapheme" }).segment(t), (s) => s.segment) : Array.from(t));

/** Break text into lines no wider than maxW. measure(text) gives a width. */
export function wrapLines(text, maxW, measure) {
  const lines = [];
  let line = "";
  const push = () => { if (line.trim()) lines.push(line.trim()); line = ""; };
  for (const p of pieces(text)) {
    if (measure((line + p).trim()) <= maxW) { line += p; continue; }
    if (line.trim()) push();
    if (measure(p.trim()) <= maxW) { line = p.trimStart(); continue; }
    for (const ch of chars(p)) { if (measure(line + ch) > maxW && line) push(); line += ch; } // one piece wider than the card
  }
  push();
  return lines;
}

/** Biggest size from `sizes` whose lines fit maxLines (the smallest size otherwise). */
export function fitLines(text, maxW, sizes, maxLines, measureAt) {
  for (const size of sizes) {
    const lines = wrapLines(text, maxW, (t) => measureAt(t, size));
    if (lines.length <= maxLines) return { size, lines };
  }
  const size = sizes[sizes.length - 1];
  return { size, lines: wrapLines(text, maxW, (t) => measureAt(t, size)) };
}

const range = (a, b, step) => { const r = []; for (let s = a; s >= b; s -= step) r.push(s); return r; };
const font = (w, size, fam) => `${w} ${size}px ${fam}`;
// Thai titles need taller lines than Latin capitals, so tone marks and vowels above and below don't touch.
export const titleLead = (t) => (/[\u0E00-\u0E7F]/.test(t) ? 1.24 : 1.06);

// Ready-to-copy post text (แมน, mockup 19 Dec 2026, "ทำเลย" 22 Dec 2026): built only from the facts on this page.
// "group" = a full post for the Facebook Group, "chat" = a short message for the meetup's chat room.
export function postTexts(d) {
  const line = (...parts) => parts.filter(Boolean).join(" · ");
  const place = d.place ? "จุดนัดพบ " + d.place : "";
  const facts = [d.title, d.label, d.date, d.time, place, d.route, d.bring?.length ? "สิ่งที่ต้องเตรียม " + d.bring.join(" · ") : ""].filter(Boolean);
  const group = facts.join("\n") + "\n\n" + d.cta + "\n" + d.url;
  const chat = [line(d.title, d.dateShort), line(d.time, place), d.cta + " " + d.url].filter(Boolean).join("\n");
  return { group, chat };
}

// ---- drawing (browser only) ----
function setup(kind) {
  const [W, H] = SIZES[kind];
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H); ctx.textBaseline = "top";
  return { cv, ctx, W, H };
}
const measurer = (ctx, w, fam) => (t, size) => { ctx.font = font(w, size, fam); return ctx.measureText(t).width; };
function text(ctx, s, x, y, size, { w = 400, fam = THAI, color = PAPER, align = "left" } = {}) {
  ctx.font = font(w, size, fam); ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(s, x, y);
}
function topRow(ctx, d, logo, x, y, W, logoH) {
  if (logo) ctx.drawImage(logo, x, y, logoH * (logo.naturalWidth / logo.naturalHeight || 1.1), logoH);
  text(ctx, d.label, W - x, y + logoH / 2 - 16, 32, { w: 700, align: "right" });
}
// Accent band at the bottom: what to do, and the page address.
function band(ctx, d, x, bottom, W, s) {
  const pad = 30 * s, maxW = W - 2 * x - 2 * pad;
  const cta = fitLines(d.cta, maxW, range(40 * s, 28 * s, 2), 2, measurer(ctx, 700, THAI));
  const addr = fitLines(d.show, maxW, range(28 * s, 18 * s, 1), 1, measurer(ctx, 700, HEAD));
  const ctaH = cta.lines.length * cta.size * 1.4, addrH = addr.lines.length * addr.size * 1.35;
  const h = pad * 2 + ctaH + 8 * s + addrH, top = bottom - h;
  ctx.fillStyle = BAND; ctx.fillRect(x, top, W - 2 * x, h);
  cta.lines.forEach((l, i) => text(ctx, l, x + pad, top + pad + i * cta.size * 1.4, cta.size, { w: 700, color: BAND_TEXT }));
  addr.lines.forEach((l, i) => text(ctx, l, x + pad, top + pad + ctaH + 8 * s + i * addr.size * 1.35, addr.size, { w: 700, fam: HEAD, color: BAND_TEXT }));
  return top;
}

/** Text card: logo row, big title, distance and climb, date and place, band. Used for posts, and for stories with no poster. */
export function drawTextCard(kind, d, logo) {
  const { cv, ctx, W, H } = setup(kind);
  const story = kind === "story", x = story ? 88 : 80, s = story ? 1 : 0.92;
  const top = story ? 210 : 72, bottom = story ? H - 280 : H - 72; // stories keep clear of Instagram's name bar and reply bar
  topRow(ctx, d, logo, x, top, W, story ? 104 : 88);
  const bandTop = band(ctx, d, x, bottom, W, s);
  // Date block sits right above the band.
  const maxW = W - 2 * x;
  const place = d.place ? fitLines(d.place, maxW, [32 * s], 2, measurer(ctx, 400, THAI)) : { lines: [], size: 0 };
  const dateH = 52 * s * 1.35 + (d.time ? 36 * s * 1.45 : 0) + place.lines.length * place.size * 1.5;
  let y = bandTop - 56 * s - dateH;
  text(ctx, d.date, x, y, 52 * s, { w: 700 }); y += 52 * s * 1.35;
  if (d.time) { text(ctx, d.time, x, y, 36 * s); y += 36 * s * 1.45; }
  place.lines.forEach((l) => { text(ctx, l, x, y, place.size, { color: MUTED }); y += place.size * 1.5; });
  // Title and numbers fill the space between the logo row and the date block.
  const stats = [d.km && [String(d.km), " กม.", "ระยะทางประมาณ"], d.elev && ["+" + d.elev, " ม.", "ขึ้นเขาสะสม"]].filter(Boolean);
  const statsH = stats.length ? 40 * s + 96 * s + 44 * s : 0;
  const areaTop = top + (story ? 104 : 88) + 70 * s, areaBottom = bandTop - 56 * s - dateH - 50 * s;
  const titleRoom = areaBottom - areaTop - statsH;
  const title = d.title.toUpperCase(), lead = titleLead(title);
  let fit = fitLines(title, maxW, range(story ? 110 : 96, 52, 4), 6, measurer(ctx, 700, HEAD));
  while (fit.lines.length * fit.size * lead > titleRoom && fit.size > 40) fit = fitLines(title, maxW, [fit.size - 4], 99, measurer(ctx, 700, HEAD));
  const block = fit.lines.length * fit.size * lead + statsH;
  y = areaTop + Math.max(0, (areaBottom - areaTop - block) / 2);
  fit.lines.forEach((l) => { text(ctx, l, x, y, fit.size, { w: 700, fam: HEAD }); y += fit.size * lead; });
  if (stats.length) {
    y += 48 * s; ctx.fillStyle = RULE; ctx.fillRect(x, y - 24 * s, maxW, 2);
    let sx = x;
    for (const [big, unit, label] of stats) {
      text(ctx, big, sx, y, 88 * s, { w: 700, fam: HEAD });
      ctx.font = font(700, 88 * s, HEAD); const bw = ctx.measureText(big).width;
      text(ctx, unit, sx + bw, y + 44 * s, 40 * s, { w: 700 });
      ctx.font = font(700, 40 * s, THAI); const uw = ctx.measureText(unit).width;
      text(ctx, label, sx, y + 96 * s, 28 * s, { color: MUTED });
      sx += Math.max(bw + uw, 220 * s) + 64 * s;
    }
  }
  return cv;
}

/** Story with the event's poster shown whole (never cropped), facts and band under it. */
export function drawPosterStory(d, logo, poster) {
  const { cv, ctx, W, H } = setup("story");
  const x = 88, maxW = W - 2 * x, top = 210, bottom = H - 280;
  topRow(ctx, d, logo, x, top, W, 80);
  const bandTop = band(ctx, d, x, bottom, W, 1);
  const lead = titleLead(d.title);
  const title = fitLines(d.title.toUpperCase(), maxW, range(72, 48, 4), 2, measurer(ctx, 700, HEAD));
  const when = [d.dateShort, d.start].filter(Boolean).join(" · ");
  const facts = [d.km && d.km + " กม.", d.elev && "ขึ้นเขาสะสม +" + d.elev + " ม.", d.area].filter(Boolean).join(" · ");
  const whenFit = fitLines(when, maxW, range(44, 32, 2), 1, measurer(ctx, 700, THAI));
  // A long area name may still need more than one line at the smallest size: every line is drawn (Codex review on PR #88).
  const factFit = facts ? fitLines(facts, maxW, range(32, 24, 2), 1, measurer(ctx, 400, THAI)) : null;
  const textH = title.lines.length * title.size * lead + 20 + whenFit.lines.length * whenFit.size * 1.4 + (factFit ? 10 + factFit.lines.length * factFit.size * 1.4 : 0);
  let y = bandTop - 44 - textH;
  // Poster box between the logo row and the text.
  const boxTop = top + 80 + 44, boxBottom = y - 44, boxH = boxBottom - boxTop;
  const r = Math.min(maxW / poster.naturalWidth, boxH / poster.naturalHeight);
  const pw = poster.naturalWidth * r, ph = poster.naturalHeight * r;
  ctx.drawImage(poster, (W - pw) / 2, boxTop + (boxH - ph) / 2, pw, ph);
  title.lines.forEach((l) => { text(ctx, l, x, y, title.size, { w: 700, fam: HEAD }); y += title.size * lead; });
  y += 20;
  whenFit.lines.forEach((l) => { text(ctx, l, x, y, whenFit.size, { w: 700 }); y += whenFit.size * 1.4; });
  if (factFit) { y += 10; factFit.lines.forEach((l) => { text(ctx, l, x, y, factFit.size, { color: MUTED }); y += factFit.size * 1.4; }); }
  return cv;
}

// ---- page wiring ----
function loadImage(src) {
  return new Promise((ok) => { if (!src) return ok(null); const im = new Image(); im.decoding = "async"; im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src; });
}
async function loadFonts() {
  const faces = [["NORX Thai", "/assets/fonts/NotoSansThai-Regular.woff2", "400"], ["NORX Thai", "/assets/fonts/NotoSansThai-Bold.woff2", "700"], ["NORX Arimo", "/assets/fonts/Arimo-Bold-latin.woff2", "700"]];
  await Promise.all(faces.map(async ([fam, url, weight]) => {
    try { const f = new FontFace(fam, `url(${url})`, { weight }); await f.load(); document.fonts.add(f); } catch { /* falls back to the phone's own font */ }
  }));
}
const toBlob = (cv) => new Promise((ok) => cv.toBlob((b) => ok(b), "image/jpeg", 0.92));

function canShareFiles() {
  try { return !!(navigator.canShare && navigator.share && navigator.canShare({ files: [new File([new Blob(["x"], { type: "image/jpeg" })], "x.jpg", { type: "image/jpeg" })] })); }
  catch { return false; }
}


/* ---------- Story card in 3 steps (แมน, 26 Dec 2026: the phone's share menu "แอบใช้ยากหน่อยนะ") ----------
 * A web page can't post into an IG story by itself, so the sheet shows the card big and walks through it:
 * 1 save the picture, 2 open the IG story camera and pick it, 3 paste the copied link into the link sticker.
 * Used by the NORX run page's share sheet and by the club share sheet on /events/ (events-live.mjs). */
const STEPS_CSS = `.ss-on>:not(.ss-keep){display:none!important}
.ss{margin-top:12px}
.ss-img{display:block;width:auto;max-width:100%;max-height:min(46vh,420px);margin:0 auto;border-radius:10px;box-shadow:0 6px 22px rgba(22,21,18,.22);-webkit-touch-callout:default}
.ss-list{list-style:none;margin:16px 0 0;padding:0;display:grid;gap:12px;counter-reset:ss}
.ss-list li{display:grid;grid-template-columns:28px minmax(0,1fr);gap:4px 10px;align-items:start;counter-increment:ss}
.ss-list li::before{content:counter(ss);grid-row:span 3;display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:#161512;color:#eeeae1;font-weight:700;font-size:14px}
.ss-list b{font-size:16px;line-height:1.35;overflow-wrap:anywhere}
.ss-sub{font-size:14px;line-height:1.5;color:#4a4740;overflow-wrap:anywhere}
.ss-btn{display:flex;justify-content:center;align-items:center;min-height:48px;padding:0 18px;margin-top:4px;border:1px solid #161512;border-radius:999px;background:#fff;color:#161512;font:inherit;font-size:15px;font-weight:700;text-decoration:none;cursor:pointer;justify-self:start}
.ss-btn.main{background:#161512;color:#eeeae1}
.ss-btn:focus-visible{outline:3px solid #161512;outline-offset:2px}
.ss-note{margin:4px 0 0;font-size:14px;font-weight:700;line-height:1.5;min-height:1.5em;overflow-wrap:anywhere}
.ss-note:empty{display:none}`;
// Browsers inside Messenger, Facebook, Instagram and LINE often can't hand a file to the share menu or save a download,
// so there the first step says to press and hold the picture (แมน's screenshot from Messenger, 26 Dec).
const inApp = () => /FBAN|FBAV|FB_IAB|FBIOS|Instagram|\bLine\//i.test(navigator.userAgent || "");
/**
 * Shows the steps inside `inner` (the sheet's content box) and hides everything else in it but `.ss-keep` children.
 * `file` is the story JPEG, `url` the link for the sticker, `copied` the Promise from a copy started inside the tap.
 * Returns a function that takes the steps away again.
 */
export function storySteps(inner, { file, url, copied, touch }) {
  if (!document.getElementById("ss-css")) { const st = document.createElement("style"); st.id = "ss-css"; st.textContent = STEPS_CSS; document.head.append(st); }
  inner.querySelector(".ss")?.remove();
  const app = inApp(), files = touch && !app && canShareFiles();
  const box = document.createElement("div"); box.className = "ss ss-keep";
  const pic = URL.createObjectURL(file);
  const sub1 = app ? "กดค้างที่รูปด้านบน แล้วเลือกบันทึกรูป" : files ? "กดปุ่มนี้ แล้วเลือก บันทึกภาพ ในเมนูที่ขึ้นมา หรือกดค้างที่รูปด้านบนก็ได้" : touch ? "กดปุ่มนี้ หรือกดค้างที่รูปด้านบน แล้วเลือกบันทึกรูป" : "รูปจะลงในโฟลเดอร์ดาวน์โหลด แล้วส่งเข้ามือถือ";
  const sub2 = touch ? "ในหน้ากล้องสตอรี่ ปัดขึ้นแล้วเลือกรูปล่าสุด ถ้าแอปไม่เปิด ให้เปิด IG เองแล้วไปที่สตอรี่" : "บนมือถือ เปิดแอป IG ไปที่สตอรี่ แล้วเลือกรูปนี้";
  box.innerHTML = `<img class="ss-img" alt="การ์ดสตอรี่ของนัดนี้">
<ol class="ss-list">
<li><b>บันทึกรูปลงเครื่อง</b><span class="ss-sub">${sub1}</span><button type="button" class="ss-btn main ss-save">บันทึกรูป</button></li>
<li><b>เปิดสตอรี่ IG แล้วเลือกรูปนี้</b><span class="ss-sub">${sub2}</span>${touch ? '<a class="ss-btn ss-ig" href="instagram://story-camera">เปิดสตอรี่ IG</a>' : ""}</li>
<li><b>แปะสติกเกอร์ลิงก์</b><span class="ss-sub ss-link">กำลังคัดลอกลิงก์นัด…</span><button type="button" class="ss-btn ss-copy">คัดลอกลิงก์อีกครั้ง</button></li>
</ol>
<p class="ss-note" role="status" aria-live="polite"></p>`;
  box.querySelector(".ss-img").src = pic;
  inner.append(box); inner.classList.add("ss-on");
  const sheet = inner.closest("dialog"); if (sheet) sheet.scrollTop = 0; // start at the sheet's title and its close button
  const note = box.querySelector(".ss-note"), linkText = box.querySelector(".ss-link");
  const linkOk = (ok) => { linkText.textContent = ok ? "คัดลอกลิงก์นัดไว้แล้ว ในสตอรี่ แตะสติกเกอร์ แล้วเลือกลิงก์ กดวางได้เลย" : "กดคัดลอกลิงก์ก่อน แล้วในสตอรี่ แตะสติกเกอร์ แล้วเลือกลิงก์ กดวาง"; };
  Promise.resolve(copied).then((ok) => linkOk(!!ok), () => linkOk(false));
  const download = () => {
    const a = document.createElement("a"); a.href = pic; a.download = file.name;
    document.body.append(a); a.click(); a.remove();
  };
  box.querySelector(".ss-save").addEventListener("click", async () => {
    if (!files) { download(); note.textContent = app ? "ถ้ารูปไม่ลงเครื่อง ให้กดค้างที่รูปด้านบนแทน" : "บันทึกรูปแล้ว ทำขั้นที่ 2 ต่อได้เลย"; return; }
    try { await navigator.share({ files: [file] }); note.textContent = "เรียบร้อย ทำขั้นที่ 2 ต่อได้เลย"; }
    catch (e) { note.textContent = e && e.name === "AbortError" ? "ยังไม่ได้บันทึก กดอีกครั้ง หรือกดค้างที่รูปด้านบนก็ได้" : "บันทึกด้วยปุ่มนี้ไม่ได้ กดค้างที่รูปด้านบนแทน"; }
  });
  box.querySelector(".ss-copy").addEventListener("click", async () => {
    let ok = false; try { await navigator.clipboard.writeText(url); ok = true; } catch { /* shown below */ }
    linkOk(ok); note.textContent = ok ? "คัดลอกลิงก์แล้ว" : "คัดลอกเองได้จากลิงก์นี้: " + url;
  });
  return () => { box.remove(); inner.classList.remove("ss-on"); setTimeout(() => URL.revokeObjectURL(pic), 60000); };
}

function init() {
  const btn = document.querySelector(".share-open"), raw = document.getElementById("share-card-data");
  if (!btn || !raw || !document.createElement("canvas").getContext || typeof HTMLDialogElement === "undefined") return;
  let d; try { d = JSON.parse(raw.textContent); } catch { return; }
  // Computers rarely list Instagram in their share menu, so a mouse-driven browser saves the picture instead (แมน, 19 Dec: "กดแล้วหาย").
  const touch = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches), files = canShareFiles() && touch;
  const dlg = document.createElement("dialog");
  dlg.className = "share-sheet"; dlg.setAttribute("aria-labelledby", "share-title");
  const fb = "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(d.url);
  dlg.innerHTML = `<div class="share-in"><div class="share-top ss-keep"><h2 id="share-title">แชร์</h2><button type="button" class="share-close">ปิด</button></div>
<p class="share-hint">การ์ดสตอรี่จะบอกวิธีลงสตอรี่ IG ทีละขั้น และคัดลอกลิงก์นัดไว้ให้ ${files ? "การ์ดโพสต์ส่งเข้า Instagram, Facebook หรือ LINE จากเมนูแชร์ของมือถือได้เลย" : "การ์ดโพสต์กดแล้วจะบันทึกรูปลงเครื่อง"}</p>
<div class="share-cards">
<button type="button" class="share-card" data-kind="story" disabled><span class="share-thumb story"></span><b>การ์ดสตอรี่</b><small>IG / FB Story</small></button>
<button type="button" class="share-card" data-kind="post" disabled><span class="share-thumb post"></span><b>การ์ดโพสต์</b><small>${files ? "โพสต์ IG / FB" : "บันทึกรูปโพสต์"}</small></button>
</div>
<button type="button" class="share-save" hidden>บันทึกการ์ดนี้ลงเครื่อง</button>
<div class="share-links"><button type="button" class="share-copy">คัดลอกลิงก์</button><a class="share-fb" href="${fb.replace(/"/g, "&quot;")}" target="_blank" rel="noopener noreferrer">แชร์ไป Facebook</a></div>
<section class="share-text" aria-labelledby="share-text-title"><h3 id="share-text-title">ข้อความโพสต์</h3>
<p class="share-text-hint">คัดลอกไปวางคู่กับการ์ด หรือส่งในห้องแชท ข้อความมาจากข้อมูลนัดในหน้านี้</p>
<div class="share-modes" role="group" aria-label="เลือกแบบข้อความ"><button type="button" class="share-mode" data-mode="group" aria-pressed="true">โพสต์ Group</button><button type="button" class="share-mode" data-mode="chat" aria-pressed="false">ห้องแชท สั้น ๆ</button></div>
<p class="share-text-box" id="share-text-box"></p>
<button type="button" class="share-text-copy">คัดลอกข้อความ</button></section>
<p class="share-status" role="status" aria-live="polite"></p></div>`;
  document.body.append(dlg);
  const status = dlg.querySelector(".share-status"), say = (t) => { status.textContent = t; };
  const ready = {};
  let making = null;
  const make = () => making || (making = (async () => {
    say("กำลังทำการ์ด…");
    const [, logo, poster] = await Promise.all([loadFonts(), loadImage("/assets/editorial/logo-white.png"), loadImage(d.poster)]);
    const cards = { story: poster ? drawPosterStory(d, logo, poster) : drawTextCard("story", d, logo), post: drawTextCard("post", d, logo) };
    for (const [kind, cv] of Object.entries(cards)) {
      const blob = await toBlob(cv);
      if (!blob) continue;
      ready[kind] = new File([blob], `${d.file}-${kind}.jpg`, { type: "image/jpeg" });
      const im = document.createElement("img"); im.alt = ""; im.src = URL.createObjectURL(blob);
      dlg.querySelector(`.share-thumb.${kind}`).append(im);
      dlg.querySelector(`.share-card[data-kind="${kind}"]`).disabled = false;
    }
    say(ready.story ? "" : "ทำการ์ดไม่สำเร็จ ลองแชร์ลิงก์แทนได้");
  })());
  btn.hidden = false;
  btn.addEventListener("click", () => { dlg.showModal(); make(); });
  dlg.querySelector(".share-close").addEventListener("click", () => dlg.close());
  let hideSteps = null; // the story steps are shown until the sheet closes; next time it opens on the cards again
  dlg.addEventListener("close", () => { if (hideSteps) { hideSteps(); hideSteps = null; } });
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); }); // tap outside the sheet
  const saveBtn = dlg.querySelector(".share-save");
  let last = null;
  // Story card: the event link is copied in the same tap (แมน, 19 Dec: "ได้แบบนั้นเลย"), so it can be pasted into IG's link sticker.
  // The copy starts before the share menu opens and is not awaited, so the share still counts as part of the tap.
  let copied = null;
  const copyLink = () => { copied = null; try { copied = navigator.clipboard.writeText(d.url).then(() => true, () => false); } catch { copied = Promise.resolve(false); } };
  const tipFor = async (kind) => (kind !== "story" ? "" : (await copied) ? " คัดลอกลิงก์นัดไว้แล้ว ในสตอรี่ IG แตะสติกเกอร์ลิงก์แล้วกดวางได้เลย" : " ลงสตอรี่ IG แล้วแปะสติกเกอร์ลิงก์ได้ กดคัดลอกลิงก์ด้านล่างก่อน");
  const save = (kind) => {
    const file = ready[kind];
    if (!file) return;
    const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = file.name;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    tipFor(kind).then((t) => say("บันทึกรูปแล้ว เปิดแอปแล้วเลือกรูปนี้ได้เลย" + t));
  };
  saveBtn.addEventListener("click", () => save(last));
  dlg.querySelectorAll(".share-card").forEach((b) => b.addEventListener("click", async () => {
    const kind = b.dataset.kind, file = ready[kind];
    if (!file) return;
    last = kind;
    if (kind === "story") {
      copyLink();
      hideSteps = storySteps(dlg.querySelector(".share-in"), { file, url: d.url, copied, touch });
      return;
    }
    if (!files) return save(kind);
    try { await navigator.share({ files: [file] }); say("ส่งการ์ดแล้ว" + (await tipFor(kind))); saveBtn.hidden = true; }
    catch (e) {
      // Closed the menu, or the app didn't take the picture: say so and offer to save it.
      saveBtn.hidden = false;
      say(e && e.name === "AbortError" ? "ยังไม่ได้ส่ง ถ้าในเมนูไม่มี Instagram กดบันทึกการ์ดลงเครื่อง แล้วเปิด IG เลือกรูปนี้ได้" : "ส่งไม่สำเร็จ กดบันทึกการ์ดลงเครื่องแทนได้");
    }
  }));
  // Post text: pick the kind, then copy. The button says when it's copied; the words change back when the kind changes.
  const texts = postTexts(d), box = dlg.querySelector(".share-text-box"), copyText = dlg.querySelector(".share-text-copy");
  let mode = "group", reset = null;
  const showMode = (m) => {
    mode = m; box.textContent = texts[m];
    dlg.querySelectorAll(".share-mode").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === m)));
    clearTimeout(reset); copyText.textContent = "คัดลอกข้อความ"; say("");
  };
  dlg.querySelectorAll(".share-mode").forEach((b) => b.addEventListener("click", () => showMode(b.dataset.mode)));
  showMode("group");
  copyText.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(texts[mode]); copyText.textContent = "คัดลอกข้อความแล้ว"; say("คัดลอกข้อความแล้ว วางในโพสต์หรือห้องแชทได้เลย"); }
    catch {
      // No clipboard (old browser, or not allowed): select the words so they can be copied by hand.
      const r = document.createRange(); r.selectNodeContents(box); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
      say("กดค้างที่ข้อความที่เลือกไว้ แล้วกดคัดลอก");
      return;
    }
    clearTimeout(reset); reset = setTimeout(() => { copyText.textContent = "คัดลอกข้อความ"; }, 4000);
  });
  dlg.querySelector(".share-copy").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(d.url); say("คัดลอกลิงก์แล้ว"); }
    catch { say("คัดลอกเองได้จากลิงก์นี้: " + d.url); }
  });
}
if (typeof document !== "undefined") init();
