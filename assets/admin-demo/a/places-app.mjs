// /admin/places/: the NORX place library (18 Dec 2026). List from the site's public /api/events/places,
// hide switch through /api/admin/places/*. No arrow icons anywhere (แมน).
import { $, api, notice, el, errText } from "./common.mjs";
const KIND = { stay: "ที่พัก", food: "ร้านอาหาร", cafe: "กาแฟ" };
const STATUS = { open: "เปิดอยู่", unsure: "ไม่แน่ใจ", closed: "ปิดแล้ว", hidden: "ซ่อน" };
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const shortDate = (d) => { const [y, m, day] = String(d || "").split("-").map(Number); return y ? day + " " + MONTHS[m - 1] + " " + y : ""; };
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
let places = [], hiddenIds = new Set(), ready = true, filter = "", district = "";
const KIND_ORDER = { stay: 0, food: 1, cafe: 2 };
const NO_DISTRICT = "ยังไม่ระบุอำเภอ";
const ADDED = "เพิ่มเองจากหลังบ้าน";
const districtOf = (p) => (p.district ? "อ." + p.district : p.added ? ADDED : NO_DISTRICT);
// What the meetup page sees: hidden here wins over the status in the library.
const shownStatus = (p) => (hiddenIds.has(p.id) || p.status === "hidden" ? "hidden" : p.status);

async function load() {
  try {
    const r = await fetch("/api/events/places", { cache: "no-store" });
    places = r.ok ? (await r.json()).places || [] : [];
    if (!r.ok) notice($("notice"), "ยังอ่านคลังจากหน้าเว็บไม่ได้ (คลังขึ้นเว็บพร้อม PR #76)", true);
  } catch { places = []; notice($("notice"), "ยังอ่านคลังจากหน้าเว็บไม่ได้", true); }
  try { const d = await api("/api/admin/places/hidden"); ready = d.ready; hiddenIds = new Set(d.hidden.map((h) => h.id)); }
  catch (e) { notice($("notice"), errText(e), true); }
  // Places he added (table 0011): shown here even before the site's list carries them.
  try { const d = await api("/api/admin/places/added"); const have = new Set(places.map((p) => p.id)); places.push(...d.places.filter((p) => !have.has(p.id))); }
  catch { /* the site's list may still carry them */ }
  if (!ready) notice($("notice"), "ปุ่มซ่อนยังใช้ไม่ได้ รอตั้งตารางซ่อนร้าน (0010) ใน Cloudflare", false);
  render();
}

// Grouped by อำเภอ (แมน: "เพิ่มกลุ่มตามอำเภอ", 18 Dec 2026): status chips and อำเภอ chips, then one block
// per อำเภอ with its count; inside, places to stay first, then food, then coffee, each by name.
function chips(box, keys, current, label, count, pick) {
  box.replaceChildren();
  for (const k of keys) {
    const b = el("button", "pl-filter", label(k) + " " + count(k));
    b.type = "button"; b.setAttribute("aria-pressed", String(current === k));
    b.onclick = () => pick(k);
    box.append(b);
  }
}
function render() {
  const counts = { "": places.length };
  for (const p of places) counts[shownStatus(p)] = (counts[shownStatus(p)] || 0) + 1;
  $("count").textContent = places.length ? "ทั้งหมด " + places.length + " ที่ · ขึ้นหน้านัด " + (counts.open || 0) + " ที่" : "";
  chips($("filters"), ["", "open", "unsure", "closed", "hidden"].filter((k) => !k || counts[k]), filter,
    (k) => (k ? STATUS[k] : "ทุกสถานะ"), (k) => counts[k] || 0, (k) => { filter = k; render(); });
  $("filters").hidden = !places.length;
  const byStatus = places.filter((p) => !filter || shownStatus(p) === filter);
  const names = [...new Set(places.map(districtOf))].sort((a, b) => (b === ADDED) - (a === ADDED) || (a === NO_DISTRICT) - (b === NO_DISTRICT) || a.localeCompare(b, "th"));
  if (district && !names.includes(district)) district = "";
  chips($("districts"), ["", ...names], district, (k) => k || "ทุกอำเภอ",
    (k) => byStatus.filter((p) => !k || districtOf(p) === k).length, (k) => { district = k; render(); });
  $("districts").hidden = names.length < 2;
  const list = $("list"); list.replaceChildren();
  $("empty").hidden = !!places.length;
  for (const d of names.filter((d) => !district || d === district)) {
    const rows = byStatus.filter((p) => districtOf(p) === d)
      .sort((a, b) => (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9) || a.name.localeCompare(b.name, "th"));
    if (!rows.length) continue;
    const group = el("section", "pl-group");
    const h = el("h3", "pl-group-head", d); h.append(el("span", "muted", " " + rows.length + " ที่"));
    const ul = el("ul", "pl-list"); for (const p of rows) ul.append(card(p));
    group.append(h, ul); list.append(group);
  }
  if (places.length && !list.children.length) list.append(el("p", "muted", "ไม่มีร้านตามที่เลือก"));
}

function card(p) {
  const st = shownStatus(p), li = el("li", "pl-card");
  const top = el("div", "pl-card-top");
  top.append(el("span", "pl-badge " + st, STATUS[st] || st), el("span", "pl-kind", KIND[p.kind] || p.kind));
  if (p.norx) top.append(el("span", "pl-badge pick", "NORX แนะนำ"));
  li.append(top, el("h4", "", p.name));
  const meta = [p.area, p.checked && (p.added ? "เพิ่มเมื่อ " : "ตรวจ ") + shortDate(p.checked)].filter(Boolean).join(" · ");
  if (meta) li.append(el("p", "muted", meta));
  if (p.why) li.append(el("p", "", p.why));
  if (p.norx && p.norxNote) li.append(el("p", "", "NORX: " + p.norxNote));
  if (!p.norx && p.note) li.append(el("p", "", p.note));
  const src = el("p", "pl-src");
  (p.sources || []).forEach((u, i) => { if (i) src.append(" · "); const a = el("a", "", host(u)); a.href = u; a.target = "_blank"; a.rel = "noopener noreferrer"; src.append(a); });
  if ((p.sources || []).length) li.append(src);
  const isHidden = hiddenIds.has(p.id);
  if (p.status !== "hidden") {
    const b = el("button", isHidden ? "small" : "secondary small", isHidden ? "แสดงในหน้านัด" : "ซ่อนจากหน้านัด");
    b.type = "button"; b.disabled = !ready;
    b.onclick = async () => {
      b.disabled = true;
      try {
        await api("/api/admin/places/hide", { method: "POST", body: { id: p.id, hidden: !isHidden } });
        isHidden ? hiddenIds.delete(p.id) : hiddenIds.add(p.id);
        notice($("notice"), (isHidden ? "แสดง " : "ซ่อน ") + p.name + (isHidden ? " ในหน้านัดแล้ว" : " จากหน้านัดแล้ว"));
        render();
      } catch (e) { notice($("notice"), errText(e), true); b.disabled = false; }
    };
    li.append(el("div", "pl-actions")); li.lastChild.append(b);
  }
  if (p.added) {
    const del = el("button", "secondary small pl-del", "ลบร้านนี้");
    del.type = "button";
    del.onclick = async () => {
      if (!confirm("ลบ " + p.name + " ออกจากคลัง? ร้านจะหายจากทุกหน้านัด")) return;
      del.disabled = true;
      try {
        await api("/api/admin/places/remove", { method: "POST", body: { id: p.id } });
        places = places.filter((x) => x.id !== p.id); hiddenIds.delete(p.id);
        notice($("notice"), "ลบ " + p.name + " ออกจากคลังแล้ว"); render();
      } catch (e) { notice($("notice"), errText(e), true); del.disabled = false; }
    };
    (li.querySelector(".pl-actions") || li.appendChild(el("div", "pl-actions"))).append(del);
  }
  return li;
}
load();
