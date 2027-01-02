// [Claude] "ส่งนัดวิ่ง" with Poster Studio, wired to the real send form and the sender's private link (2 Jan 2027).
// Look and steps: ลูน่า's flow that แมน approved on 2 Jan 2027 (events/poster-studio/manage-preview/), same renderer,
// 8 templates, fonts, colours, Home Terrain pictures and PNG export. Nothing is redrawn here.
//   /events/send/    fill the run once, make a poster (optional), send it. The answer gives the private link once.
//   /events/manage/  the private link (#k=…): status, change the facts, own poster look, call the run off.
// The secret stays after "#": the browser never sends it in the address; it goes in the Authorization header only.
// On preview sites (no writes) the same screens run against a local demo (run-demo.mjs) and say so on screen.
import { renderPoster, loadStudioFonts, exportBlob, THEMES, BACKGROUNDS, PALETTES, FONTS, TEXT_COLORS, resolveStyle, localPhoto } from "./renderer.mjs";
import { PRESETS, presetUrl, presetImage, availablePresets } from "./background-presets.mjs";

const $ = (id) => document.getElementById(id);
const MODE = document.body.dataset.mode === "admin" ? "admin" : document.body.dataset.mode === "manage" ? "manage" : "send";
const PROD = "https://norxcraftingmovement.com";
const KEY_STORE = "norx-send-key-v1", NEW_STORE = "norx-run-new-v1";
const FIELDS = [["title", "title"], ["club", "organizer"], ["date", "date"], ["time", "startTime"], ["km", "distanceKm"], ["kind", "kind"], ["place", "place"], ["area", "area"], ["source", "sourceUrl"]];
const REQUIRED = [["title", "ชื่อนัด"], ["club", "ชื่อคลับหรือคนชวน"], ["date", "วันที่"], ["time", "เวลาเริ่ม"], ["place", "จุดนัดพบ"]];
const KIND_LABEL = { road: "ROAD RUN", trail: "TRAIL RUN", "": "COMMUNITY RUN" };
const KIND_TH = { road: "ถนน", trail: "เทรล", "": "" };
const STATES = {
  pending: ["รอตรวจ", "ทีม NORX จะตรวจรายละเอียดก่อนแสดงบนเว็บ คุณสร้างรูปไปแชร์ได้เลย", ""],
  approved: ["ขึ้นเว็บแล้ว", "นัดนี้ผ่านตรวจแล้ว คัดลอกลิงก์แชร์ให้เพื่อนได้", "live"],
  revision: ["รอตรวจข้อมูลใหม่", "เก็บการแก้ไขแล้ว นัดพักจากหน้าเว็บไว้ก่อน จนกว่าทีม NORX จะตรวจรายละเอียดใหม่", "hold"],
  returned: ["ขอข้อมูลเพิ่ม", "ทีม NORX ขอให้ตรวจรายละเอียดอีกครั้ง แก้แล้วนัดจะกลับไปรอตรวจ", "hold"],
  rejected: ["ยังไม่ผ่านตรวจ", "นัดนี้ยังไม่แสดงบนเว็บ แก้รายละเอียดแล้วส่งให้ทีมตรวจใหม่ได้", "hold"],
  cancelled: ["แจ้งยกเลิกแล้ว", "นัดนี้หยุดแสดงบนเว็บแล้ว และทีม NORX เห็นว่าคุณแจ้งยกเลิก", "cancelled"],
  closed: ["ปิดแล้ว", "นัดนี้ไม่ได้แสดงบนเว็บแล้ว ถ้ามีคำถาม ทักแชทเพจ NORX", "cancelled"],
};
const freshLook = () => ({ theme: "minimal", format: "post", background: "auto", palette: "auto", textColor: "auto", font: "auto", ink: "white", focus: 0.5, presetId: "", photoKind: "none" });

let api = null, demo = false, secret = "", run = null;              // run: what the server said about the sender's run
let facts = { title: "", organizer: "", date: "", startTime: "", distanceKm: "", kind: "", place: "", area: "", sourceUrl: "" };
let look = freshLook(), photo = null, photoFile = null, page = "", editing = false, personal = false, sending = false;
let fontsReady = Promise.resolve(), presetFilter = "all", presetReady = 0, photoTicket = 0, toastTimer = 0, siteKey = null, botToken = "";

// ---------- small helpers ----------
function toast(s) { clearTimeout(toastTimer); $("toast").textContent = s; $("toast").hidden = false; toastTimer = setTimeout(() => ($("toast").hidden = true), 3900); }
function pressed(name, value) { document.querySelectorAll("[data-" + name + "]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset[name.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] === value))); }
function dateText(v) { if (!v) return ""; const n = new Date(v + "T12:00:00+07:00"); if (!Number.isFinite(+n)) return ""; return new Intl.DateTimeFormat("th-TH-u-ca-gregory", { weekday: "short", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Bangkok" }).format(n); }
const posterFacts = () => ({ title: facts.title, club: facts.organizer, date: dateText(facts.date), time: facts.startTime ? facts.startTime + " น." : "", distance: facts.distanceKm ? String(facts.distanceKm) : "", place: facts.place, type: KIND_LABEL[facts.kind || ""] });
const renderOpts = (format = look.format) => ({ theme: look.theme, format, background: look.background, palette: look.palette, textColor: look.textColor, font: look.font, focus: look.focus, photo, overlayColor: look.ink });
function setCanvas(target, v) { target.width = v.width; target.height = v.height; target.getContext("2d").drawImage(v, 0, 0); return v; }
function showError(id, msg) { const e = $(id); e.textContent = msg; e.hidden = !msg; }
function uuid() { if (crypto.randomUUID) return crypto.randomUUID(); const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128; const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join(""); return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20); }
const lookForServer = () => ({ theme: look.theme, format: look.format, background: look.background, palette: look.palette, textColor: look.textColor, font: look.font, ink: look.ink, focus: look.focus, presetId: look.presetId, photoKind: look.photoKind });
function takeLook(d) { const f = freshLook(); if (!d || typeof d !== "object") return f; for (const k of Object.keys(f)) if (d[k] !== undefined && d[k] !== null) f[k] = d[k]; return f; }

// ---------- the real server, or the preview demo ----------
async function realApi() {
  // files: pictures that go with an edit (a redrawn studio poster) or a look (a new own photo). Then the request is
  // multipart, with the same JSON in the field "data".
  const call = async (body, files = {}) => {
    const list = Object.entries(files).filter(([, f]) => f);
    let payload = JSON.stringify(body), headers = { "Content-Type": "application/json", Authorization: "Bearer " + secret };
    if (list.length) { payload = new FormData(); payload.append("data", JSON.stringify(body)); for (const [k, f] of list) payload.append(k, f); headers = { Authorization: "Bearer " + secret }; }
    let r; try { r = await fetch("/api/events/manage", { method: "POST", credentials: "same-origin", cache: "no-store", referrerPolicy: "no-referrer", headers, body: payload }); }
    catch { return { error: "NETWORK", message: "ต่ออินเทอร์เน็ตไม่ได้ ลองใหม่อีกครั้ง" }; }
    if (body.action === "photo") return r.ok ? { blob: await r.blob() } : { error: "NOT_FOUND" };
    const out = await r.json().catch(() => ({})); return r.ok ? out : { error: out.error || "ERROR", message: out.message || "ทำไม่สำเร็จ ลองใหม่อีกครั้ง", status: r.status };
  };
  return {
    open: async () => { try { const c = await (await fetch("/api/events/submit", { credentials: "same-origin", cache: "no-store" })).json(); return c; } catch { return { open: true }; } },
    send: async (fd) => {
      let r; try { r = await fetch("/api/events/submit", { method: "POST", body: fd, credentials: "same-origin", referrerPolicy: "no-referrer" }); }
      catch { return { error: "NETWORK" }; }
      const out = await r.json().catch(() => ({})); return r.status === 201 ? out : { error: out.error || "ERROR", message: out.message, status: r.status };
    },
    call,
  };
}

// ---------- screens ----------
function navigate(to) {
  page = to;
  for (const p of ["loading", "link-error", "form", "poster", "manage"]) $(p + "-page").hidden = p !== to;
  const order = ["form", "poster", "manage"];
  $("steps").hidden = !order.includes(to) || (MODE === "manage" && !editing && !personal && to !== "manage");
  document.querySelectorAll("[data-step]").forEach((e) => { e.classList.toggle("active", e.dataset.step === to); e.classList.toggle("done", order.indexOf(e.dataset.step) < order.indexOf(to)); });
  if (to === "form") fillForm();
  else if (to === "poster") { $("submit-box").hidden = personal; $("personal-box").hidden = !personal; $("continue-quick").textContent = personal ? "กลับหน้านัด" : "ต่อไป · ส่งนัด"; $("poster-kind").textContent = personal ? "รูปของคุณ" : "ตัวอย่าง"; poster(); }
  else if (to === "manage") showRun();
  window.scrollTo(0, 0);
}
function fillForm() {
  for (const [id, k] of FIELDS) $(id).value = facts[k] ?? "";
  $("form-heading").textContent = editing ? "แก้รายละเอียดนัด" : "ชวนกันออกไปวิ่ง";
  $("form-intro").textContent = editing ? (run?.state === "approved" ? "นัดที่ขึ้นเว็บแล้ว ถ้าแก้ จะพักจากหน้าเว็บจนกว่าทีม NORX จะตรวจใหม่" : "แก้แล้วกดบันทึก ทีม NORX จะเห็นข้อมูลล่าสุด")
    : "กรอกรายละเอียดนัด แล้วสร้างรูปไว้ชวนเพื่อนได้เลย ทีม NORX จะตรวจก่อนแสดงบนเว็บ";
  $("next").textContent = editing ? "บันทึกการแก้ไข" : "ต่อไป · ทำโปสเตอร์";
  $("edit-cancel").hidden = !editing; $("contact-field").hidden = editing;
  showError("form-error", "");
}
function readForm() { const f = {}; for (const [id, k] of FIELDS) f[k] = $(id).value.trim(); return f; }
function checkForm() {
  const miss = REQUIRED.filter(([id]) => !$(id).value.trim()); if (!editing && !$("contact").value.trim()) miss.push(["contact", "ช่องทางให้ทีม NORX ติดต่อกลับ"]);
  for (const [id] of [...REQUIRED, ["contact"]]) $(id).classList.toggle("bad", miss.some(([m]) => m === id));
  const km = $("km").value.trim(), link = $("source").value.trim(), msgs = [];
  if (miss.length) msgs.push("กรอกช่องที่มี * ให้ครบ (" + miss.map(([, n]) => n).join(", ") + ")");
  if (km && (!/^\d+(\.\d+)?$/.test(km) || Number(km) <= 0)) msgs.push("ใส่ระยะเป็นตัวเลขมากกว่า 0");
  if (link && !/^https:\/\//i.test(link)) msgs.push("ลิงก์โพสต์ต้องขึ้นต้นด้วย https://");
  showError("form-error", msgs.join(" · "));
  if (msgs.length) { (miss.length ? $(miss[0][0]) : $("form-error")).focus(); return false; }
  return true;
}

// ---------- poster studio (same controls as the approved flow) ----------
function syncControls() {
  const alpha = look.format === "overlay";
  $("photo-row").hidden = alpha; $("preset-panel").hidden = alpha || presetReady === 0; $("paper-options").hidden = alpha || !!photo;
  $("colors").hidden = !alpha && !photo; $("clear-photo").hidden = !photo; $("photo-adjust").hidden = !photo;
  $("focus").value = Math.round(look.focus * 100); $("accent-label").textContent = alpha ? "สีกราฟิก PNG" : "สีหัวเรื่องและตัวเลข";
  $("photo-note").textContent = photo ? (look.photoKind === "preset" ? "ภาพประกอบ AI · Home Terrain" : MODE === "send" ? "รูปจากเครื่องของคุณ · ส่งไปพร้อมนัดแบบส่วนตัว ไม่แสดงบนเว็บ" : "รูปของคุณ")
    : look.photoKind === "upload" ? "รูปจากเครื่องไม่ได้อยู่ในเครื่องนี้ เลือกรูปอีกครั้ง" : "ไม่ใส่รูปก็ได้ เลือกสีพื้นหลังหรือลายได้";
  for (const [key, value] of [["theme", look.theme], ["format", look.format], ["ink", look.ink], ["palette", look.palette], ["background", look.background], ["font", look.font], ["accent", look.textColor], ["preset", look.presetId]]) pressed(key, value);
  $("theme-count").textContent = (Object.keys(THEMES).indexOf(look.theme) + 1) + "/8 · ปัดดูแบบอื่น";
  $("style-note").hidden = !resolveStyle({ ...renderOpts(), photo: !!photo }).adjusted;
}
function poster(thumbs = true) {
  try {
    const canvas = renderPoster(posterFacts(), renderOpts()); setCanvas($("poster"), canvas); canvas.width = 1;
    $("poster-size").textContent = $("poster").width + " × " + $("poster").height; $("canvas-wrap").classList.toggle("alpha", look.format === "overlay");
    showError("poster-error", ""); for (const id of ["save-poster", "save-quick", "send"]) $(id).disabled = false; syncControls();
    if (thumbs) for (const c of document.querySelectorAll("[data-thumb]")) { const v = renderPoster(posterFacts(), { ...renderOpts("post"), theme: c.dataset.thumb }); c.width = 108; c.height = 135; c.getContext("2d").drawImage(v, 0, 0, 108, 135); v.width = 1; }
  } catch (e) { showError("poster-error", e.message); for (const id of ["save-poster", "save-quick", "send"]) $(id).disabled = true; }
}
const COLOR_NAMES = { auto: "ตามแบบ", paper: "Paper", ink: "Ink", stone: "Stone", white: "ขาว", black: "ดำ", ember: "Ember", forest: "Forest", moss: "Moss", clay: "Clay", sand: "Sand", sky: "Sky", navy: "Navy", plum: "Plum", lemon: "Lemon", lime: "Lime", ice: "Ice" };
function buildStudio() {
  for (const [id, meta] of Object.entries(THEMES)) {
    const b = document.createElement("button"); b.type = "button"; b.dataset.theme = id; b.setAttribute("aria-pressed", String(id === look.theme));
    const thumb = document.createElement("canvas"); thumb.dataset.thumb = id; const label = document.createElement("span"); label.textContent = meta.name;
    b.append(thumb, label); b.onclick = () => { look.theme = id; poster(false); }; $("templates").append(b);
  }
  const choices = (id, values, kind, set) => { for (const k of Object.keys(values)) {
    const b = document.createElement("button"); b.type = "button"; b.dataset[kind] = k; b.setAttribute("aria-pressed", String(k === "auto"));
    const label = kind === "font" || kind === "background" ? values[k] : COLOR_NAMES[k]; b.setAttribute("aria-label", label);
    const preview = document.createElement(kind === "font" ? "span" : "i");
    if (kind === "font") { preview.textContent = "Aa 15"; preview.className = "font-sample font-" + k; } else { preview.className = "swatch " + k; if (kind !== "background" && values[k]) preview.style.backgroundColor = values[k]; }
    const t = document.createElement("span"); t.textContent = label; b.append(preview, t); b.onclick = () => { set(k); poster(true); }; $(id).append(b);
  } };
  choices("palettes", PALETTES, "palette", (v) => (look.palette = v)); choices("backgrounds", BACKGROUNDS, "background", (v) => (look.background = v));
  choices("fonts", FONTS, "font", (v) => (look.font = v)); choices("accents", TEXT_COLORS, "accent", (v) => (look.textColor = v));
  const filter = () => { for (const b of document.querySelectorAll("[data-preset]")) b.hidden = b.dataset.ready !== "true" || (presetFilter !== "all" && b.dataset.category !== presetFilter); pressed("preset-filter", presetFilter); };
  for (const b of document.querySelectorAll("[data-preset-filter]")) b.onclick = () => { presetFilter = b.dataset.presetFilter; filter(); };
  availablePresets().then((list) => { for (const [id, name, category] of list) {
    const b = document.createElement("button"); b.type = "button"; b.dataset.preset = id; b.dataset.category = category; b.setAttribute("aria-pressed", "false"); b.setAttribute("aria-label", name); b.hidden = true;
    const img = new Image(); img.alt = ""; img.width = 128; img.height = 160; img.decoding = "async"; const label = document.createElement("span"); label.textContent = name; b.append(img, label); $("preset-choices").append(b);
    img.onload = () => { b.dataset.ready = "true"; presetReady++; filter(); if (page === "poster") syncControls(); }; img.onerror = () => b.remove();
    b.onclick = async () => { const t = ++photoTicket; try { const full = await presetImage(id); if (t !== photoTicket) return; photo = full; photoFile = null; look.presetId = id; look.photoKind = "preset"; look.focus = 0.5; $("photo").value = ""; poster(true); } catch { if (t === photoTicket) toast("เปิดภาพพื้นหลังนี้ไม่ได้ ลองใหม่อีกครั้ง"); } };
    img.src = presetUrl(id, true);
  } });
  $("photo").onchange = async () => { const t = ++photoTicket, file = $("photo").files[0]; try { const image = await localPhoto(file); if (t !== photoTicket || !image) return; photo = image; photoFile = file; look.presetId = ""; look.photoKind = "upload"; look.focus = 0.5; poster(true); } catch (e) { if (t === photoTicket) toast(e.message); } };
  $("clear-photo").onclick = () => { ++photoTicket; photo = null; photoFile = null; look.photoKind = "none"; look.presetId = ""; look.focus = 0.5; $("photo").value = ""; poster(true); };
  $("focus").oninput = () => { look.focus = Number($("focus").value) / 100; poster(false); };
  document.querySelectorAll("[data-format]").forEach((b) => (b.onclick = () => { look.format = b.dataset.format; poster(false); }));
  document.querySelectorAll("[data-ink]").forEach((b) => (b.onclick = () => { look.ink = b.dataset.ink; if (look.format === "overlay") look.textColor = "auto"; poster(true); }));
}
async function download(format = look.format) {
  try {
    const v = renderPoster(posterFacts(), renderOpts(format)); const blob = await exportBlob(v, format); v.width = 1;
    const name = "norx-run-" + (facts.date || "poster") + "-" + format + ".png", file = new File([blob], name, { type: "image/png" });
    // Phones: the share menu saves to Photos or posts straight away. Elsewhere: a normal download.
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e?.name === "AbortError") return; }
    }
    const url = URL.createObjectURL(blob), a = document.createElement("a"); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast("บันทึกรูปแล้ว");
  } catch { toast("บันทึกรูปไม่ได้ ลองใหม่อีกครั้ง"); }
}

// ---------- sending ----------
async function shrinkPhoto(file, maxSide = 1600) {
  const img = await localPhoto(file); const s = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const cv = document.createElement("canvas"); cv.width = Math.round(img.naturalWidth * s); cv.height = Math.round(img.naturalHeight * s); cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
  const blob = await new Promise((r) => cv.toBlob(r, "image/jpeg", 0.86)); cv.width = 1;
  if (!blob || blob.size > 4 * 1024 * 1024) throw new Error("big"); return new File([blob], "photo.jpg", { type: "image/jpeg" });
}
async function studioPosterFile() {
  const v = renderPoster(posterFacts(), renderOpts("post"));
  const blob = await new Promise((r) => v.toBlob(r, "image/jpeg", 0.9)); v.width = 1;
  if (!blob) throw new Error("poster"); return new File([blob], "poster.jpg", { type: "image/jpeg" });
}
function sendKey() { try { let k = sessionStorage.getItem(KEY_STORE); if (!k) { k = uuid(); sessionStorage.setItem(KEY_STORE, k); } return k; } catch { return uuid(); } }
async function send() {
  if (sending) return;
  const attach = document.querySelector("input[name=attach]:checked")?.value || "studio", own = $("own-poster").files[0];
  const msgs = [];
  if (attach === "own" && !own) msgs.push("เลือกไฟล์โปสเตอร์ของคลับ หรือเลือกแบบอื่น");
  if (!$("agree").checked) msgs.push("ติ๊กยืนยันว่าเป็นนัดจริงก่อนส่ง");
  if (siteKey && !botToken) msgs.push("รอให้ช่องตรวจกันสแปมขึ้นเครื่องหมายถูกก่อน");
  if (msgs.length) { showError("send-error", msgs.join(" · ")); (attach === "own" && !own ? $("own-poster") : $("agree")).focus(); return; }
  showError("send-error", ""); sending = true; const btn = $("send"); btn.disabled = true; btn.textContent = "กำลังส่ง…";
  try {
    let posterFile = null, sourcePhoto = null;
    try { posterFile = attach === "studio" ? await studioPosterFile() : attach === "own" ? await shrinkPhoto(own) : null; }
    catch { return showError("send-error", "อ่านรูปโปสเตอร์ไม่ได้ ลองเลือกรูปอื่น หรือส่งโดยไม่แนบโปสเตอร์"); }
    if (look.photoKind === "upload" && photoFile) { try { sourcePhoto = await shrinkPhoto(photoFile); } catch { sourcePhoto = null; } }
    const data = { ...facts, contact: $("contact").value.trim(), agree: true, website: $("website").value, turnstile: botToken, key: sendKey(), design: lookForServer(), posterFrom: attach === "own" ? "own" : "studio" };
    const fd = new FormData(); fd.append("data", JSON.stringify(data)); if (posterFile) fd.append("poster", posterFile); if (sourcePhoto) fd.append("photo", sourcePhoto);
    const out = await api.send(fd);
    if (out.error === "NETWORK") return showError("send-error", "ส่งไม่สำเร็จ เช็กอินเทอร์เน็ตแล้วกดส่งอีกครั้ง ข้อมูลยังอยู่ครบ และจะไม่ส่งซ้ำ");
    if (out.error) { if (siteKey && window.turnstile) { botToken = ""; try { window.turnstile.reset(); } catch { /* resets itself */ } } return showError("send-error", out.message || "ส่งไม่สำเร็จ ลองใหม่อีกครั้ง ข้อมูลยังอยู่ครบ"); }
    try { sessionStorage.removeItem(KEY_STORE); } catch { /* ok */ }
    if (!out.manage) { // no private link yet (bot field filled, or the link is not switched on): the run is in, say so plainly
      const box = $("submit-box"); box.replaceChildren(); const h = document.createElement("h2"); h.textContent = "ได้รับนัดแล้ว";
      const p = document.createElement("p"); p.textContent = "ทีม NORX จะตรวจข้อมูลก่อนแสดงบนเว็บ ถ้ามีคำถามจะติดต่อกลับตามช่องทางที่ให้ไว้"; box.append(h, p); box.scrollIntoView({ block: "center" }); return;
    }
    try { sessionStorage.setItem(NEW_STORE, JSON.stringify({ poster: out.poster || "none", photo: out.photo || "none" })); } catch { /* ok */ }
    location.replace(out.manage);
  } finally { sending = false; btn.disabled = false; btn.textContent = "ส่งนัดให้ทีม NORX ตรวจ"; }
}
function loadBot(key) {
  const box = $("bot"); if (!box || !key) return;
  window.norxRunBot = () => window.turnstile && window.turnstile.render(box, { sitekey: key, callback: (t) => { botToken = t; }, "expired-callback": () => { botToken = ""; } });
  const s = document.createElement("script"); s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?onload=norxRunBot&render=explicit"; s.async = true; document.head.append(s);
}

// ---------- the sender's run ----------
function takeRun(r) { run = r; facts = { ...facts, ...r.facts, distanceKm: r.facts.distanceKm === null || r.facts.distanceKm === undefined ? "" : String(r.facts.distanceKm) }; }
function showRun() {
  const [label, note, tone] = STATES[run.state] || STATES.pending;
  $("state-label").textContent = label; $("state-label").className = "badge " + tone;
  $("manage-title").textContent = run.state === "pending" && newInfo ? "ได้รับนัดแล้ว" : "นัดของคุณ";
  $("event-title").textContent = facts.title; $("event-club").textContent = facts.organizer;
  $("event-date").textContent = [dateText(facts.date), facts.startTime ? facts.startTime + " น." : ""].filter(Boolean).join(" · ");
  $("event-place").textContent = [facts.place, facts.area].filter(Boolean).join(" · ");
  $("event-distance").textContent = [facts.distanceKm ? facts.distanceKm + " กม." : "", KIND_TH[facts.kind || ""]].filter(Boolean).join(" · ") || "ไม่ระบุ";
  $("sent-at").textContent = run.sentAt ? "ส่งเมื่อ " + new Intl.DateTimeFormat("th-TH-u-ca-gregory", { day: "numeric", month: "short", timeZone: "Asia/Bangkok" }).format(new Date(run.sentAt)) : "";
  $("state-note").textContent = note + (run.posterHidden && !["cancelled", "closed"].includes(run.state) ? " โปสเตอร์เดิมพักไว้ เพราะวันหรือจุดนัดเปลี่ยน" : "");
  $("review-note").hidden = !run.note; $("review-note").textContent = run.note ? "ข้อความจากทีม NORX: " + run.note : "";
  $("private-url").value = location.origin + location.pathname + "#k=" + secret;
  $("public-box").hidden = !run.publicUrl; $("public-url").value = run.publicUrl || ""; $("open-public").href = run.publicUrl || "#";
  $("quick-copy").textContent = run.publicUrl ? "คัดลอกลิงก์แชร์" : "คัดลอกลิงก์ส่วนตัว";
  $("quick-note").textContent = run.publicUrl ? "แชร์ลิงก์สาธารณะให้เพื่อนได้เลย · ลิงก์ส่วนตัวเก็บไว้กับคุณ" : "เก็บลิงก์ส่วนตัวไว้เพื่อเปิดกลับมาแก้หรือดูสถานะ ไม่ต้องสมัครสมาชิก";
  const closed = ["cancelled", "closed"].includes(run.state);
  $("edit-event").hidden = closed; $("cancel-event").hidden = closed; $("cancel-confirm").hidden = true;
  $("once-note").hidden = !newInfo;
  $("photo-reload-note").hidden = !(look.photoKind === "upload" && !photo);
  try { setCanvas($("manage-poster"), renderPoster(posterFacts(), renderOpts("post"))); } catch { /* the card still shows the facts */ }
}
let newInfo = null;
function readSecret() { const m = /^#k=([A-Za-z0-9_-]{43}|demo-[a-z0-9]{8,})$/.exec(location.hash); return m ? m[1] : ""; }
function linkError(msg) { $("link-error").textContent = msg; navigate("link-error"); }
async function startManage() {
  secret = readSecret();
  if (!secret) return linkError("ลิงก์นี้ไม่ครบ คัดลอกลิงก์ส่วนตัวมาให้ครบทั้งบรรทัด หรือทักเพจ NORX เพื่อขอลิงก์ใหม่");
  try { newInfo = JSON.parse(sessionStorage.getItem(NEW_STORE) || "null"); sessionStorage.removeItem(NEW_STORE); } catch { newInfo = null; }
  navigate("loading");
  const out = await api.call({ action: "view" });
  if (out.error) return linkError(out.message || "เปิดนัดนี้ไม่ได้ ลองใหม่อีกครั้ง");
  takeRun(out.run); look = takeLook(run.design);
  if (look.photoKind === "preset" && look.presetId) { try { photo = await presetImage(look.presetId); } catch { photo = null; } }
  // The sender's own photo comes back from the server, so the same look opens on another phone. If it can't, the page
  // still opens and asks for the picture again when they change the look.
  if (look.photoKind === "upload" && run.hasPhoto) { try { const p = await api.call({ action: "photo" }); if (p.blob) photo = await localPhoto(new File([p.blob], "photo", { type: p.blob.type || "image/jpeg" })); } catch { photo = null; } }
  navigate("manage");
  if (newInfo) {
    if (newInfo.poster === "failed") toast("บันทึกนัดแล้ว แต่โปสเตอร์ยังไม่เข้า ทีม NORX จะขอโปสเตอร์ทางช่องทางที่ให้ไว้");
    else if (newInfo.photo === "failed") toast("บันทึกนัดแล้ว รูปพื้นหลังของคุณยังไม่เข้า เลือกรูปใหม่ได้ตอนปรับดีไซน์");
    else toast("ได้รับนัดแล้ว เก็บลิงก์ส่วนตัวไว้ได้เลย");
  }
}
const POSTER_KEYS = ["title", "organizer", "date", "startTime", "distanceKm", "kind", "place", "area"];
async function saveEdit() {
  const next = readForm();
  // The poster shows the date, time and place. When they change, the same studio look is drawn again with the new facts
  // and goes with the change (NORX checks both). An own club poster, or a look whose photo isn't on this device, can't be
  // redrawn here: the server then takes the old poster off (Luna review 2 Jan 2027, item 1).
  let posterFile = null;
  const changed = POSTER_KEYS.some((k) => String(next[k] ?? "") !== String(facts[k] ?? ""));
  if (changed && run.hasPoster && run.posterFrom === "studio" && !(look.photoKind === "upload" && !photo)) {
    const keep = facts; facts = { ...facts, ...next };
    try { posterFile = await studioPosterFile(); } catch { posterFile = null; } finally { facts = keep; }
  }
  const out = await api.call({ action: "edit", rev: run.rev, facts: next }, { poster: posterFile });
  if (out.error) { showError("form-error", out.message); return; }
  const before = run.state; newInfo = null; takeRun(out.run); editing = false; navigate("manage"); // the "shown once" note goes after the first change
  const off = out.run.posterHidden && changed ? " · โปสเตอร์เดิมพักไว้ เพราะวันหรือจุดนัดเปลี่ยน" : "";
  toast((out.run.state === "revision" && before === "approved" ? "บันทึกแล้ว · นัดพักจากหน้าเว็บจนกว่าจะตรวจใหม่" : "บันทึกแล้ว") + off);
}
async function saveDesign() {
  // A new photo from this device is kept with the look (private, never on the website), so the look opens the same on
  // another phone (Luna review, item 5). A photo that can't be read is left out and the look is saved without it.
  let newPhoto = null;
  if (look.photoKind === "upload" && photoFile) { try { newPhoto = await shrinkPhoto(photoFile); } catch { newPhoto = null; } }
  const out = await api.call({ action: "design", rev: run.rev, design: lookForServer() }, { photo: newPhoto });
  if (out.error) { showError("poster-error", out.message); return; }
  if (newPhoto) photoFile = null; // kept on the server now
  newInfo = null; takeRun(out.run); look.photoKind = run.design?.photoKind || look.photoKind; personal = false; navigate("manage"); toast("เก็บดีไซน์แล้ว · โปสเตอร์บนเว็บไม่เปลี่ยน");
}
async function cancelRun() {
  const out = await api.call({ action: "cancel" });
  if (out.error) { toast(out.message); return; }
  takeRun(out.run); showRun(); toast("แจ้งยกเลิกแล้ว นัดหยุดแสดงบนเว็บ");
}
async function copy(id, what) {
  const input = $(id); try { await navigator.clipboard.writeText(input.value); toast("คัดลอก" + what + "แล้ว"); }
  catch { input.focus(); input.select(); toast("เลือกลิงก์แล้ว กดคัดลอกบนเครื่องของคุณ"); }
}

// ---------- buttons ----------
function wire() {
  $("run-form").addEventListener("submit", async (ev) => {
    ev.preventDefault(); if (!checkForm()) return;
    if (editing) return saveEdit();
    facts = readForm(); personal = false; await fontsReady; navigate("poster");
  });
  for (const [id] of [...REQUIRED, ["contact"]]) $(id).addEventListener("input", () => $(id).classList.remove("bad"));
  $("edit-cancel").onclick = () => { editing = false; navigate("manage"); };
  $("save-quick").onclick = () => download(); $("save-poster").onclick = () => download();
  $("manage-save").onclick = () => download("post"); $("quick-save").onclick = () => download("post");
  $("continue-quick").onclick = () => { if (personal) { personal = false; navigate("manage"); } else $("submit-box").scrollIntoView({ block: "center" }); };
  $("skip-post").onclick = () => navigate("form");
  for (const r of document.querySelectorAll("input[name=attach]")) r.onchange = () => { $("own-poster-row").hidden = r.value !== "own" || !r.checked; };
  $("own-poster").onchange = () => { const f = $("own-poster").files[0]; showError("send-error", ""); $("own-poster-note").textContent = f ? f.name : "รูป JPG PNG หรือ WebP"; };
  $("send").onclick = send;
  $("edit-event").onclick = () => { editing = true; navigate("form"); };
  $("personal-edit").onclick = () => { personal = true; navigate("poster"); };
  $("back-manage").onclick = () => { personal = false; navigate("manage"); };
  $("save-design").onclick = saveDesign;
  $("quick-copy").onclick = () => (run?.publicUrl ? copy("public-url", "ลิงก์แชร์") : copy("private-url", "ลิงก์ส่วนตัว"));
  $("copy-private").onclick = () => copy("private-url", "ลิงก์ส่วนตัว"); $("copy-public").onclick = () => copy("public-url", "ลิงก์แชร์");
  $("lost-link").onclick = () => { $("recovery").hidden = !$("recovery").hidden; };
  $("cancel-event").onclick = () => { $("cancel-confirm").hidden = false; $("confirm-cancel").focus(); };
  $("dismiss-cancel").onclick = () => { $("cancel-confirm").hidden = true; };
  $("confirm-cancel").onclick = cancelRun;
  window.addEventListener("hashchange", () => { if (MODE !== "admin" && (MODE === "manage" || readSecret())) startManage(); });
}

// [Luna] Existing event poster: same studio renderer and controls; only an authorized admin can read/save a real run.
let adminEvent = null;
const adminBack = () => { location.href = demo ? "/events/poster-studio/admin/" : "/admin/event-manager/?id=" + encodeURIComponent(adminEvent.id); };
async function saveAdminPoster() {
  if (sending || !adminEvent) return;
  if (demo) { toast("ทดลองบันทึกแล้ว · ไม่เปลี่ยนโปสเตอร์บนเว็บจริง"); return; }
  if (!window.confirm("ใช้โปสเตอร์ 4:5 แบบนี้แทนรูปเดิมของนัดนี้ใช่ไหม?")) return;
  const button = $("save-design"); sending = true; button.disabled = true; showError("poster-error", "");
  try {
    const file = await studioPosterFile();
    const r = await fetch("/api/admin/event-manager/" + adminEvent.id + "/studio-poster", {
      method: "POST", credentials: "same-origin", cache: "no-store", referrerPolicy: "no-referrer",
      headers: { "Content-Type": file.type, "X-Event-Rev": adminEvent.updatedAt }, body: file
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.ok) {
      showError("poster-error", r.status === 409 ? "ข้อมูลนัดเปลี่ยนแล้ว กลับไปเปิดนัดล่าสุดก่อนบันทึก" : data.message || "บันทึกรูปไม่ได้ · ดาวน์โหลด PNG ได้ตามเดิม");
      return;
    }
    adminEvent = data.event; toast("ใช้โปสเตอร์ใหม่กับนัดแล้ว");
  } catch { showError("poster-error", "บันทึกรูปไม่ได้ ลองอีกครั้ง"); }
  finally { sending = false; button.disabled = false; }
}
async function startAdmin() {
  demo = location.origin !== PROD;
  navigate("loading");
  if (demo) {
    adminEvent = { id: 1, updatedAt: "demo", status: "draft", content: { title: "Morning Trail · ตัวอย่าง", organizer: "NORX", date: "2027-01-17", startTime: "06:30", distanceKm: 12, kind: "trail", place: "จุดนัดตัวอย่าง · เชียงราย" } };
    $("demo-banner").hidden = false; $("demo-banner").querySelector("span").textContent = "นัดจำลองที่บันทึกแล้ว · ไม่อ่านหรือเปลี่ยนข้อมูลจริง"; $("reset").onclick = () => location.reload();
  } else {
    const id = new URLSearchParams(location.search).get("id") || "";
    if (!/^\d{1,12}$/.test(id) || Number(id) < 1) return linkError("เปิด Poster Studio จากหน้ารายละเอียดนัดใน Admin");
    try {
      const r = await fetch("/api/admin/event-manager/" + id, { credentials: "same-origin", cache: "no-store", referrerPolicy: "no-referrer" });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.ok || !data.event) return linkError("เปิดข้อมูลไม่ได้ เข้าสู่ระบบ Admin แล้วเปิดนัดอีกครั้ง");
      adminEvent = data.event;
      if (adminEvent.content?.type === "race") return linkError("ใช้ Studio กับนัดวิ่งเท่านั้น ไม่แทนโปสเตอร์งานแข่งของผู้อื่น");
    } catch { return linkError("เปิดข้อมูลไม่ได้ เข้าสู่ระบบ Admin แล้วลองใหม่"); }
  }
  const c = adminEvent.content || {};
  facts = { title: c.title || "", organizer: c.organizer || "NORX", date: c.date || "", startTime: c.startTime || c.meetTime || "", distanceKm: c.distanceKm ?? "", kind: c.kind || "", place: c.place || c.area || "", area: c.area || "", sourceUrl: "" };
  $("admin-event-title").textContent = facts.title + " · " + dateText(facts.date);
  personal = true; await fontsReady; navigate("poster"); $("steps").hidden = true;
  $("poster-kind").textContent = "นัดที่บันทึกแล้ว";
  $("save-quick").textContent = "บันทึก / แชร์รูป"; $("save-poster").textContent = "บันทึก / แชร์รูป";
  $("continue-quick").textContent = "ใช้ 4:5 กับนัดนี้";
  $("continue-quick").onclick = saveAdminPoster; $("save-design").onclick = saveAdminPoster; $("back-manage").onclick = adminBack;
  if (c.submission?.cancelledAt) { $("continue-quick").hidden = true; $("save-design").hidden = true; }
}

async function main() {
  buildStudio(); wire();
  if (MODE === "admin") { fontsReady = loadStudioFonts().catch(() => {}); return startAdmin(); }
  const host = location.hostname, preview = location.origin !== PROD && !["localhost", "127.0.0.1"].includes(host);
  api = await realApi();
  let open = { open: true };
  if (MODE === "send") open = await api.open();
  // Preview sites never write: the same screens run against a local demo, with a banner that says so.
  if (preview && (MODE === "send" ? open.open === false : /^#k=demo-/.test(location.hash) || !readSecret())) {
    const d = await import("./run-demo.mjs"); api = d.demoApi(() => secret); demo = true;
    $("demo-banner").hidden = false; $("simulation").hidden = false; d.wireSimulation(async () => { const out = await api.call({ action: "view" }); if (out.error) return linkError(out.message); takeRun(out.run); navigate("manage"); });
    $("reset").onclick = () => { d.reset(); location.href = "/events/send/"; };
  } else if (MODE === "send" && open.turnstileSiteKey) { siteKey = open.turnstileSiteKey; loadBot(siteKey); }
  // The form shows at once; the poster fonts load meanwhile and are ready before the first poster is drawn.
  fontsReady = loadStudioFonts().catch(() => {});
  if (MODE === "manage") { await fontsReady; return startManage(); }
  navigate("form");
}
main();
