// [Claude] 30 Dec 2026. Clubs page (/admin/event-manager/clubs/), approved by แมน ("ผ่าน", 30 Dec 16:24).
// The owner types each club; /events/clubs/ shows the ones ticked "แสดงคลับนี้บนเว็บ".
import { $, api, notice, el, errText } from "./common.mjs";
const BASE = "/api/admin/event-manager/clubs";
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const shortDate = (d) => { const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(d || ""); return m ? +m[2] + " " + MONTHS[+m[1] - 1] : ""; };
const msg = $("notice"), form = $("form"), editor = $("editor"), err = $("form-err");
let clubs = [], editing = null, logoFile = null, removeLogo = false;

function render() {
  const list = $("list"); list.replaceChildren();
  $("count").textContent = clubs.length ? clubs.length + " คลับ" : "ยังไม่มีคลับ กด \"เพิ่มคลับ\" เพื่อเริ่ม";
  for (const c of clubs) {
    const li = el("li"); if (editing === c.slug) li.setAttribute("aria-current", "true");
    const t = el("span"); t.append(el("strong", "", c.name));
    const state = [c.district, c.visible ? "บนเว็บ" : "ยังไม่แสดง", c.schedule?.length ? (c.checkedOn ? "เช็ก " + shortDate(c.checkedOn) : "") : "ยังไม่ได้เช็กวันวิ่ง"].filter(Boolean).join(" · ");
    t.append(el("span", "muted", state));
    const b = el("button", "secondary", "แก้"); b.type = "button"; b.setAttribute("aria-label", "แก้ " + c.name); b.onclick = () => open(c);
    li.append(t, b); list.append(li);
  }
}
// [Claude] 2 Jan 2027 (แมน: some clubs run every day): a row ticks one or more days that share a time and meet point,
// and the meet point can carry its pin (numbers or a pasted Google Maps link, turned into numbers by the server).
const DAY_SHORT = [["mon", "จ"], ["tue", "อ"], ["wed", "พ"], ["thu", "พฤ"], ["fri", "ศ"], ["sat", "ส"], ["sun", "อา"]];
const DAY_FULL = { mon: "จันทร์", tue: "อังคาร", wed: "พุธ", thu: "พฤหัสฯ", fri: "ศุกร์", sat: "เสาร์", sun: "อาทิตย์" };
const POINT = /^-?\d{1,2}(?:\.\d+)?\s*,\s*-?\d{1,3}(?:\.\d+)?$/;
const mapHref = (p) => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(p.replace(/\s+/g, ""));
function dayRow(d = { days: [], time: "", place: "", point: "" }) {
  const on = Array.isArray(d.days) ? d.days : d.day ? [d.day] : [];
  const li = el("li"), row = el("div", "cl-sched-row"), grid = el("div", "cl-days");
  grid.setAttribute("role", "group"); grid.setAttribute("aria-label", "วันวิ่งของแถวนี้");
  const all = el("button", "secondary cl-all", "ทุกวัน"); all.type = "button";
  const time = el("input"); time.type = "time"; time.value = d.time || ""; time.setAttribute("aria-label", "เวลา");
  const del = el("button", "secondary", "ลบแถวนี้"); del.type = "button";
  const picked = () => [...grid.children].filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.dataset.day);
  const sync = () => {
    const p = picked(); all.setAttribute("aria-pressed", String(p.length === 7));
    // Codex audit #20: the button takes this row out of the form (after บันทึก), not "today's" run.
    del.setAttribute("aria-label", "ลบแถววันวิ่ง" + (p.length ? " " + p.map((x) => DAY_FULL[x]).join(" ") : "") + " ออกจากตาราง มีผลเมื่อกดบันทึก");
  };
  for (const [v, t] of DAY_SHORT) {
    const b = el("button", "secondary", t); b.type = "button"; b.dataset.day = v; b.setAttribute("aria-label", "วัน" + DAY_FULL[v]);
    b.setAttribute("aria-pressed", String(on.includes(v)));
    b.onclick = () => { b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true")); sync(); };
    grid.append(b);
  }
  all.onclick = () => { const to = all.getAttribute("aria-pressed") !== "true"; for (const b of grid.children) b.setAttribute("aria-pressed", String(to)); sync(); };
  const place = el("input"); place.maxLength = 120; place.value = d.place || ""; place.placeholder = "จุดเจอ"; place.setAttribute("aria-label", "จุดเจอ"); place.className = "cl-place";
  const point = el("input"); point.maxLength = 500; point.value = d.point || ""; point.placeholder = "พิกัด หรือวางลิงก์ Google Maps (ถ้ามี)";
  point.setAttribute("aria-label", "พิกัดจุดเจอ หรือลิงก์ Google Maps"); point.className = "cl-point"; point.inputMode = "url";
  const view = el("a", "cl-map", "ดูจุดนี้ใน Google Maps"); view.target = "_blank"; view.rel = "noopener noreferrer";
  const showView = () => { const v = point.value.trim(); view.hidden = !POINT.test(v); if (!view.hidden) view.href = mapHref(v); };
  point.addEventListener("input", showView); showView();
  del.onclick = () => { li.remove(); $("add-day").focus(); };
  row.append(all, time); li.append(row, grid, place, point, view, del); sync(); return li;
}
function showLogo(c) {
  const img = $("logo-img"), none = $("logo-none");
  if (logoFile) { img.src = URL.createObjectURL(logoFile); img.hidden = false; none.hidden = true; }
  else if (c?.hasLogo && !removeLogo) { img.src = BASE + "/" + c.slug + "/logo?v=" + Date.now(); img.hidden = false; none.hidden = true; }
  else { img.hidden = true; img.removeAttribute("src"); none.hidden = false; none.textContent = ($("name").value.trim()[0] || "?").toUpperCase(); }
  $("logo-remove").hidden = !(c?.hasLogo && !removeLogo) && !logoFile;
}
function open(c) {
  editing = c ? c.slug : null; logoFile = null; removeLogo = false; err.hidden = true; form.reset();
  $("form-h").textContent = c ? "แก้ข้อมูลคลับ" : "เพิ่มคลับ";
  $("name").value = c?.name || ""; $("slug").value = c?.slug || ""; $("slug").readOnly = !!c;
  $("slug-note").textContent = c ? "ชื่อในลิงก์เปลี่ยนไม่ได้" : "ตั้งครั้งเดียว เปลี่ยนภายหลังไม่ได้";
  $("district").value = c?.district || "";
  for (const b of document.querySelectorAll("[data-kind]")) b.setAttribute("aria-pressed", String(!!c?.kinds?.includes(b.dataset.kind)));
  $("beginners").checked = !!c?.beginners; $("logoOk").checked = !!c?.logoOk; $("visible").checked = c ? !!c.visible : true;
  $("facebook").value = c?.facebook || ""; $("instagram").value = c?.instagram || ""; $("checkedOn").value = c?.checkedOn || "";
  $("sched").replaceChildren(...(c?.schedule || []).map(dayRow));
  showLogo(c); editor.hidden = false; render();
  editor.scrollIntoView({ block: "start" }); $("name").focus({ preventScroll: true });
}
function read() {
  return {
    slug: $("slug").value.trim().toLowerCase(), name: $("name").value.trim(), district: $("district").value,
    kinds: [...document.querySelectorAll("[data-kind][aria-pressed=true]")].map((b) => b.dataset.kind),
    beginners: $("beginners").checked, logoOk: $("logoOk").checked, visible: $("visible").checked,
    schedule: [...$("sched").children].map((li) => ({ days: [...li.querySelectorAll(".cl-days [aria-pressed=true]")].map((b) => b.dataset.day),
      time: li.querySelector("input[type=time]").value, place: li.querySelector(".cl-place").value.trim(), point: li.querySelector(".cl-point").value.trim() })),
    facebook: $("facebook").value.trim(), instagram: $("instagram").value.trim(), checkedOn: $("checkedOn").value,
  };
}
const fail = (text, focus) => { err.hidden = false; err.textContent = text; focus?.focus(); };
form.onsubmit = async (e) => {
  e.preventDefault(); err.hidden = true;
  const b = read();
  if (!b.name) return fail("ใส่ชื่อคลับก่อน", $("name"));
  if (!/^[a-z0-9][a-z0-9-]{1,59}$/.test(b.slug)) return fail("ชื่อในลิงก์ใช้ a-z 0-9 และ - เช่น good2runn", $("slug"));
  const noDay = [...$("sched").children].find((li) => !li.querySelector(".cl-days [aria-pressed=true]"));
  if (noDay) return fail("เลือกวันวิ่งอย่างน้อย 1 วันในทุกแถว", noDay.querySelector(".cl-days button"));
  if (logoFile && !b.logoOk) return fail("ติ๊กว่าคลับอนุญาตให้ใช้โลโก้แล้วก่อน จึงบันทึกโลโก้ได้", $("logoOk"));
  const btns = form.querySelectorAll("button"); for (const x of btns) x.disabled = true;
  try {
    let r = editing ? await api(BASE + "/" + editing, { method: "PUT", body: b }) : await api(BASE, { method: "POST", body: b });
    let c = r.club;
    // Codex audit #04: the club is saved from here on. Keep it in the list and edit it from now, so a failed logo upload
    // followed by another บันทึก updates this club instead of trying to add it a second time.
    const keep = (x) => { clubs = clubs.filter((y) => y.slug !== x.slug).concat(x).sort((p, q) => p.name.localeCompare(q.name, "th")); };
    keep(c); editing = c.slug; $("slug").readOnly = true; $("form-h").textContent = "แก้ข้อมูลคลับ"; $("slug-note").textContent = "ชื่อในลิงก์เปลี่ยนไม่ได้";
    try {
      if (logoFile) {
        const up = await fetch(BASE + "/" + c.slug + "/logo", { method: "POST", headers: { "Content-Type": logoFile.type }, body: logoFile, credentials: "same-origin" });
        const d = await up.json().catch(() => null);
        if (!up.ok || !d?.ok) { const x = new Error(d?.error || "HTTP_" + up.status); x.code = d?.error; x.userMessage = d?.message; throw x; }
        c = d.club; logoFile = null; $("logo-file").value = "";
      } else if (removeLogo) { c = (await api(BASE + "/" + c.slug + "/logo", { method: "DELETE" })).club; removeLogo = false; }
    } catch (x) {
      render(); showLogo(c);
      return fail("บันทึกข้อมูลคลับแล้ว แต่ยังเปลี่ยนโลโก้ไม่ได้ (" + (x.userMessage || errText(x)) + ") กดบันทึกอีกครั้งเพื่อลองเฉพาะโลโก้", $("save"));
    }
    keep(c);
    notice(msg, "บันทึกแล้ว: " + c.name + (c.visible ? " แสดงบนเว็บ" : " ยังไม่แสดงบนเว็บ"));
    editing = null; editor.hidden = true; render(); msg.scrollIntoView({ block: "nearest" });
  } catch (x) { fail(x.userMessage || errText(x)); }
  finally { for (const y of btns) y.disabled = false; }
};
$("cancel").onclick = () => { editing = null; editor.hidden = true; err.hidden = true; render(); $("add").focus(); };
$("add").onclick = () => open(null);
$("add-day").onclick = () => { const li = dayRow(); $("sched").append(li); li.querySelector(".cl-all").focus(); };
for (const b of document.querySelectorAll("[data-kind]")) b.onclick = () => b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
$("logo-file").onchange = () => { const f = $("logo-file").files[0]; if (!f) return; if (f.size > 2 * 1024 * 1024) { fail("โลโก้ใหญ่เกิน 2 MB"); $("logo-file").value = ""; return; } logoFile = f; removeLogo = false; err.hidden = true; showLogo(clubs.find((c) => c.slug === editing)); };
$("logo-remove").onclick = () => { if (logoFile) { logoFile = null; $("logo-file").value = ""; } else removeLogo = true; showLogo(clubs.find((c) => c.slug === editing)); };
$("name").oninput = () => { if ($("logo-img").hidden) $("logo-none").textContent = ($("name").value.trim()[0] || "?").toUpperCase(); };

(async () => {
  try {
    const d = await api(BASE);
    for (const n of d.districts) { const o = el("option", "", n); o.value = n; $("district").append(o); }
    clubs = d.clubs; render();
    if (!d.logoReady) notice(msg, "ยังไม่ได้เชื่อมพื้นที่เก็บรูป บันทึกข้อมูลคลับได้ แต่ยังใส่โลโก้ไม่ได้");
  } catch (e) { $("count").textContent = ""; notice(msg, e.userMessage || errText(e), true); }
})();
