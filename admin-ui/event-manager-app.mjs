import { $, api, notice, el, errText } from "./common.mjs";
const BASE = "/api/admin/event-manager";
const SITE = document.body.dataset.site || "https://norxcraftingmovement.com";
// Things to bring (แมน, 18 Dec 2026). Same keys and labels as BRING_ITEMS in src/event-catalog.mjs; a test checks they match.
export const BRING = [["water", "เป้น้ำหรือขวดน้ำ"], ["electrolyte", "เกลือแร่"], ["food", "อาหารหรือเจล"], ["medicine", "ยาประจำตัว"],
  ["firstaid", "ชุดปฐมพยาบาล"], ["headlamp", "ไฟฉายคาดหัว"], ["jacket", "เสื้อกันลมหรือกันฝน"], ["powerbank", "โทรศัพท์และแบตสำรอง"]];
const TEXT = ["title", "subtitle", "date", "meetTime", "startTime", "route", "place", "area", "mapUrl", "chatUrl", "feeNote", "cutoff", "fit", "description", "bring", "partner", "hashtag"];
const NUM = ["distanceKm", "elevationM", "fee"];
const REG_COLS = ["เลขสมัคร", "ชื่อ", "ชื่อเล่น", "อายุ", "ประสบการณ์", "ใช้รูปได้"];
const EXP = { regular: "วิ่งประจำ", some: "เคยวิ่งบ้าง", new: "มือใหม่" };
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const shortDate = (d) => { const [y, m, day] = d.split("-").map(Number); return day + " " + MONTHS[m - 1] + " " + y; };
let events = [], current = null, slugTouched = false, posterReady = true, dirty = false;
// Unsaved edits: ask before leaving the form, so a tap on the list or the back button doesn't lose them.
const LEAVE = "มีที่แก้ไขยังไม่ได้บันทึก ออกโดยไม่บันทึกไหม";
const mayLeave = () => !dirty || confirm(LEAVE);
window.addEventListener("beforeunload", (e) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });
const msg = (t, err) => notice($("notice"), t, err);
const fail = (e) => msg(e.userMessage || errText(e), true);

async function load(selectId) {
  try {
    const d = await api(BASE); events = d.events; posterReady = d.posterReady !== false;
    renderList();
    if (selectId) open(events.find((e) => e.id === selectId));
  } catch (e) { $("count").textContent = ""; fail(e); }
}
function renderList() {
  $("count").textContent = events.length ? "มี " + events.length + " กิจกรรม" : "ยังไม่มีกิจกรรม กด \"สร้างกิจกรรมใหม่\" เพื่อเริ่ม";
  $("list").replaceChildren(...events.map((ev) => {
    const b = el("button"); b.type = "button"; if (current?.id === ev.id) b.setAttribute("aria-current", "true");
    const tags = el("span");
    tags.append(el("span", "em-tag " + ev.status, ev.status === "published" ? "บนเว็บ" : ev.status === "archived" ? "เก็บแล้ว" : "ร่าง"));
    if (ev.registrationOpen) tags.append(el("span", "em-tag open", "รับสมัคร"));
    b.append(tags, el("strong", "", ev.content.title), el("span", "em-meta", shortDate(ev.content.date) + " · สมัคร " + ev.registrations + (ev.capacity ? "/" + ev.capacity : "") + " คน"));
    b.onclick = () => { if (mayLeave()) open(ev); };
    const li = el("li"); li.append(b); return li;
  }));
}
function row(s = { time: "", text: "" }) {
  const li = el("li"), t = el("input"), x = el("input"), rm = el("button", "secondary small", "ลบ");
  x.type = "text"; t.type = "time"; t.value = s.time; t.setAttribute("aria-label", "เวลา");
  x.maxLength = 160; x.value = s.text; x.placeholder = "เช่น รวมตัว เช็กชื่อ"; x.setAttribute("aria-label", "รายการ");
  rm.type = "button"; rm.setAttribute("aria-label", "ลบแถวนี้"); rm.onclick = () => { li.remove(); dirty = true; };
  li.append(t, x, rm); return li;
}
function fill(ev) {
  const c = ev?.content || { kind: "trail", schedule: [] };
  for (const k of TEXT) $(k).value = c[k] ?? "";
  for (const k of NUM) $(k).value = c[k] ?? "";
  document.querySelector(`input[name=kind][value=${c.kind || "trail"}]`).checked = true;
  $("capacity").value = ev?.capacity ?? "";
  $("slug").value = ev?.slug ?? "";
  $("schedule").replaceChildren(...(c.schedule?.length ? c.schedule : [{ time: "", text: "" }]).map(row));
  for (const box of $("bring-items").querySelectorAll("input")) box.checked = (c.bringItems || []).includes(box.value);
  slugTouched = !!ev;
  dirty = false;
}
function open(ev) {
  current = ev || null;
  $("editor").hidden = false; $("main").classList.add("editing"); msg("");
  fill(ev);
  $("h-edit").textContent = ev ? ev.content.title : "กิจกรรมใหม่";
  $("state").textContent = ev ? "แก้ไขล่าสุด " + new Date(ev.updatedAt).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" }) : "กรอกแล้วกดบันทึก กิจกรรมจะยังไม่ขึ้นเว็บ";
  const locked = ev && (ev.status !== "draft" || ev.registrations > 0);
  $("slug").disabled = !!locked;
  $("slug-note").textContent = locked ? "ลิงก์นี้ใช้แล้ว เปลี่ยนไม่ได้" : "ตั้งให้อัตโนมัติจากวันที่ แก้ได้จนกว่าจะแสดงบนเว็บ";
  $("live").hidden = !ev;
  $("view").hidden = !ev || ev.status !== "published";
  if (ev) {
    $("view").href = SITE + "/events/" + ev.slug + "/";
    $("live-status").textContent = ev.status === "published" ? "แสดงอยู่" : ev.status === "archived" ? "เก็บเข้าคลังแล้ว" : "ยังไม่แสดง (ร่าง)";
    $("reg-status").textContent = ev.registrationOpen ? "เปิดอยู่" : "ปิดอยู่";
    $("publish").hidden = ev.status === "published"; $("unpublish").hidden = ev.status !== "published"; $("archive").hidden = ev.status === "archived";
    $("open").hidden = ev.registrationOpen || ev.status !== "published"; $("close").hidden = !ev.registrationOpen;
  }
  posterUi(ev);
  regs(ev);
  renderList();
  $("editor").scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
// Pictures: the poster (event page, shown whole) and the homepage picture (optional; empty = the homepage uses the poster).
const IMAGES = {
  poster: { has: "hasPoster", name: "โปสเตอร์", hint: "JPG PNG หรือ WebP ระบบย่อรูปให้เอง โปสเตอร์ขึ้นหน้าสมัครทั้งใบ" },
  cover: { has: "hasCover", name: "รูปหน้าแรก", hint: "ใช้บนการ์ดหน้าแรกแทนโปสเตอร์ ครอปเป็นแนวตั้งแบบการ์ด MOVE KIDS ไม่ใส่ก็ได้ หน้าแรกจะใช้โปสเตอร์" },
};
function imageUi(kind, ev) {
  const k = IMAGES[kind], img = $(kind), file = $(kind + "-file");
  file.disabled = !ev || !posterReady;
  $(kind + "-note").textContent = !ev ? "บันทึกกิจกรรมก่อน แล้วค่อยใส่" + k.name : !posterReady ? "ยังไม่ได้เชื่อมพื้นที่เก็บรูป ใส่" + k.name + "ได้หลังติดตั้ง" : k.hint;
  img.hidden = !ev?.[k.has];
  if (ev?.[k.has]) img.src = BASE + "/" + ev.id + "/" + kind + "?v=" + encodeURIComponent(ev.updatedAt);
}
function posterUi(ev) { imageUi("poster", ev); imageUi("cover", ev); }
async function regs(ev) {
  $("regs-box").hidden = !ev;
  if (!ev) return;
  $("regs-count").textContent = "กำลังโหลด…"; $("regs").replaceChildren();
  try {
    const { registrations } = await api(BASE + "/" + ev.id + "/registrations");
    $("regs-count").textContent = registrations.length ? registrations.length + " คน" : "ยังไม่มีคนสมัคร";
    $("regs").replaceChildren(...registrations.map((r) => { const tr = el("tr"); [r.reference, r.fullName, r.nickname || "–", r.age, EXP[r.experience] || r.experience, r.mediaConsent ? "ได้" : "ไม่ได้"].forEach((v, i) => { const td = el("td", "", String(v)); td.dataset.label = REG_COLS[i]; tr.append(td); }); return tr; }));
  } catch (e) { $("regs-count").textContent = e.userMessage || errText(e); }
}
function read() {
  const content = { kind: document.querySelector("input[name=kind]:checked").value, schedule: [] };
  for (const k of TEXT) content[k] = $(k).value;
  for (const k of NUM) content[k] = $(k).value.trim() === "" ? null : $(k).value.trim();
  if (content.fee === null) content.fee = 0;
  content.bringItems = [...$("bring-items").querySelectorAll("input:checked")].map((b) => b.value);
  content.schedule = [...$("schedule").children].map((li) => { const [t, x] = li.querySelectorAll("input"); return { time: t.value, text: x.value }; }).filter((s) => s.time || s.text.trim());
  return { slug: $("slug").value.trim(), content, capacity: $("capacity").value.trim() || null };
}
$("date").addEventListener("change", () => { if (!slugTouched && $("date").value) $("slug").value = (document.querySelector("input[name=kind]:checked").value) + "-" + $("date").value; });
$("slug").addEventListener("input", () => { slugTouched = true; });
$("bring-items").replaceChildren(...BRING.map(([k, t]) => { const l = el("label", "em-check"), b = el("input"); b.type = "checkbox"; b.name = "bringItems"; b.value = k; l.append(b, el("span", "", t)); return l; }));
$("add-row").onclick = () => { if ($("schedule").children.length < 20) { $("schedule").append(row()); dirty = true; } };
$("form").addEventListener("input", () => { dirty = true; });
$("form").addEventListener("change", () => { dirty = true; });
$("new").onclick = () => { if (mayLeave()) open(null); };
// Phones show the list or the editor, not both; this returns to the list.
$("back").onclick = () => { if (!mayLeave()) return; dirty = false; current = null; $("editor").hidden = true; $("main").classList.remove("editing"); renderList(); window.scrollTo(0, 0); };
$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const b = $("save"); $("save-status").classList.remove("err");
  for (const [id, label] of [["title", "ชื่อกิจกรรม"], ["date", "วันที่"]]) if (!$(id).value.trim()) { saveError("กรุณากรอก " + label); return; }
  b.disabled = true; $("save-status").textContent = "กำลังบันทึก…";
  try {
    const body = read();
    const d = current ? await api(BASE + "/" + current.id, { method: "PUT", body }) : await api(BASE, { method: "POST", body });
    $("save-status").textContent = "";
    const done = current ? "บันทึกแล้ว" : "สร้างกิจกรรมแล้ว (ยังไม่ขึ้นเว็บ)";
    msg(done);
    await load(d.event.id);
    $("save-status").textContent = done; // next to the button, where a phone user is looking
  } catch (err) { saveError(err.userMessage || errText(err)); }
  finally { b.disabled = false; }
});
// Show a save problem next to the button and move to the field it is about.
const FIELD_WORDS = [["ปิดรับสมัคร", "cutoff"], ["ชื่อลิงก์", "slug"], ["เวลาในกำหนดการ", "schedule"], ["รายการในกำหนดการ", "schedule"], ["เวลาออกวิ่ง", "startTime"], ["เวลานัด", "meetTime"],
  ["ลิงก์แผนที่", "mapUrl"], ["ลิงก์ห้องพูดคุย", "chatUrl"], ["สิ่งที่ต้องเตรียม", "bring"], ["คำโปรย", "subtitle"], ["ผู้ร่วมจัด", "partner"], ["จำนวนรับ", "capacity"], ["รับกี่คน", "capacity"]];
function saveError(text) {
  $("save-status").textContent = text; $("save-status").classList.add("err"); msg(text, true);
  let id = FIELD_WORDS.find(([w]) => text.includes(w))?.[1];
  if (!id) for (const l of document.querySelectorAll("#form label.f[for]")) { const name = l.firstChild.textContent.trim(); if (name && text.includes(name)) { id = l.getAttribute("for"); break; } }
  const f = id === "schedule" ? $("schedule").querySelector("input") : id && $(id);
  if (f && !f.disabled) f.focus();
}
async function setStatus(body, done) {
  if (!current) return;
  if (dirty) { msg("บันทึกที่แก้ไขก่อน แล้วค่อยเปลี่ยนสถานะ", true); $("save").focus(); return; }
  try { const d = await api(BASE + "/" + current.id + "/status", { method: "POST", body }); msg(done); await load(d.event.id); }
  catch (e) { fail(e); }
}
$("publish").onclick = () => setStatus({ status: "published" }, "แสดงบนเว็บแล้ว (ยังไม่เปิดรับสมัคร)");
$("unpublish").onclick = () => setStatus({ status: "draft" }, "ซ่อนจากเว็บแล้ว และปิดรับสมัครแล้ว");
$("archive").onclick = () => { if (confirm("เก็บกิจกรรมนี้เข้าคลัง? หน้าเว็บของกิจกรรมจะหายไป")) setStatus({ status: "archived" }, "เก็บเข้าคลังแล้ว"); };
$("open").onclick = () => setStatus({ registrationOpen: true }, "เปิดรับสมัครแล้ว");
$("close").onclick = () => setStatus({ registrationOpen: false }, "ปิดรับสมัครแล้ว");

// Poster: shrink on the device first (phones take 5–12 MB photos), then upload as one JPEG.
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    if (scale === 1 && file.size <= 1.5 * 1024 * 1024 && file.type !== "image/png") return file;
    const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.85));
  } finally { URL.revokeObjectURL(url); }
}
for (const kind of Object.keys(IMAGES)) $(kind + "-file").addEventListener("change", async (e) => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f || !current) return;
  $(kind + "-status").textContent = "กำลังอัปโหลด…";
  try {
    const blob = await shrink(f);
    const r = await fetch(BASE + "/" + current.id + "/" + kind, { method: "POST", headers: { "Content-Type": blob.type }, body: blob, credentials: "same-origin" });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d?.ok) { const err = new Error(d?.error || "HTTP_" + r.status); err.code = d?.error; err.userMessage = d?.message; throw err; }
    $(kind + "-status").textContent = "ใส่" + IMAGES[kind].name + "แล้ว";
    await load(current.id);
  } catch (err) { $(kind + "-status").textContent = err.userMessage || "อัปโหลดไม่สำเร็จ ลองเลือกรูปใหม่"; }
});
load();
