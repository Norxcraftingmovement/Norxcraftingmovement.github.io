// [Claude] 30 Dec 2026: Run Clubs page. Reads /api/events/clubs (clubs the owner typed in /admin and ticked to show).
// Each card: logo (only when the club allowed it) or the first letter, district, regular days and times, the next club
// run if one is on the Events page, links to the club's own pages, and the day the owner checked them.
import { clubListHtml, cleanClubs } from "./club-card.mjs"; // same cards as the first HTML from the Worker (1 Jan 2027)
const $ = (id) => document.getElementById(id);
const list = $("cb-list"), state = $("cb-state"), filters = $("cb-filters"), count = $("cb-count");
let clubs = [], pick = "";
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
// A logo that fails to load: show the club's first letter instead (error events don't bubble, so listen on the way down).
list.addEventListener("error", (e) => { const img = e.target; if (!(img instanceof HTMLImageElement) || !img.dataset.letter) return; const box = img.parentElement; img.remove(); if (box) box.textContent = img.dataset.letter; }, true);

const fits = (c) => !pick || (pick === "new" ? c.beginners : c.kinds.includes(pick));
function draw() {
  const shown = clubs.filter(fits); list.innerHTML = clubListHtml(shown, location.origin); // built from escaped text only (club-card.mjs)
  count.hidden = !shown.length; count.textContent = shown.length + " คลับ";
  if (!shown.length) {
    state.replaceChildren(el("span", null, "ไม่มีคลับที่ตรงกับตัวกรองนี้"));
    const all = el("button", "rc-btn ghost", "ดูทุกคลับ"); all.type = "button";
    all.addEventListener("click", () => { pick = ""; sync(); draw(); });
    state.append(el("br"), all); state.hidden = false;
  } else state.hidden = true;
}
function sync() { for (const b of filters.querySelectorAll("[data-f]")) b.setAttribute("aria-pressed", String(b.dataset.f === pick)); }
filters.addEventListener("click", (e) => { const b = e.target.closest(".rc-chip"); if (!b) return; pick = b.dataset.f; sync(); draw(); });

async function load() {
  // The Worker already drew the clubs and left their data on the page: use it, no second request, no loading line.
  const data = document.getElementById("cb-data");
  if (data && !load.tried) {
    load.tried = true;
    try { clubs = cleanClubs(JSON.parse(data.textContent).clubs); if (clubs.length) { filters.hidden = false; state.hidden = true; count.hidden = false;
      for (const img of list.querySelectorAll("img[data-letter]")) if (img.complete && !img.naturalWidth && img.parentElement) img.parentElement.textContent = img.dataset.letter; // failed before this script ran
      return; } }
    catch { /* fall through to the request below */ }
  }
  state.hidden = false; state.textContent = "กำลังโหลดรายชื่อคลับ"; filters.hidden = true; count.hidden = true;
  try {
    const demo = new URLSearchParams(location.search).get("demo") === "clubs" ? "?demo=clubs" : ""; // preview sample only
    const r = await fetch("/api/events/clubs" + demo, { headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error(String(r.status));
    const j = await r.json();
    clubs = cleanClubs(j.clubs);
  } catch {
    state.replaceChildren(el("span", null, "โหลดรายชื่อคลับไม่ได้ตอนนี้"));
    const again = el("button", "rc-btn ghost", "ลองใหม่"); again.type = "button"; again.addEventListener("click", load);
    state.append(el("br"), again); return;
  }
  if (!clubs.length) { list.replaceChildren(); state.textContent = "ตอนนี้ยังไม่มีคลับในหน้านี้"; return; }
  filters.hidden = false; draw();
}
load();
