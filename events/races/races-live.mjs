// [Claude] 30 Dec 2026: Race Calendar page. Reads /api/events/races (published races only, checked by แมน in /admin) and
// draws them by month, with the type and distance chips from the approved mockup. No sign-up here: every card sends the
// runner to the race's own registration page. A poster shows only when the owner ticked that its race owner allowed it.
const $ = (id) => document.getElementById(id);
const list = $("rc-list"), state = $("rc-state"), filters = $("rc-filters");
const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const DAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const KIND = { road: "Road", trail: "Trail" };
const SOURCE = { "organizer-page": "เพจของงาน" }; // anything else came from the race's registration page
const BUCKET = { short: (d) => d <= 11, half: (d) => d >= 20 && d <= 25, full: (d) => d >= 40 };
let races = [], pick = { type: "", dist: "" };

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const ymd = (s) => { const [y, m, d] = String(s).slice(0, 10).split("-").map(Number); return { y, m, d, wd: new Date(Date.UTC(y, m - 1, d)).getUTCDay() }; };
const day = (s) => { const t = ymd(s); return t.d + " " + MON[t.m - 1] + " " + t.y; };
const km = (d) => (Number.isInteger(d) ? d : Math.round(d * 10) / 10) + "K";
const checked = (s) => { if (!s) return ""; const t = /^\d{4}-\d{2}-\d{2}T/.test(s) ? new Date(s) : null;
  if (!t) return day(s); const th = new Date(t.getTime() + 7 * 3600e3).toISOString().slice(0, 10); return day(th); };
const httpsOnly = (u) => { try { const x = new URL(u); return x.protocol === "https:" ? x.href : null; } catch { return null; } };

function info(r) {
  const bits = [];
  if (r.startTime) bits.push("ปล่อยตัว " + r.startTime);
  if (r.registrationStatus === "closed") bits.push("ปิดรับสมัครแล้ว");
  else if (r.registrationDeadline) bits.push("รับสมัครถึง " + day(r.registrationDeadline));
  else if (r.registrationStatus === "open") bits.push("เปิดรับสมัคร");
  if (r.priceNote) bits.push("ค่าสมัคร " + r.priceNote);
  if (!r.startTime && !r.priceNote && !r.registrationDeadline) bits.push(r.registrationStatus === "closed" ? "รายละเอียดอื่นดูที่หน้าสมัคร" : "เวลาปล่อยตัว ค่าสมัคร และวันปิดรับสมัคร ดูที่หน้าสมัคร");
  return bits.join(" · ");
}

function card(r, withPh) {
  const off = r.eventStatus === "cancelled", a = el("article", "rc-card" + (off ? " is-off" : ""));
  const poster = !off && r.poster;
  if (poster) {
    a.classList.add("has-ph");
    const w = el("div", "rc-phw"), b = el("button", "rc-ph"), img = el("img");
    b.type = "button"; b.setAttribute("aria-label", "ดูโปสเตอร์ " + r.title + " เต็มขนาด");
    img.src = r.poster; img.alt = "โปสเตอร์ " + r.title; img.loading = "lazy"; img.decoding = "async";
    b.append(img); b.addEventListener("click", () => openBox(r));
    w.append(b, el("p", "rc-cred", "ภาพ: " + (r.posterCredit || r.organizer || "เจ้าของงาน")));
    a.append(w);
  } else if (withPh) a.append(el("div", "rc-slot"));
  const t = ymd(r.date), head = el("div", "rc-head"), date = el("div", "rc-date");
  date.append(el("strong", null, String(t.d)), el("span", "rc-mon", MON[t.m - 1]), el("span", "rc-wd", DAYS[t.wd]));
  if (r.endDate && r.endDate !== r.date) date.append(el("span", "rc-wd", "ถึง " + ymd(r.endDate).d + " " + MON[ymd(r.endDate).m - 1]));
  const id = el("div", "rc-id");
  if (r.eventStatus === "postponed") { const f = el("p", "rc-flag"); f.append(el("span", "rc-tag", "เลื่อนวัน")); if (r.previousDate) f.append(el("span", null, "จากเดิม " + day(r.previousDate))); id.append(f); }
  if (off) { const f = el("p", "rc-flag"); f.append(el("span", "rc-tag off", "ยกเลิก"), el("span", null, "งานประกาศยกเลิกแล้ว")); id.append(f); }
  const kind = [KIND[r.raceType], r.province].filter(Boolean).join(" · ");
  if (kind && !off) id.append(el("span", "rc-kind", kind));
  id.append(el("h3", null, r.title));
  const where = [r.place, r.area].filter(Boolean).join(" · ");
  if (where && !off) id.append(el("p", "rc-where", where));
  head.append(date, id); a.append(head);
  const rest = el("div", "rc-rest");
  if (!off && r.distances.length) {
    const ul = el("ul", "rc-dists"); ul.setAttribute("aria-label", "ระยะที่เปิดรับ");
    for (const d of r.distances) ul.append(el("li", null, km(d)));
    rest.append(ul);
  }
  if (!off) rest.append(el("p", "rc-info", info(r)));
  const when = checked(r.checkedAt);
  rest.append(el("p", "rc-src", "ที่มา: " + (SOURCE[r.source] || "หน้าสมัครของงาน") + (when ? " · เช็กล่าสุด " + when : "")));
  a.append(rest);
  const url = httpsOnly(off ? r.sourceUrl || r.registrationUrl : r.registrationUrl);
  if (url) {
    const go = el("a", "rc-btn" + (off ? " ghost" : ""), off ? "ดูประกาศ" : "ดูหน้าสมัคร");
    go.href = url; go.target = "_blank"; go.rel = "noopener noreferrer";
    go.setAttribute("aria-label", (off ? "ดูประกาศของ " : "ดูหน้าสมัคร ") + r.title + " (เปิดหน้าใหม่)");
    a.append(go);
  }
  return a;
}

const fits = (r) => (!pick.type || r.raceType === pick.type) && (!pick.dist || r.distances.some(BUCKET[pick.dist]));

function draw() {
  list.replaceChildren();
  const shown = races.filter(fits), withPh = shown.some((r) => r.poster && r.eventStatus !== "cancelled");
  list.classList.toggle("with-ph", withPh);
  if (!shown.length) {
    state.replaceChildren(el("span", null, "ไม่มีงานที่ตรงกับตัวกรองนี้"));
    const all = el("button", "rc-btn ghost", "ดูทุกงาน"); all.type = "button";
    all.addEventListener("click", () => { pick = { type: "", dist: "" }; sync(); draw(); });
    state.append(el("br"), all); state.hidden = false; return;
  }
  state.hidden = true;
  const months = new Map();
  for (const r of shown) { const k = r.date.slice(0, 7); if (!months.has(k)) months.set(k, []); months.get(k).push(r); }
  for (const [k, rs] of months) {
    const [y, m] = k.split("-").map(Number), sec = el("section", "rc-month"), h = el("div", "rc-mhead"), h2 = el("h2", null, MONTHS[m - 1] + " " + y);
    h2.id = "rc-m-" + k; sec.setAttribute("aria-labelledby", h2.id);
    h.append(h2, el("span", "rc-count", rs.length + " งาน")); sec.append(h);
    for (const r of rs) sec.append(card(r, withPh));
    list.append(sec);
  }
}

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
  state.hidden = false; state.textContent = "กำลังโหลดปฏิทิน"; filters.hidden = true;
  try {
    const demo = new URLSearchParams(location.search).get("demo") === "races" ? "?demo=races" : ""; // preview sample only
    const r = await fetch("/api/events/races" + demo, { headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error(String(r.status));
    const j = await r.json();
    races = (Array.isArray(j.races) ? j.races : []).filter((x) => x && x.title && /^\d{4}-\d{2}-\d{2}$/.test(x.date)).map((x) => ({ ...x, distances: Array.isArray(x.distances) ? x.distances.filter((d) => typeof d === "number") : [] }));
  } catch {
    state.replaceChildren(el("span", null, "โหลดปฏิทินไม่ได้ตอนนี้"));
    const again = el("button", "rc-btn ghost", "ลองใหม่"); again.type = "button"; again.addEventListener("click", load);
    state.append(el("br"), again); return;
  }
  if (!races.length) { state.textContent = "ตอนนี้ยังไม่มีงานแข่งในปฏิทิน"; return; }
  filters.hidden = false; draw();
}
load();
