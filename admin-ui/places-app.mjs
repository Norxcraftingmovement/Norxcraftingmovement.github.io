// /admin/places/: the NORX place library (18 Dec 2026). List from the site's public /api/events/places,
// hide switch through /api/admin/places/*. No arrow icons anywhere (แมน).
import { $, api, notice, el, errText } from "./common.mjs";
const KIND = { stay: "ที่พัก", food: "ร้านอาหาร", cafe: "กาแฟ" };
const STATUS = { open: "เปิดอยู่", unsure: "ไม่แน่ใจ", closed: "ปิดแล้ว", hidden: "ซ่อน" };
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const shortDate = (d) => { const [y, m, day] = String(d || "").split("-").map(Number); return y ? day + " " + MONTHS[m - 1] + " " + y : ""; };
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
let places = [], hiddenIds = new Set(), ready = true, filter = "";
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
  if (!ready) notice($("notice"), "ปุ่มซ่อนยังใช้ไม่ได้ รอตั้งตารางซ่อนร้าน (0010) ใน Cloudflare", false);
  render();
}

function render() {
  const counts = { "": places.length };
  for (const p of places) counts[shownStatus(p)] = (counts[shownStatus(p)] || 0) + 1;
  $("count").textContent = places.length ? "ทั้งหมด " + places.length + " ที่ · ขึ้นหน้านัด " + (counts.open || 0) + " ที่" : "";
  const f = $("filters"); f.replaceChildren();
  for (const k of ["", "open", "unsure", "closed", "hidden"]) {
    if (k && !counts[k]) continue;
    const b = el("button", "pl-filter", (k ? STATUS[k] : "ทั้งหมด") + " " + (counts[k] || 0));
    b.type = "button"; b.setAttribute("aria-pressed", String(filter === k));
    b.onclick = () => { filter = k; render(); };
    f.append(b);
  }
  f.hidden = !places.length;
  const list = $("list"); list.replaceChildren();
  $("empty").hidden = !!places.length;
  for (const p of places.filter((p) => !filter || shownStatus(p) === filter).sort((a, b) => (a.area || "").localeCompare(b.area || "", "th") || a.name.localeCompare(b.name, "th"))) list.append(card(p));
}

function card(p) {
  const st = shownStatus(p), li = el("li", "pl-card");
  const top = el("div", "pl-card-top");
  top.append(el("span", "pl-badge " + st, STATUS[st] || st), el("span", "pl-kind", KIND[p.kind] || p.kind));
  if (p.norx) top.append(el("span", "pl-badge pick", "NORX แนะนำ"));
  li.append(top, el("h3", "", p.name));
  const meta = [p.area, p.checked && "ตรวจ " + shortDate(p.checked)].filter(Boolean).join(" · ");
  if (meta) li.append(el("p", "muted", meta));
  if (p.why) li.append(el("p", "", p.why));
  if (p.norx && p.norxNote) li.append(el("p", "", "NORX: " + p.norxNote));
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
  return li;
}
load();
