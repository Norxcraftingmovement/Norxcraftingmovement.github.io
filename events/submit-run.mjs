// [Claude] "ส่งนัดวิ่ง" form on the Events page (แมน approved the mockup on 26 Dec 2026, "โอเคเลย").
// Loaded only when someone presses "ส่งนัดวิ่ง". A run sent in waits as a draft until แมน checks it in /admin/event-manager/.
// The contact box is for NORX only: the server never shows it on the website.
const API = "/api/events/submit";
const MAX_SIDE = 1600, MAX_BYTES = 4 * 1024 * 1024;
const $ = (id) => document.getElementById(id);
const FIELDS = [
  ["sr-title", "ชื่อนัด", true], ["sr-org", "ชื่อคลับหรือคนชวน", true], ["sr-date", "วันที่", true], ["sr-time", "เวลาเริ่ม", true],
  ["sr-place", "จุดนัดพบ", true], ["sr-contact", "ช่องทางให้ทีม NORX ติดต่อกลับ", true]];

const FORM = `<form class="sr-form" id="sr-form" novalidate>
  <h3 id="sr-h" tabindex="-1">ส่งนัดวิ่ง</h3>
  <p class="sr-lead">ทีม NORX จะตรวจข้อมูลก่อนแสดงบนเว็บ ช่องที่มี * ต้องกรอก</p>
  <label class="sr-f" data-req><span>ชื่อนัด <em>*</em></span><input id="sr-title" maxlength="120" autocomplete="off"></label>
  <label class="sr-f" data-req><span>ชื่อคลับหรือคนชวน <em>*</em></span><input id="sr-org" maxlength="80" autocomplete="off"><small>ชื่อนี้จะแสดงบนการ์ด</small></label>
  <div class="sr-two">
    <label class="sr-f" data-req><span>วันที่ <em>*</em></span><input id="sr-date" type="date"></label>
    <label class="sr-f" data-req><span>เวลาเริ่ม <em>*</em></span><input id="sr-time" type="time"></label>
  </div>
  <div class="sr-two">
    <label class="sr-f"><span>ระยะ (กม.)</span><input id="sr-km" inputmode="decimal" maxlength="6"></label>
    <label class="sr-f"><span>ถนนหรือเทรล</span><select id="sr-kind"><option value="">ยังไม่แน่ใจ</option><option value="road">ถนน</option><option value="trail">เทรล</option></select></label>
  </div>
  <label class="sr-f" data-req><span>จุดนัดพบ <em>*</em></span><input id="sr-place" maxlength="160" autocomplete="off"></label>
  <label class="sr-f"><span>อำเภอ</span><input id="sr-area" maxlength="80" autocomplete="off"></label>
  <label class="sr-f"><span>ลิงก์โพสต์ประกาศ</span><input id="sr-link" type="url" maxlength="500" placeholder="ถ้ามี"></label>
  <label class="sr-f"><span>โปสเตอร์</span><input id="sr-poster" type="file" accept="image/jpeg,image/png,image/webp"><small id="sr-poster-note">ถ้ามี รูป JPG PNG หรือ WebP</small></label>
  <label class="sr-f" data-req><span>ช่องทางให้ทีม NORX ติดต่อกลับ <em>*</em></span><input id="sr-contact" maxlength="120" placeholder="LINE ID เบอร์โทร หรือลิงก์เพจ" autocomplete="off"><small>ไม่แสดงบนเว็บ ใช้ถามข้อมูลเพิ่มเท่านั้น</small></label>
  <label class="sr-hp" aria-hidden="true">เว็บไซต์<input id="sr-website" tabindex="-1" autocomplete="off"></label>
  <div id="sr-bot"></div>
  <label class="sr-check"><input type="checkbox" id="sr-agree"><span>นัดนี้เป็นนัดจริง และยินดีให้ NORX แสดงข้อมูลกับโปสเตอร์นี้บนเว็บ</span></label>
  <p class="sr-err" id="sr-err" role="alert" hidden></p>
  <button type="submit" class="sr-send" id="sr-send">ส่งนัดให้ทีม NORX ตรวจ</button>
</form>
<div class="sr-done" id="sr-done" tabindex="-1" hidden><b>ได้รับนัดแล้ว</b><p>ทีม NORX จะตรวจข้อมูลก่อนแสดงบนเว็บ ถ้ามีคำถามจะติดต่อกลับตามช่องทางที่ให้ไว้</p><button type="button" class="sr-again" id="sr-again">ส่งอีกนัด</button></div>`;

// sent: a run went in (201). Sending again needs "ส่งอีกนัด" first, so one tap never makes two drafts (Codex QA P1, 26 Dec 2026).
// botState (Cloudflare Turnstile, on once the Worker has both keys): "wait" checking, "ready" token in hand, "tick" Cloudflare wants a tick,
// "error" the check could not load or run. Most people never see the box (appearance interaction-only), like the cart's bot check.
let siteKey = null, botToken = "", botState = "off", botWidget = null, sending = false, sent = false, cfgReady = null;
const BOT_JS = "https://challenges.cloudflare.com/turnstile/v0/api.js?onload=norxSrBot&render=explicit";
// Preview sites only (*.workers.dev): ?botcheck=pass | block | tick shows the real box with Cloudflare's public test keys.
// A test key makes only test tokens, which the live site's secret refuses, so it can never send a real run.
const BOT_TEST_KEYS = { pass: "1x00000000000000000000AA", block: "2x00000000000000000000AB", tick: "3x00000000000000000000FF" };
const botTest = () => /\.workers\.dev$/.test(location.hostname) ? BOT_TEST_KEYS[new URLSearchParams(location.search).get("botcheck")] || null : null;

/** A big phone photo is drawn smaller in the browser, so it fits the 4 MB limit and sends quickly. */
async function shrink(file) {
  if (!file) return null;
  if (file.size <= 1.5 * 1024 * 1024 && /^image\/(jpeg|png|webp)$/.test(file.type)) {
    const ok = await new Promise((r) => { const i = new Image(); i.onload = () => r(Math.max(i.naturalWidth, i.naturalHeight) <= MAX_SIDE); i.onerror = () => r(false); i.src = URL.createObjectURL(file); });
    if (ok) return file;
  }
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  const s = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const cv = document.createElement("canvas"); cv.width = Math.round(img.naturalWidth * s); cv.height = Math.round(img.naturalHeight * s);
  cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
  const blob = await new Promise((r) => cv.toBlob(r, "image/jpeg", 0.86));
  if (!blob || blob.size > MAX_BYTES) throw new Error("big");
  return new File([blob], "poster.jpg", { type: "image/jpeg" });
}

function loadBot(key) {
  const box = $("sr-bot"); if (!box || !key) return;
  botState = "wait"; botToken = "";
  const draw = () => {
    const el = $("sr-bot"); if (!el || !window.turnstile) { botState = "error"; return; }
    try {
      // "flexible" needs 300px; on a narrow phone the form is thinner, so the small box is used there.
      // (Measured on the form: the empty box itself is display:none until Cloudflare fills it.)
      botWidget = window.turnstile.render(el, { sitekey: key, action: "submit_run", theme: "light", language: "th",
        size: ($("sr-form") || el).clientWidth >= 300 ? "flexible" : "compact", appearance: "interaction-only",
        callback: (t) => { botToken = t; botState = "ready"; },
        "expired-callback": () => { botToken = ""; botState = "wait"; },
        "timeout-callback": () => { botToken = ""; botState = "tick"; },
        "before-interactive-callback": () => { botState = "tick"; },
        "error-callback": () => { botToken = ""; botState = "error"; } });
    } catch { botState = "error"; }
  };
  if (window.turnstile) return draw();
  window.norxSrBot = draw;
  if (document.querySelector('script[data-norx-sr-bot]')) return;
  const s = document.createElement("script"); s.src = BOT_JS; s.async = true; s.dataset.norxSrBot = "1";
  s.onerror = () => { botState = "error"; }; document.head.append(s);
}

/** A fresh check after each send: a Turnstile token works once only. */
function resetBot() {
  if (!siteKey) return;
  botToken = ""; botState = "wait";
  if (window.turnstile && botWidget !== null) { try { window.turnstile.reset(botWidget); } catch { botState = "error"; } }
}

/** Most checks finish in a second or two with nothing to tick, so a send waits for one (up to 10 s) instead of failing. */
async function waitBot(ms = 10000) {
  const end = Date.now() + ms;
  while (!botToken && botState === "wait" && Date.now() < end) await new Promise((r) => setTimeout(r, 200));
  return !!botToken;
}

const BOT_MSG = {
  tick: "ติ๊กช่องยืนยันว่าเป็นคนด้านบนก่อน แล้วกดส่งอีกครั้ง",
  error: "ระบบกันสแปมโหลดไม่ขึ้น รีเฟรชหน้านี้แล้วลองใหม่ ถ้ายังไม่ได้ ทักแชทเพจ NORX : Crafting Movement",
  wait: "ยังตรวจว่าเป็นคนไม่เสร็จ รอสักครู่แล้วกดส่งอีกครั้ง ข้อมูลที่กรอกยังอยู่ครบ" };

function err(msg, focus) { const e = $("sr-err"); e.textContent = msg; e.hidden = false; if (focus) focus.focus(); }

/** Marks what is missing and returns the messages (an empty list = ready). Run again after any wait: people can keep editing (Codex QA P2). */
function checkForm() {
  const miss = FIELDS.filter(([id]) => !$(id).value.trim());
  for (const [id] of FIELDS) $(id).closest(".sr-f").classList.toggle("bad", miss.some(([m]) => m === id));
  const link = $("sr-link").value.trim(), badLink = link && !/^https:\/\//i.test(link);
  $("sr-link").closest(".sr-f").classList.toggle("bad", !!badLink);
  const msgs = [];
  if (miss.length) msgs.push("กรอกช่องที่มี * ให้ครบ (" + miss.map(([, n]) => n).join(", ") + ")");
  if (badLink) msgs.push("ลิงก์โพสต์ต้องขึ้นต้นด้วย https://");
  if (!$("sr-agree").checked) msgs.push("ติ๊กยืนยันว่าเป็นนัดจริงก่อนส่ง");
  return { msgs, link, focus: miss.length ? $(miss[0][0]) : badLink ? $("sr-link") : $("sr-agree") };
}

async function send(ev) {
  ev.preventDefault();
  if (sending || sent) return;
  const first = checkForm();
  if (first.msgs.length) return err(first.msgs.join(" · "), first.focus);
  $("sr-err").hidden = true;
  const btn = $("sr-send"); btn.disabled = true; btn.textContent = "กำลังส่ง…"; sending = true;
  try {
    // The form opens before the server says whether the check is on: wait for that answer, then for the check (Codex QA P2).
    if (cfgReady) await cfgReady;
    if (siteKey && !botToken && !(await waitBot())) return err(BOT_MSG[botState] || BOT_MSG.wait);
    const now = checkForm(); // what is in the form now, after the waits
    if (now.msgs.length) return err(now.msgs.join(" · "), now.focus);
    let poster = null;
    try { poster = await shrink($("sr-poster").files[0]); } catch { return err("อ่านรูปโปสเตอร์ไม่ได้ ลองเลือกรูปอื่น หรือส่งโดยไม่มีโปสเตอร์", $("sr-poster")); }
    const data = { title: $("sr-title").value.trim(), organizer: $("sr-org").value.trim(), date: $("sr-date").value, startTime: $("sr-time").value,
      distanceKm: $("sr-km").value.trim(), kind: $("sr-kind").value, place: $("sr-place").value.trim(), area: $("sr-area").value.trim(),
      sourceUrl: now.link, contact: $("sr-contact").value.trim(), agree: $("sr-agree").checked, website: $("sr-website").value, turnstile: botToken };
    const fd = new FormData(); fd.append("data", JSON.stringify(data)); if (poster) fd.append("poster", poster);
    let r, out = {};
    try { r = await fetch(API, { method: "POST", body: fd, credentials: "same-origin" }); out = await r.json().catch(() => ({})); }
    catch { resetBot(); return err("ส่งไม่สำเร็จ เช็กอินเทอร์เน็ตแล้วลองใหม่ ข้อมูลที่กรอกยังอยู่ครบ"); } // the token may be used up already (Codex QA P3)
    if (r.status === 201) { sent = true; $("sr-form").hidden = true; $("sr-done").hidden = false; $("sr-done").focus(); return; }
    if (out.error === "PREVIEW") return err("หน้านี้เป็นหน้าทดลอง ส่งนัดได้จากเว็บ norxcraftingmovement.com");
    err(out.message || "ส่งไม่สำเร็จ ลองใหม่อีกครั้ง ข้อมูลที่กรอกยังอยู่ครบ");
    // The check was switched on after this form opened, or its first answer never came: ask again so the box appears.
    if (out.error === "BOT" && !siteKey) cfgReady = loadConfig(); else resetBot();
  } finally { sending = false; if (!sent) { btn.disabled = false; btn.textContent = "ส่งนัดให้ทีม NORX ตรวจ"; } }
}

/** Asks the server whether the check is on (and its public site key), then starts the box. */
async function loadConfig() {
  try {
    const signal = typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined;
    const c = await (await fetch(API, { credentials: "same-origin", signal })).json(); siteKey = c.turnstileSiteKey || null;
  } catch { /* the server still checks */ }
  siteKey = botTest() || siteKey;
  loadBot(siteKey);
}

export async function openForm() {
  const box = $("sr-box"); if (!box) return;
  sent = false; sending = false;
  $("send-run").hidden = true;
  box.innerHTML = FORM;
  $("sr-form").addEventListener("submit", send);
  for (const [id] of FIELDS) $(id).addEventListener("input", () => $(id).closest(".sr-f").classList.remove("bad"));
  $("sr-poster").addEventListener("change", () => { const f = $("sr-poster").files[0]; $("sr-poster-note").textContent = f ? f.name : "ถ้ามี รูป JPG PNG หรือ WebP"; });
  $("sr-again").addEventListener("click", () => { sent = false; $("sr-send").disabled = false; $("sr-send").textContent = "ส่งนัดให้ทีม NORX ตรวจ"; $("sr-form").reset(); for (const [id] of FIELDS) $(id).closest(".sr-f").classList.remove("bad"); $("sr-poster-note").textContent = "ถ้ามี รูป JPG PNG หรือ WebP"; $("sr-done").hidden = true; $("sr-form").hidden = false; $("sr-h").focus(); resetBot(); });
  $("sr-h").focus();
  cfgReady = loadConfig();
  await cfgReady;
}
