// [Claude] 2 Jan 2027. Routes tab (/admin/event-manager/routes/): what the owner sets for each route on the website's
// /routes/ pages, and per area the host clubs and eat/stay places (from the NORX place library).
import { $, api, notice, el, errText } from "./common.mjs";
const BASE = "/api/admin/event-manager/routes", AREA = "/api/admin/event-manager/route-areas";
const SITE = "https://norxcraftingmovement.com";
const msg = $("notice"), form = $("form"), editor = $("editor"), err = $("form-err");
const aform = $("area-form"), aeditor = $("area-editor"), aerr = $("area-err");
let S = null, editing = null, areaId = null, library = [], level = "";
const LEVEL_TEXT = { easy: "ทางเรียบ ไม่มีช่วงชันยาว วิ่งได้เกือบตลอด มือใหม่มาได้", mid: "มีทางชันยาว หรือหินกับรากไม้ อาจต้องเดินบางช่วง", hard: "ระยะไกล ขึ้นสะสมมาก ทางเทคนิค ควรมีประสบการณ์เทรลและพกน้ำเอง" };
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const shortDate = (d) => { const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(d || ""); return m ? +m[2] + " " + MONTHS[+m[1] - 1] : ""; };
const km = (a, b) => { if (!a || !b) return null; const R = 6371, t = Math.PI / 180, dl = (b[0] - a[0]) * t, dn = (b[1] - a[1]) * t;
  const h = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const pt = (s) => { const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(String(s || "")); return m ? [+m[1], +m[2]] : null; };

function render() {
  const box = $("list"); box.replaceChildren();
  for (const a of S.areas) {
    const g = el("section", "rt-group"), head = el("div", "rt-ghead");
    const h = el("h3", "", a.name), ab = el("button", "secondary", "คลับ host และกินพัก"); ab.type = "button";
    ab.setAttribute("aria-label", "แก้คลับ host และที่กินที่พักของพื้นที่ " + a.name); ab.onclick = () => openArea(a.id);
    head.append(h, ab);
    const sub = el("p", "muted small-note", (a.clubs.length ? "คลับ host " + a.clubs.length : "ยังไม่มีคลับ host") + " · " + (a.places.length ? "กินพัก " + a.places.length + " ที่" : "ยังไม่ได้เลือกที่กินที่พัก"));
    const ul = el("ul", "cl-items");
    for (const slug of a.routes) {
      const r = S.routes.find((x) => x.slug === slug), li = el("li"); if (editing === slug) li.setAttribute("aria-current", "true");
      const t = el("span"); t.append(el("strong", "", r.name));
      t.append(el("span", "muted", [r.km + " กม.", S.levels[r.data.level], r.data.guide ? "ต้องมีคนนำทาง" : "", r.visible ? "บนเว็บ" : "ซ่อนอยู่", r.data.checkedOn ? "เช็ก " + shortDate(r.data.checkedOn) : "ยังไม่ได้ใส่วันเช็ก"].filter(Boolean).join(" · ")));
      const b = el("button", "secondary", "แก้"); b.type = "button"; b.setAttribute("aria-label", "แก้ " + r.name); b.onclick = () => open(slug);
      li.append(t, b); ul.append(li);
    }
    g.append(head, sub, ul); box.append(g);
  }
}
// ---- one route ----
function levels() {
  const box = $("levels"); box.replaceChildren();
  for (const [k, v] of Object.entries(S.levels)) {
    const b = el("button", "secondary", v); b.type = "button"; b.setAttribute("aria-pressed", String(k === level));
    b.onclick = () => { level = k; levels(); }; box.append(b);
  }
  $("level-note").textContent = LEVEL_TEXT[level] || "";
}
function stopRow(s = { km: "", kind: "water", text: "" }, r) {
  const li = el("li"), row = el("div", "cl-sched-row rt-stop-row");
  const k = el("input"); k.type = "number"; k.min = "0"; k.max = String(r.km); k.step = "0.1"; k.inputMode = "decimal"; k.value = s.km === "" ? "" : String(s.km); k.setAttribute("aria-label", "กิโลเมตรที่"); k.placeholder = "กม.";
  const kind = el("select"); kind.setAttribute("aria-label", "ประเภทจุด");
  for (const [v, t] of Object.entries(S.stopKinds)) { const o = el("option", "", t); o.value = v; if (v === s.kind) o.selected = true; kind.append(o); }
  const text = el("input"); text.maxLength = 160; text.value = s.text || ""; text.placeholder = "เช่น ร้านค้าหมู่บ้าน เติมน้ำได้"; text.setAttribute("aria-label", "ข้อความของจุดนี้");
  const del = el("button", "secondary", "ลบจุดนี้"); del.type = "button"; del.onclick = () => { li.remove(); $("add-stop").focus(); };
  row.append(k, kind); li.append(row, text, del); return li;
}
function open(slug) {
  aeditor.hidden = true; areaId = null;
  const r = S.routes.find((x) => x.slug === slug); editing = slug; level = r.data.level;
  $("form-h").textContent = r.name;
  $("facts").textContent = r.km + " กม. · ขึ้นสะสม " + r.up + " ม. · " + (r.type === "road" ? "ถนน" : "เทรล") + " (จากไฟล์ GPX)";
  levels();
  $("guide").checked = r.data.guide; $("guideNote").value = r.data.guideNote; $("startNote").value = r.data.startNote; $("parking").value = r.data.parking;
  $("note").value = r.data.note; $("checkedOn").value = r.data.checkedOn; $("visible").checked = r.visible;
  $("stops").replaceChildren(...r.data.stops.map((s) => stopRow(s, r)));
  $("view").href = SITE + "/routes/" + slug + "/";
  err.hidden = true; editor.hidden = false; render(); $("form-h").focus?.(); editor.scrollIntoView({ block: "start" });
}
$("add-stop").onclick = () => { const r = S.routes.find((x) => x.slug === editing); const li = stopRow(undefined, r); $("stops").append(li); li.querySelector("input").focus(); };
$("cancel").onclick = () => { editor.hidden = true; editing = null; render(); };
form.onsubmit = async (e) => {
  e.preventDefault(); err.hidden = true;
  const stops = [...$("stops").children].map((li) => { const [k, kind] = li.querySelectorAll(".rt-stop-row > *"); const text = li.querySelector(":scope > input"); return { km: k.value === "" ? "" : Number(k.value), kind: kind.value, text: text.value }; });
  const b = { level, guide: $("guide").checked, guideNote: $("guideNote").value, startNote: $("startNote").value, parking: $("parking").value, note: $("note").value, checkedOn: $("checkedOn").value, visible: $("visible").checked, stops };
  $("save").disabled = true;
  try {
    const d = await api(BASE + "/" + editing, { method: "PUT", body: b });
    const r = S.routes.find((x) => x.slug === editing); r.data = { ...r.data, ...d.route.data }; r.visible = d.route.visible;
    notice(msg, "บันทึกแล้ว: " + r.name + (r.visible ? " แสดงบนเว็บ" : " ซ่อนจากเว็บ")); editor.hidden = true; editing = null; render();
  } catch (x) { err.textContent = x.userMessage || errText(x); err.hidden = false; }
  finally { $("save").disabled = false; }
};
// ---- one area ----
function tick(list, id, label, on, note) {
  const li = el("li"), lab = el("label", "em-check cl-check"), c = el("input"); c.type = "checkbox"; c.value = id; c.checked = on;
  const t = el("span"); t.append(el("strong", "", label)); if (note) t.append(el("span", "muted", note));
  lab.append(c, t); li.append(lab); list.append(li);
}
function openArea(id, extraOn = []) {
  editor.hidden = true; editing = null; areaId = id;
  const a = S.areas.find((x) => x.id === id);
  $("area-h").textContent = a.name;
  $("area-routes").textContent = "เส้นในพื้นที่นี้: " + a.routes.map((s) => S.routes.find((r) => r.slug === s).name).join(", ");
  const cl = $("area-clubs"); cl.replaceChildren();
  if (!S.clubs.length) cl.append(el("li", "muted", "ยังไม่มีคลับในแท็บคลับ"));
  for (const c of S.clubs) tick(cl, c.slug, c.name, a.clubs.includes(c.slug), c.visible ? "" : "คลับนี้ยังไม่แสดงบนเว็บ ชื่อจะยังไม่ขึ้น");
  const start = a.start, pl = $("area-places"); pl.replaceChildren();
  const rows = library.filter((p) => p.status !== "closed").map((p) => ({ p, d: km(start, pt(p.point)) })).sort((x, y) => (x.d ?? 1e9) - (y.d ?? 1e9));
  if (!rows.length) pl.append(el("li", "muted", "คลังยังว่าง หรือโหลดคลังไม่ได้"));
  for (const { p, d } of rows) tick(pl, p.id, p.name, a.places.includes(p.id) || extraOn.includes(p.id), [{ food: "ร้านอาหาร", cafe: "กาแฟ", stay: "ที่พัก" }[p.kind] || "", d !== null ? d.toFixed(1) + " กม. จากจุดสตาร์ท" : "", p.hidden ? "ซ่อนในคลังอยู่" : ""].filter(Boolean).join(" · "));
  aerr.hidden = true; $("new-warn").hidden = true; aeditor.hidden = false; aeditor.scrollIntoView({ block: "start" });
}
$("area-cancel").onclick = () => { aeditor.hidden = true; areaId = null; };
const ticked = (id) => [...$(id).querySelectorAll("input:checked")].map((c) => c.value);
aform.onsubmit = async (e) => {
  e.preventDefault(); aerr.hidden = true; $("area-save").disabled = true;
  try {
    const d = await api(AREA + "/" + areaId, { method: "PUT", body: { clubs: ticked("area-clubs"), places: ticked("area-places") } });
    const a = S.areas.find((x) => x.id === areaId); a.clubs = d.area.clubs; a.places = d.area.places;
    notice(msg, "บันทึกแล้ว: " + a.name); aeditor.hidden = true; areaId = null; render();
  } catch (x) { aerr.textContent = x.userMessage || errText(x); aerr.hidden = false; }
  finally { $("area-save").disabled = false; }
};
// "เพิ่มที่ใหม่": read the link first, warn about a place already in the library (same name or closer than 100 m), then add.
let checkedLink = "";
$("new-add").onclick = async () => {
  const link = $("new-link").value.trim(), warn = $("new-warn"); aerr.hidden = true;
  if (!link) { aerr.textContent = "วางลิงก์ Google Maps ของร้านก่อน"; aerr.hidden = false; return; }
  $("new-add").disabled = true;
  try {
    if (checkedLink !== link) {
      const rd = await api("/api/admin/places/read", { method: "POST", body: { link } });
      const name = $("new-name").value.trim() || rd.name || "", p = pt(rd.point);
      const dup = library.find((x) => (name && x.name.trim() === name) || (p && pt(x.point) && km(p, pt(x.point)) < 0.1));
      checkedLink = link;
      if (dup) { warn.textContent = "ในคลังมี \"" + dup.name + "\" อยู่แล้ว ชื่อเดียวกันหรืออยู่ห่างไม่ถึง 100 ม. ถ้าเป็นคนละที่ กดปุ่มอีกครั้งเพื่อเพิ่ม"; warn.hidden = false; return; }
    }
    const d = await api("/api/admin/places/add", { method: "POST", body: { link, kind: $("new-kind").value, name: $("new-name").value.trim() } });
    library.push({ ...d.place, status: "open" }); checkedLink = ""; $("new-link").value = ""; $("new-name").value = ""; warn.hidden = true;
    const keep = ticked("area-places"); openArea(areaId, [...keep, d.place.id]);
    notice(msg, "เพิ่ม " + d.place.name + " เข้าคลังแล้ว และติ๊กให้พื้นที่นี้ กดบันทึกเพื่อเก็บ");
  } catch (x) { aerr.textContent = x.userMessage || errText(x); aerr.hidden = false; }
  finally { $("new-add").disabled = false; }
};
async function loadLibrary() {
  const [pub, added, hidden] = await Promise.all([
    fetch("/api/events/places", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { places: [] })).catch(() => ({ places: [] })),
    api("/api/admin/places/added").catch(() => ({ places: [] })), api("/api/admin/places/hidden").catch(() => ({ hidden: [] }))]);
  const hid = new Set((hidden.hidden || []).map((h) => h.id)), seen = new Set();
  library = [...(pub.places || []), ...(added.places || [])].filter((p) => p && p.id && !seen.has(p.id) && seen.add(p.id)).map((p) => ({ ...p, hidden: hid.has(p.id) }));
}
(async () => {
  try {
    [S] = await Promise.all([api(BASE), loadLibrary()]);
    $("not-ready").hidden = S.ready; render();
  } catch (e) { $("list").replaceChildren(); notice(msg, e.userMessage || errText(e), true); }
})();
