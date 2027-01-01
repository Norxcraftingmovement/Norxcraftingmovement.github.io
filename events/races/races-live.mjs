// [Claude] 30 Dec 2026: Race Calendar page. Reads /api/events/races (published races only, checked by แมน in /admin) and
// draws them by month, with the type and distance chips from the approved mockup. No sign-up here: every card sends the
// runner to the race's own registration page. A poster shows only when the owner ticked that its race owner allowed it.
import { matchesDistance } from "./race-filters.mjs";
import { raceListHtml, cleanRaces } from "./race-card.mjs"; // same cards as the first HTML from the Worker (1 Jan 2027)
const $ = (id) => document.getElementById(id);
const list = $("rc-list"), state = $("rc-state"), filters = $("rc-filters");
let races = [], pick = { type: "", dist: "" }, shownNow = [];
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

const fits = (r) => (!pick.type || r.raceType === pick.type) && matchesDistance(r.distances, pick.dist);

function draw() {
  const shown = races.filter(fits);
  shownNow = shown;
  if (!shown.length) {
    list.replaceChildren(); list.classList.remove("with-ph");
    state.replaceChildren(el("span", null, "ไม่มีงานที่ตรงกับตัวกรองนี้"));
    const all = el("button", "rc-btn ghost", "ดูทุกงาน"); all.type = "button";
    all.addEventListener("click", () => { pick = { type: "", dist: "" }; sync(); draw(); });
    state.append(el("br"), all); state.hidden = false; return;
  }
  state.hidden = true;
  const { html, withPh } = raceListHtml(shown);
  list.classList.toggle("with-ph", withPh);
  list.innerHTML = html; // built from escaped text only (race-card.mjs)
}
// Poster button on a card: full-size view (one listener for the server-drawn and the redrawn cards).
list.addEventListener("click", (e) => { const b = e.target.closest(".rc-ph[data-i]"); if (!b) return; const r = shownNow[+b.dataset.i]; if (r) openBox(r); });

function sync() {
  for (const b of filters.querySelectorAll("[data-type]")) b.setAttribute("aria-pressed", String(b.dataset.type === pick.type));
  for (const b of filters.querySelectorAll("[data-dist]")) b.setAttribute("aria-pressed", String(b.dataset.dist === pick.dist));
}
filters.addEventListener("click", (e) => {
  const b = e.target.closest(".rc-chip"); if (!b) return;
  if ("type" in b.dataset) pick.type = b.dataset.type; else pick.dist = b.dataset.dist;
  sync(); draw();
});

const box = $("rc-box");
function openBox(r) {
  $("rc-box-img").src = r.poster; $("rc-box-img").alt = "โปสเตอร์ " + r.title;
  $("rc-box-cap").textContent = "ภาพ: " + (r.posterCredit || r.organizer || "เจ้าของงาน");
  if (typeof box.showModal === "function") box.showModal(); else window.open(r.poster, "_blank", "noopener");
}
$("rc-box-close").addEventListener("click", () => box.close());
box.addEventListener("click", (e) => { if (e.target === box) box.close(); });

async function load() {
  // The Worker already drew the list and left its data on the page: use it, no second request, no loading line.
  const data = document.getElementById("rc-data");
  if (data && !load.tried) {
    load.tried = true;
    try { races = cleanRaces(JSON.parse(data.textContent).races); shownNow = races; if (races.length) { filters.hidden = false; state.hidden = true; return; } }
    catch { /* fall through to the request below */ }
  }
  state.hidden = false; state.textContent = "กำลังโหลดปฏิทิน"; filters.hidden = true;
  try {
    const demo = new URLSearchParams(location.search).get("demo") === "races" ? "?demo=races" : ""; // preview sample only
    const r = await fetch("/api/events/races" + demo, { headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error(String(r.status));
    const j = await r.json();
    races = cleanRaces(j.races);
  } catch {
    state.replaceChildren(el("span", null, "โหลดปฏิทินไม่ได้ตอนนี้"));
    const again = el("button", "rc-btn ghost", "ลองใหม่"); again.type = "button"; again.addEventListener("click", load);
    state.append(el("br"), again); return;
  }
  if (!races.length) { list.replaceChildren(); state.textContent = "ตอนนี้ยังไม่มีงานแข่งในปฏิทิน"; return; }
  filters.hidden = false; draw();
}
load();
