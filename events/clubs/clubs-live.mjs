// [Claude] 30 Dec 2026: Run Clubs page. Reads /api/events/clubs (clubs the owner typed in /admin and ticked to show).
// Each card: logo (only when the club allowed it) or the first letter, district, regular days and times, the next club
// run if one is on the Events page, links to the club's own pages, and the day the owner checked them.
const $ = (id) => document.getElementById(id);
const list = $("cb-list"), state = $("cb-state"), filters = $("cb-filters"), count = $("cb-count");
const DAY = { mon: "ทุกวันจันทร์", tue: "ทุกวันอังคาร", wed: "ทุกวันพุธ", thu: "ทุกวันพฤหัสฯ", fri: "ทุกวันศุกร์", sat: "ทุกวันเสาร์", sun: "ทุกวันอาทิตย์" };
const ORDER = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const WD = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
let clubs = [], pick = "";
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const day = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); return m ? +m[3] + " " + MON[+m[2] - 1] + " " + m[1] : ""; };
const shortDay = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); if (!m) return ""; const wd = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay(); return WD[wd] + " " + +m[3] + " " + MON[+m[2] - 1]; };
const safe = (u, internal) => { try { const x = new URL(u, location.origin); return x.protocol === "https:" || (internal && x.origin === location.origin) ? x.href : null; } catch { return null; } };

function card(c) {
  const a = el("article", "cb-card"), id = el("div", "cb-id"), logo = el("div", "cb-logo");
  if (c.logo && safe(c.logo, true)) { const img = el("img"); img.src = c.logo; img.alt = "โลโก้ " + c.name; img.loading = "lazy"; img.decoding = "async"; img.addEventListener("error", () => { img.remove(); logo.textContent = (c.name.trim()[0] || "?").toUpperCase(); }); logo.append(img); }
  else { logo.textContent = (c.name.trim()[0] || "?").toUpperCase(); logo.setAttribute("aria-hidden", "true"); }
  id.append(logo, el("h2", null, c.name)); a.append(id);
  const tags = el("ul", "cb-tags"); tags.setAttribute("aria-label", "ข้อมูลคลับ");
  if (c.district) tags.append(el("li", null, "อ." + c.district));
  if (c.kinds.includes("road")) tags.append(el("li", null, "ถนน"));
  if (c.kinds.includes("trail")) tags.append(el("li", null, "เทรล"));
  if (c.beginners) tags.append(el("li", "new", "มือใหม่มาได้"));
  if (tags.children.length) a.append(tags);
  if (c.schedule.length) {
    const ul = el("ul", "cb-sched"); ul.setAttribute("aria-label", "วันวิ่งประจำ");
    for (const s of [...c.schedule].sort((x, y) => ORDER.indexOf(x.day) - ORDER.indexOf(y.day))) {
      const li = el("li"); li.append(el("span", "cb-day", DAY[s.day] || ""));
      const w = el("span"); if (s.time) w.append(el("span", "cb-time", s.time)); if (s.time && s.place) w.append(" · "); if (s.place) w.append(s.place);
      li.append(w); ul.append(li);
    }
    a.append(ul);
  } else a.append(el("p", "cb-none", "ยังไม่ได้เช็กวันวิ่งประจำ ดูนัดล่าสุดที่เพจของคลับ"));
  if (c.next && c.next.title) {
    const href = safe(c.next.url, true), n = el(href ? "a" : "div", "cb-next");
    if (href) n.href = href;
    n.append(el("span", null, "นัดที่จะถึง"), el("strong", null, [shortDay(c.next.date), c.next.title].filter(Boolean).join(" · ")));
    a.append(n);
  }
  const links = el("div", "cb-links");
  for (const [label, u] of [["Facebook", c.facebook], ["Instagram", c.instagram]]) {
    const href = u && safe(u); if (!href) continue;
    const l = el("a", null, label); l.href = href; l.target = "_blank"; l.rel = "noopener noreferrer"; l.setAttribute("aria-label", label + " ของ " + c.name + " (เปิดหน้าใหม่)"); links.append(l);
  }
  if (links.children.length) a.append(links);
  if (c.checkedOn && day(c.checkedOn)) a.append(el("p", "cb-checked", "เช็ก " + day(c.checkedOn) + " จากเพจของคลับ"));
  return a;
}
const fits = (c) => !pick || (pick === "new" ? c.beginners : c.kinds.includes(pick));
function draw() {
  const shown = clubs.filter(fits); list.replaceChildren(...shown.map(card));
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
  state.hidden = false; state.textContent = "กำลังโหลดรายชื่อคลับ"; filters.hidden = true; count.hidden = true;
  try {
    const demo = new URLSearchParams(location.search).get("demo") === "clubs" ? "?demo=clubs" : ""; // preview sample only
    const r = await fetch("/api/events/clubs" + demo, { headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error(String(r.status));
    const j = await r.json();
    clubs = (Array.isArray(j.clubs) ? j.clubs : []).filter((c) => c && typeof c.name === "string" && c.name.trim())
      .map((c) => ({ ...c, kinds: Array.isArray(c.kinds) ? c.kinds : [], schedule: Array.isArray(c.schedule) ? c.schedule.filter((s) => s && DAY[s.day]) : [] }));
  } catch {
    state.replaceChildren(el("span", null, "โหลดรายชื่อคลับไม่ได้ตอนนี้"));
    const again = el("button", "rc-btn ghost", "ลองใหม่"); again.type = "button"; again.addEventListener("click", load);
    state.append(el("br"), again); return;
  }
  if (!clubs.length) { state.textContent = "ตอนนี้ยังไม่มีคลับในหน้านี้"; return; }
  filters.hidden = false; draw();
}
load();
