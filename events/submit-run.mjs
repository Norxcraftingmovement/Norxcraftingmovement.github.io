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
let siteKey = null, botToken = "", sending = false, sent = false;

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
  window.norxSrBot = () => window.turnstile && window.turnstile.render(box, { sitekey: key, callback: (t) => { botToken = t; }, "expired-callback": () => { botToken = ""; } });
  const s = document.createElement("script"); s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?onload=norxSrBot&render=explicit"; s.async = true; document.head.append(s);
}

function err(msg, focus) { const e = $("sr-err"); e.textContent = msg; e.hidden = false; if (focus) focus.focus(); }

async function send(ev) {
  ev.preventDefault();
  if (sending || sent) return;
  const miss = FIELDS.filter(([id]) => !$(id).value.trim());
  for (const [id] of FIELDS) $(id).closest(".sr-f").classList.toggle("bad", miss.some(([m]) => m === id));
  const link = $("sr-link").value.trim(), badLink = link && !/^https:\/\//i.test(link);
  $("sr-link").closest(".sr-f").classList.toggle("bad", !!badLink);
  const msgs = [];
  if (miss.length) msgs.push("กรอกช่องที่มี * ให้ครบ (" + miss.map(([, n]) => n).join(", ") + ")");
  if (badLink) msgs.push("ลิงก์โพสต์ต้องขึ้นต้นด้วย https://");
  if (!$("sr-agree").checked) msgs.push("ติ๊กยืนยันว่าเป็นนัดจริงก่อนส่ง");
  if (siteKey && !botToken) msgs.push("รอให้ช่องตรวจกันสแปมขึ้นเครื่องหมายถูกก่อน");
  if (msgs.length) return err(msgs.join(" · "), miss.length ? $(miss[0][0]) : badLink ? $("sr-link") : $("sr-agree"));
  $("sr-err").hidden = true;
  const btn = $("sr-send"); btn.disabled = true; btn.textContent = "กำลังส่ง…"; sending = true;
  try {
    let poster = null;
    try { poster = await shrink($("sr-poster").files[0]); } catch { return err("อ่านรูปโปสเตอร์ไม่ได้ ลองเลือกรูปอื่น หรือส่งโดยไม่มีโปสเตอร์", $("sr-poster")); }
    const data = { title: $("sr-title").value.trim(), organizer: $("sr-org").value.trim(), date: $("sr-date").value, startTime: $("sr-time").value,
      distanceKm: $("sr-km").value.trim(), kind: $("sr-kind").value, place: $("sr-place").value.trim(), area: $("sr-area").value.trim(),
      sourceUrl: link, contact: $("sr-contact").value.trim(), agree: true, website: $("sr-website").value, turnstile: botToken };
    const fd = new FormData(); fd.append("data", JSON.stringify(data)); if (poster) fd.append("poster", poster);
    let r, out = {};
    try { r = await fetch(API, { method: "POST", body: fd, credentials: "same-origin" }); out = await r.json().catch(() => ({})); }
    catch { return err("ส่งไม่สำเร็จ เช็กอินเทอร์เน็ตแล้วลองใหม่ ข้อมูลที่กรอกยังอยู่ครบ"); }
    if (r.status === 201) { sent = true; $("sr-form").hidden = true; $("sr-done").hidden = false; $("sr-done").focus(); return; }
    if (out.error === "PREVIEW") return err("หน้านี้เป็นหน้าทดลอง ส่งนัดได้จากเว็บ norxcraftingmovement.com");
    err(out.message || "ส่งไม่สำเร็จ ลองใหม่อีกครั้ง ข้อมูลที่กรอกยังอยู่ครบ");
    if (siteKey && window.turnstile) { botToken = ""; try { window.turnstile.reset(); } catch { /* the box resets itself on expiry */ } }
  } finally { sending = false; if (!sent) { btn.disabled = false; btn.textContent = "ส่งนัดให้ทีม NORX ตรวจ"; } }
}

export async function openForm() {
  const box = $("sr-box"); if (!box) return;
  sent = false; sending = false;
  $("send-run").hidden = true;
  box.innerHTML = FORM;
  $("sr-form").addEventListener("submit", send);
  for (const [id] of FIELDS) $(id).addEventListener("input", () => $(id).closest(".sr-f").classList.remove("bad"));
  $("sr-poster").addEventListener("change", () => { const f = $("sr-poster").files[0]; $("sr-poster-note").textContent = f ? f.name : "ถ้ามี รูป JPG PNG หรือ WebP"; });
  $("sr-again").addEventListener("click", () => { sent = false; $("sr-send").disabled = false; $("sr-send").textContent = "ส่งนัดให้ทีม NORX ตรวจ"; $("sr-form").reset(); for (const [id] of FIELDS) $(id).closest(".sr-f").classList.remove("bad"); $("sr-poster-note").textContent = "ถ้ามี รูป JPG PNG หรือ WebP"; $("sr-done").hidden = true; $("sr-form").hidden = false; $("sr-h").focus(); if (siteKey && window.turnstile) { botToken = ""; try { window.turnstile.reset(); } catch { /* ok */ } } });
  $("sr-h").focus();
  try { const c = await (await fetch(API, { credentials: "same-origin" })).json(); siteKey = c.turnstileSiteKey || null; loadBot(siteKey); } catch { /* the server still checks */ }
}
