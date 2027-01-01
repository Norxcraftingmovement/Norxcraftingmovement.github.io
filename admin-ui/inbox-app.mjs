// [Claude] 30 Dec 2026. The review inbox (/admin/inbox/), layout approved by แมน on 30 Dec 2026 ("ผ่าน").
// Everything that came in by itself waits here: new races and club runs from the daily intake, runs sent from the public
// form, and news about items already on the website. Nothing goes on the website until the owner presses a button.
import { $, api, notice, el, errText } from "./common.mjs";
const BASE = "/api/admin/event-manager";
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const DAYS = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
export const dateText = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ""); return m ? DAYS[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()] + " " + +m[3] + " " + MONTHS[+m[2] - 1] + " " + m[1] : ""; };
const isoDay = (iso) => { const t = Date.parse(iso || ""); if (!Number.isFinite(t)) return ""; const d = new Date(t + 7 * 3600e3); return d.toISOString().slice(0, 10); };
const km = (n) => (Math.round(n * 10) / 10).toString().replace(/\.0$/, "") + "K";
export const FIELD = { title: "ชื่อ", date: "วันที่", endDate: "วันจบ", startTime: "เวลาปล่อยตัว", meetTime: "เวลานัด", place: "สถานที่", area: "อำเภอ",
  province: "จังหวัด", distances: "ระยะ", priceNote: "ค่าสมัคร", registrationStatus: "รับสมัคร", registrationDeadline: "วันปิดรับสมัคร",
  registrationUrl: "ลิงก์หน้าสมัคร", organizer: "เจ้าของงาน", sourceUrl: "ลิงก์โพสต์", distanceBasis: "แบบของระยะ", _eventStatus: "สถานะงาน" };
const REG = { open: "เปิดรับสมัคร", closed: "ปิดรับสมัครแล้ว", unknown: "ยังไม่รู้" };
const EV = { scheduled: "ตามกำหนด", postponed: "เลื่อน", cancelled: "ยกเลิก" };
const SRC = { "official-registration": "หน้าสมัครของงาน", "organizer-page": "หน้าเจ้าของงาน", primary: "โพสต์ของคลับ", owner: "แมน", secondary: "ข่าว" };
const STALE_DAYS = 14;
/** One fact as the inbox shows it. null and "" read as "ยังไม่รู้" (never as free or zero). */
export function factText(field, v) {
  if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) return "ยังไม่รู้";
  if (field === "distances") return v.map(km).join(" ");
  if (field === "date" || field === "endDate" || field === "registrationDeadline" || field === "previousDate") return dateText(v) || String(v);
  if (field === "registrationStatus") return REG[v] || String(v);
  if (field === "_eventStatus") return EV[v] || String(v);
  return String(v);
}
const typeName = (it) => it.type === "race" ? "งานแข่ง" : it.type === "article" ? "บทความ" : "นัดวิ่ง";
const kindOf = (it) => it.type === "race" ? "race" : it.type === "article" ? "article" : "run";
const cancelNews = (it) => it.change?.changes.find((c) => c.field === "_eventStatus" && c.scout === "cancelled");
const postponeNews = (it) => it.change?.changes.find((c) => c.field === "_eventStatus" && c.scout === "postponed");
let items = [], filter = ["race", "run", "article"].includes(new URLSearchParams(location.search).get("type")) ? new URLSearchParams(location.search).get("type") : "all";
const msg = $("notice");

/** The card's first evidence line: the item's own page if there is one, with the day it was last checked. */
export function sourceLine(it) {
  const p = el("p", "ib-src");
  if (it.from === "form") { p.textContent = "ที่มา: ฟอร์มส่งนัดวิ่งบนเว็บ"; return p; }
  const ev = (it.change?.evidence?.length ? it.change.evidence : it.evidence) || [];
  const main = ev.find((e) => e.sourceType !== "secondary") || ev[0];
  p.append("ที่มา: ");
  if (main?.url) { const a = el("a", "", SRC[main.sourceType] || "ลิงก์ต้นทาง"); a.href = main.url; a.target = "_blank"; a.rel = "noopener noreferrer"; p.append(a); }
  else p.append("ไม่มีลิงก์");
  const day = isoDay(it.change?.checkedAt || it.checkedAt);
  if (day) p.append(" · เช็กล่าสุด " + dateText(day).replace(/^\S+ /, ""));
  if (ev.length > 1) p.append(" · หลักฐาน " + ev.length + " ลิงก์");
  return p;
}
const btn = (text, cls, fn) => { const b = el("button", cls, text); b.type = "button"; b.addEventListener("click", fn); return b; };

async function act(card, it, run, done) {
  for (const b of card.querySelectorAll("button")) b.disabled = true;
  try { await run(); notice(msg, done + ": " + it.title); items = items.filter((x) => x.id !== it.id); render(); }
  catch (e) { for (const b of card.querySelectorAll("button")) b.disabled = false; notice(msg, e.userMessage || errText(e), true); }
}
const publish = (card, it) => act(card, it, () => api(BASE + "/" + it.id + "/status", { method: "POST", body: { status: "published" } }), "แสดงบนเว็บแล้ว");
const archive = (card, it) => act(card, it, () => api(BASE + "/" + it.id + "/status", { method: "POST", body: { status: "archived" } }), "ไม่ใช้งานนี้แล้ว");
const apply = (card, it, done) => act(card, it, () => api(BASE + "/" + it.id + "/scout-apply", { method: "POST" }), done);
const skip = (card, it) => act(card, it, () => api(BASE + "/" + it.id + "/scout-dismiss", { method: "POST" }), "ข้ามข้อมูลใหม่แล้ว");

/** "ไม่ใช้" asks once more on the card itself (no pop-up), because the item leaves the inbox. */
// Review P2 (30 Dec 2026): an item held because two first-hand pages disagree. Look only: nothing here goes on the website.
const dismissHeld = (card, it) => act(card, it, () => api(BASE + "/held/dismiss", { method: "POST", body: { kind: it.kind, candidateId: it.candidateId } }), "ไม่ใช้รายการนี้แล้ว");
function heldCard(it) {
  const card = el("article", "ib-card held"); card.dataset.id = it.id;
  const tags = el("div", "ib-tags"); tags.append(el("span", "ib-tag warn", "พักไว้"), el("span", "ib-tag", typeName(it)));
  const head = el("div"); head.append(el("h2", "ib-title", it.title), el("p", "ib-meta", dateText(it.date) || "ยังไม่รู้วัน"));
  card.append(tags, head, el("p", "ib-note", "หน้าของงานบอกข้อมูลไม่ตรงกัน ระบบเลยยังไม่ทำเป็นร่าง" + (it.note ? ": " + it.note : "")));
  const ul = el("ul", "ib-ev");
  for (const e of it.evidence.slice(0, 6)) { const li = el("li"), a = el("a", "", SRC[e.sourceType] || "ลิงก์ต้นทาง"); a.href = e.url; a.target = "_blank"; a.rel = "noopener noreferrer";
    li.append(a); if (e.note) li.append(" · " + e.note); ul.append(li); }
  if (ul.childElementCount) card.append(ul);
  card.append(el("p", "ib-note muted", "เปิดหน้าของงานดูเองได้ ถ้ารอบหน้าหน้าตรงกัน งานจะเข้ามาเป็นร่าง หรือเพิ่มเองที่นัดวิ่งก็ได้"));
  const row = el("div", "ib-acts");
  row.append(Object.assign(el("a", "btn secondary", "เพิ่มเองที่นัดวิ่ง"), { href: "/admin/event-manager/" }),
    btn("ไม่ใช้", "secondary danger-text", () => { row.replaceChildren(el("p", "ib-note", "ไม่ใช้รายการนี้ใช่ไหม จะไม่กลับมาจนกว่าหน้าของงานจะเปลี่ยน"),
      btn("ไม่ใช้", "danger", () => dismissHeld(card, it)), btn("ยกเลิก", "secondary", () => render())); row.querySelector("button").focus(); }));
  card.append(row, sourceLine(it));
  return card;
}

function confirmArchive(card, it, row) {
  row.replaceChildren(el("p", "ib-note", "ไม่ใช้งานนี้ใช่ไหม งานจะออกจากกล่องรอตรวจ และไม่ขึ้นเว็บ"),
    btn("ไม่ใช้", "danger", () => archive(card, it)), btn("ยกเลิก", "secondary", () => render()));
  row.querySelector("button").focus();
}

/** Race editor on the card ("แก้ก่อน"): the facts a race page shows. Saves to the same item; nothing goes on the website. */
function raceEditor(card, it, row) {
  const c = it.content || {}, f = el("div", "ib-edit");
  const field = (id, label, value, attrs = {}) => { const w = el("div", attrs.full ? "full" : ""); const l = el("label", "f", label); l.htmlFor = "e-" + it.id + "-" + id;
    const i = el(attrs.tag || "input"); i.id = l.htmlFor; if (attrs.type) i.type = attrs.type; if (attrs.tag === "select") for (const [v, t] of attrs.options) { const o = el("option", "", t); o.value = v; i.append(o); }
    i.value = value ?? ""; if (attrs.placeholder) i.placeholder = attrs.placeholder; if (attrs.inputmode) i.inputMode = attrs.inputmode; w.append(l, i); f.append(w); return i; };
  const t = field("startTime", "เวลาปล่อยตัว", c.startTime, { type: "time" });
  const place = field("place", "สถานที่", c.place);
  const area = field("area", "อำเภอ", c.area);
  const dist = field("distances", "ระยะ (กม. คั่นด้วยเว้นวรรค)", (c.distances || []).join(" "), { placeholder: "42.195 21.1 10.5", inputmode: "decimal" });
  const price = field("priceNote", "ค่าสมัคร", c.priceNote, { placeholder: "เช่น 800 บาท" });
  const reg = field("registrationStatus", "รับสมัคร", c.registrationStatus || "unknown", { tag: "select", options: Object.entries(REG) });
  const dl = field("registrationDeadline", "วันปิดรับสมัคร", c.registrationDeadline, { type: "date" });
  const url = field("registrationUrl", "ลิงก์หน้าสมัคร", c.registrationUrl, { type: "url", full: true });
  // Poster (แมน 30 Dec 2026, approved mockup): shown whole on the Race Calendar with "ภาพ: <credit>" under it, only after
  // the race owner allowed NORX to use it. The owner ticks that here; the server refuses the file without the tick.
  const err = el("p", "ib-warn"); err.hidden = true; err.setAttribute("role", "alert");
  const ps = el("section", "ib-poster full"); ps.setAttribute("aria-label", "โปสเตอร์");
  const thumb = el("img", "ib-thumb"); thumb.alt = "โปสเตอร์ที่เลือก"; thumb.hidden = !it.hasPoster;
  if (it.hasPoster) thumb.src = BASE + "/" + it.id + "/poster?v=" + Date.now();
  const pick = el("input"); pick.type = "file"; pick.accept = "image/jpeg,image/png,image/webp"; pick.hidden = true; pick.id = "e-" + it.id + "-file";
  const pickBtn = btn(it.hasPoster ? "เปลี่ยนรูป" : "เลือกรูปโปสเตอร์", "secondary", () => pick.click());
  const fileNote = el("span", "muted small-note", "JPG PNG หรือ WebP ไม่เกิน 5 MB รูปแสดงเต็มทั้งใบ ไม่ตัดขอบ");
  let file = null, removing = false;
  pick.addEventListener("change", () => { const f = pick.files[0]; if (!f) return; if (f.size > 5 * 1024 * 1024) { err.hidden = false; err.textContent = "รูปใหญ่เกิน 5 MB"; pick.value = ""; return; }
    file = f; removing = false; thumb.src = URL.createObjectURL(f); thumb.hidden = false; fileNote.textContent = f.name; err.hidden = true; });
  const removeBtn = btn("เอารูปออก", "secondary danger-text", () => { removing = !removing; file = null; pick.value = ""; thumb.hidden = removing; removeBtn.textContent = removing ? "เก็บรูปไว้" : "เอารูปออก"; fileNote.textContent = removing ? "รูปจะถูกเอาออกเมื่อกดบันทึก" : "JPG PNG หรือ WebP ไม่เกิน 5 MB รูปแสดงเต็มทั้งใบ ไม่ตัดขอบ"; });
  removeBtn.hidden = !it.hasPoster;
  const row1 = el("div", "ib-poster-row"), side = el("div", "ib-poster-side"); side.append(pickBtn, removeBtn, fileNote); row1.append(thumb, side);
  const credLabel = el("label", "f", "เครดิตรูป"); credLabel.htmlFor = "e-" + it.id + "-credit";
  const cred = el("input"); cred.id = credLabel.htmlFor; cred.value = c.posterCredit || c.organizer || "";
  const credNote = el("span", "muted small-note", "ขึ้นใต้รูปบนเว็บว่า \"ภาพ: ...\"");
  const okWrap = el("label", "ib-ok"), ok = el("input"); ok.type = "checkbox"; ok.checked = c.posterOk === true; okWrap.append(ok, el("span", "", "เจ้าของงานอนุญาตให้ NORX ใช้รูปนี้แล้ว"));
  ok.addEventListener("change", () => { err.hidden = true; });
  ps.append(el("h3", "ib-h3", "โปสเตอร์"), row1, pick, credLabel, cred, credNote, okWrap, el("p", "muted small-note ib-ok-note", "ต้องติ๊กก่อนถึงจะบันทึกรูปได้ งานที่ไม่มีรูปแสดงบนเว็บแบบตัวหนังสือ"));
  f.append(ps);
  const save = async () => {
    const distances = dist.value.trim() ? dist.value.trim().split(/[\s,]+/).map(Number) : [];
    if (distances.some((n) => !Number.isFinite(n) || n <= 0)) { err.hidden = false; err.textContent = "ระยะใส่เป็นตัวเลข เช่น 21.1 10.5"; dist.focus(); return; }
    if (file && !ok.checked) { err.hidden = false; err.textContent = "ติ๊กว่าเจ้าของงานอนุญาตให้ใช้รูปแล้วก่อน จึงบันทึกรูปได้"; ok.focus(); return; }
    const content = { ...c, startTime: t.value, place: place.value.trim(), area: area.value.trim(), distances, priceNote: price.value.trim(),
      registrationStatus: reg.value, registrationDeadline: dl.value, registrationUrl: url.value.trim(), posterCredit: cred.value.trim(), posterOk: ok.checked };
    for (const b of card.querySelectorAll("button")) b.disabled = true;
    try {
      const r = await api(BASE + "/" + it.id, { method: "PUT", body: { content } }); it.content = { ...it.content, ...r.event.content }; delete it.content.scout;
      if (file) { const up = await fetch(BASE + "/" + it.id + "/poster", { method: "POST", headers: { "Content-Type": file.type }, body: file, credentials: "same-origin" });
        const d = await up.json().catch(() => null); if (!up.ok || !d?.ok) { const e = new Error(d?.error || "HTTP_" + up.status); e.code = d?.error; e.userMessage = d?.message; throw e; } it.hasPoster = true; }
      else if (removing) { await api(BASE + "/" + it.id + "/poster", { method: "DELETE" }); it.hasPoster = false; }
      notice(msg, "บันทึกแล้ว: " + it.title + (it.status === "published" ? " หน้าเว็บเปลี่ยนแล้ว" : " ยังไม่ขึ้นเว็บ")); render();
    } catch (e) { for (const b of card.querySelectorAll("button")) b.disabled = false; err.hidden = false; err.textContent = e.userMessage || errText(e); }
  };
  row.replaceChildren(btn("บันทึก", "", save), btn("ยกเลิก", "secondary", () => render()));
  card.insertBefore(f, row); card.insertBefore(err, row); t.focus();
}

function metaLine(it) {
  const c = it.content || {}, parts = [dateText(it.date)];
  if (it.type === "race") { if (c.place || c.area) parts.push([c.place, c.area].filter(Boolean).join(" ")); if (c.distances?.length) parts.push(c.distances.map(km).join(" ")); }
  else { if (c.organizer) parts.push(c.organizer); if (c.startTime || c.meetTime) parts.push(c.meetTime || c.startTime); }
  return parts.filter(Boolean).join(" · ");
}

// ---- Journal articles (1 Jan 2027, approved mockup "หลังบ้าน: การ์ดบทความ") ----
const JBASE = "/api/admin/journal";
export const CATEGORY = { training: "เทคนิคและการซ้อม", gear: "อุปกรณ์", problems: "ปัญหาที่พบบ่อย", news: "ข่าววงการวิ่ง", routes: "เส้นทาง" };
const catName = (a) => a?.contentType === "safety" ? "ความปลอดภัย" : CATEGORY[a?.category] || "บทความ";
const dayText = (d) => dateText(d).replace(/^\S+ /, "");
const moveArticle = (card, it, move, done, body) => act(card, it, async () => { await api(JBASE + "/" + encodeURIComponent(it.articleId) + "/" + move, { method: "POST", body: { ...(body || {}), revision: it.revision } }); loadManaged(); }, done);
/** The whole article as the website will show it, text only (the owner reads it before deciding). */
export function articleBody(a) {
  const box = el("div", "ib-art");
  if (a.summary) box.append(el("p", "ib-art-lead", a.summary));
  const tk = el("div", "ib-art-sum"); tk.append(el("p", "ib-art-lab", "สรุปสั้น")); const ul = el("ul"); for (const t of a.takeaways || []) ul.append(el("li", "", t)); tk.append(ul); box.append(tk);
  (a.sections || []).forEach((sec, i) => {
    box.append(el("p", "ib-art-num", String(i + 1).padStart(2, "0")), el("h3", "ib-art-h", sec.heading));
    for (const para of String(sec.body).split(/\n{2,}/)) box.append(el("p", "ib-art-p", para));
  });
  const nn = el("div", "ib-art-norx"); nn.append(el("p", "ib-art-lab", "NORX Notes"), el("p", "", a.norxNote)); box.append(nn);
  const src = el("div", "ib-art-src"); src.append(el("p", "ib-art-lab", "แหล่งที่มา"));
  const sl = el("ul"); for (const x of a.sources || []) { const li = el("li"), l = el("a", "", x.name); l.href = x.url; l.target = "_blank"; l.rel = "noopener noreferrer"; li.append(l); if (x.note) li.append(" · " + x.note); sl.append(li); }
  src.append(sl, el("p", "muted small-note", "ตรวจแหล่งที่มาล่าสุด " + dayText(a.checkedAt))); box.append(src);
  if (a.meetPoint) box.append(el("p", "muted small-note", "ท้ายบทความจะมี \"วิ่งเสร็จแล้วไปไหนต่อ\" จากคลังร้านรอบจุดนัดพบ"));
  return box;
}
function articleCard(it) {
  const a = it.article || {}, card = el("article", "ib-card art"); card.dataset.id = it.id;
  const tags = el("div", "ib-tags");
  tags.append(el("span", "ib-tag warn", it.feedback ? "ฉบับแก้" : "บทความใหม่"), el("span", "ib-tag", catName(a)));
  const head = el("div"); head.append(el("h2", "ib-title", a.title || it.title), el("p", "ib-meta", a.teaser || ""));
  card.append(tags, head);
  if (it.cover?.ok) {
    const fig = el("figure", "ib-cover"), img = el("img"); img.src = JBASE + "/" + encodeURIComponent(it.articleId) + "/cover"; img.alt = it.cover.alt || ""; img.loading = "lazy";
    fig.append(img, el("figcaption", "muted small-note", "ภาพ: " + it.cover.author + " · " + it.cover.license + " (Wikimedia Commons)")); card.append(fig);
  } else card.append(el("p", "ib-warn", "ยังไม่มีภาพปก บทความจะขึ้นเป็นกล่องดำชื่อหมวด" + (it.cover?.why ? " (" + it.cover.why + ")" : "")));
  card.append(el("p", "ib-note", "แหล่งที่มา " + (a.sources || []).length + " แหล่ง · ตรวจล่าสุด " + dayText(a.checkedAt) + " · อ่าน " + it.readMinutes + " นาที"));
  if (it.feedback) card.append(el("p", "ib-note muted", "ที่ขอให้แก้รอบก่อน: " + it.feedback));
  card.append(el("p", "ib-note muted", "ร่างโดย " + (a.author?.name || "NORX") + " · " + dayText(it.date)));
  const full = articleBody(a); full.hidden = true; full.id = "art-" + it.articleId;
  const read = btn("อ่านทั้งบทความก่อน", "secondary ib-read", () => { full.hidden = !full.hidden; read.textContent = full.hidden ? "อ่านทั้งบทความก่อน" : "ย่อบทความ"; read.setAttribute("aria-expanded", String(!full.hidden)); });
  read.setAttribute("aria-expanded", "false"); read.setAttribute("aria-controls", full.id);
  const row = el("div", "ib-acts");
  const ask = () => {
    const w = el("div", "ib-ask"), l = el("label", "f", "บอกนักเขียนว่าต้องแก้อะไร"), t = el("textarea"); t.id = "fb-" + it.articleId; l.htmlFor = t.id; t.rows = 4; t.maxLength = 2000;
    const err = el("p", "ib-warn"); err.hidden = true; err.setAttribute("role", "alert");
    w.append(l, t, err);
    row.replaceChildren(w, btn("ส่งให้นักเขียน", "", () => { if (!t.value.trim()) { err.hidden = false; err.textContent = "พิมพ์สิ่งที่อยากให้แก้ก่อน"; t.focus(); return; }
      moveArticle(card, it, "return", "ส่งกลับให้นักเขียนแก้แล้ว", { note: t.value.trim() }); }), btn("ยกเลิก", "secondary", () => render()));
    t.focus();
  };
  const no = () => { row.replaceChildren(el("p", "ib-note", "ไม่ใช้บทความนี้ใช่ไหม บทความจะออกจากกล่องรอตรวจ และไม่ขึ้นเว็บ"),
    btn("ไม่ใช้", "danger", () => moveArticle(card, it, "reject", "ไม่ใช้บทความนี้แล้ว")), btn("ยกเลิก", "secondary", () => render())); row.querySelector("button").focus(); };
  row.append(btn("แสดงบนเว็บ", "", () => moveArticle(card, it, "publish", "แสดงบนเว็บแล้ว")), btn("แก้ก่อน", "secondary", ask), btn("ไม่ใช้", "secondary danger-text", no));
  card.append(read, full, row, el("p", "ib-src", "\"แก้ก่อน\" ส่งความเห็นกลับให้นักเขียนแก้ในรอบถัดไป ไม่ต้องแก้เองในหลังบ้าน"));
  return card;
}
/** Articles already decided on: on the website, taken off, or waiting for the writer's fix. */
let managed = [];
const M_STATE = { published: "บนเว็บ", hidden: "เอาออกแล้ว", returned: "รอนักเขียนแก้" };
function managedRow(x) {
  const li = el("li", "ib-mrow"), top = el("div", "ib-mtop");
  top.append(el("span", "ib-tag" + (x.status === "published" ? "" : " quiet"), M_STATE[x.status] || x.status), el("span", "ib-mtitle", x.title));
  const acts = el("div", "ib-acts");
  const move = async (m, done) => { for (const b of li.querySelectorAll("button")) b.disabled = true;
    try { await api(JBASE + "/" + encodeURIComponent(x.articleId) + "/" + m, { method: "POST", body: { revision: x.revision } }); notice(msg, done + ": " + x.title); await loadManaged(); }
    catch (e) { for (const b of li.querySelectorAll("button")) b.disabled = false; notice(msg, e.userMessage || errText(e), true); } };
  if (x.status === "published") {
    acts.append(Object.assign(el("a", "btn secondary", "เปิดหน้าเว็บ"), { href: "/journal/" + x.slug + "/", target: "_blank", rel: "noopener" }),
      btn("เอาออกจากเว็บ", "secondary danger-text", () => { acts.replaceChildren(el("p", "ib-note", "เอาบทความนี้ออกจากเว็บใช่ไหม ขึ้นใหม่ได้ภายหลัง"),
        btn("เอาออก", "danger", () => move("hide", "เอาออกจากเว็บแล้ว")), btn("ยกเลิก", "secondary", () => renderManaged())); acts.querySelector("button").focus(); }));
  } else if (x.status === "hidden") acts.append(btn("ขึ้นเว็บอีกครั้ง", "secondary", () => move("show", "ขึ้นเว็บอีกครั้งแล้ว")));
  else if (x.feedback) li.append(el("p", "ib-note muted", "ที่ขอให้แก้: " + x.feedback));
  li.prepend(top); if (acts.childElementCount) li.append(acts);
  return li;
}
function renderManaged() {
  const box = $("arts"); if (!box) return;
  box.hidden = filter !== "article";
  $("arts-empty").hidden = !!managed.length;
  $("arts-list").replaceChildren(...managed.map(managedRow));
}
let jumped = false; // "บทความบนเว็บ" on the ideas page links here with #arts: scroll there once the list is in
async function loadManaged() { try { managed = (await api(JBASE)).articles || []; } catch { managed = []; } renderManaged();
  if (!jumped && location.hash === "#arts" && !$("arts").hidden) { jumped = true; $("arts").scrollIntoView({ block: "start" }); } }

export function cardFor(it, now = Date.now()) {
  if (it.held) return heldCard(it);
  if (it.type === "article") return articleCard(it);
  const live = it.status === "published", card = el("article", "ib-card" + (it.change && live ? " live" : "")); card.dataset.id = it.id;
  const tags = el("div", "ib-tags"), cancel = cancelNews(it), postpone = postponeNews(it);
  if (it.standalone) tags.append(el("span", "ib-tag", it.status === "published" ? "บนเว็บ" : it.status === "archived" ? "เก็บแล้ว" : "ร่าง"));
  else if (it.change) tags.append(el("span", "ib-tag warn", cancel ? "ยกเลิก" : postpone ? "เลื่อน" : "ข้อมูลใหม่"));
  else tags.append(el("span", "ib-tag warn", "ใหม่"));
  tags.append(el("span", "ib-tag", typeName(it)));
  if (live) tags.append(el("span", "ib-tag quiet", "อยู่บนเว็บแล้ว"));
  if (it.from === "form") tags.append(el("span", "ib-tag quiet", "จากฟอร์ม"));
  if (it.type === "race" && it.hasPoster) tags.append(el("span", "ib-tag quiet", "มีโปสเตอร์แล้ว"));
  const head = el("div"); head.append(el("h2", "ib-title", it.title), el("p", "ib-meta", metaLine(it)));
  card.append(tags, head);
  const row = el("div", "ib-acts");
  if (it.standalone) {
    // A race opened from นัดวิ่ง (not waiting in the inbox): edit only. Its website status is changed in นัดวิ่ง as before.
    row.append(btn("แก้", "", () => raceEditor(card, it, row)), Object.assign(el("a", "btn secondary", "กลับไปนัดวิ่ง"), { href: "/admin/event-manager/" }));
  } else if (it.change) {
    if (cancel) card.append(el("p", "ib-note", it.type === "race" ? "หน้าของงานประกาศว่ายกเลิกงานนี้" : "คลับโพสต์ว่ายกเลิกนัดนี้"));
    else if (postpone) card.append(el("p", "ib-note", "เลื่อนงาน" + (it.change.changes.find((c) => c.field === "date") ? "" : " วันใหม่ยังไม่ประกาศ")));
    const rows = it.change.changes.filter((c) => c.field !== "_eventStatus");
    if (rows.length) {
      const tb = el("table", "ib-cmp"), th = el("thead"), hr = el("tr");
      for (const h of ["ช่อง", "บนเว็บตอนนี้", "ข้อมูลใหม่"]) hr.append(el("th", "", h));
      th.append(hr); const body = el("tbody");
      for (const c of rows) { const tr = el("tr"); const a = el("th", "", FIELD[c.field] || c.field); a.scope = "row";
        const b = el("td", "", factText(c.field, c.now)); b.dataset.h = "บนเว็บตอนนี้:"; const n = el("td", "new", factText(c.field, c.scout)); n.dataset.h = "ข้อมูลใหม่:";
        tr.append(a, b, n); body.append(tr); }
      tb.append(th, body); card.append(tb);
    }
    for (const k of it.change.kept) card.append(el("p", "ib-note muted", (FIELD[k.field] || k.field) + ": แก้เองไว้แล้ว ระบบไม่ทับ"));
    if (live) card.append(el("p", "ib-warn", cancel && it.type !== "race" ? "กดแล้วนัดนี้ออกจากหน้าเว็บทันที" : "กดใช้แล้วหน้าเว็บเปลี่ยนทันที"));
    row.append(btn(cancel && it.type !== "race" ? "เอาออกจากเว็บ" : "ใช้ข้อมูลใหม่", "", function () { apply(card, it, cancel && it.type !== "race" ? "เอาออกจากเว็บแล้ว" : "ใช้ข้อมูลใหม่แล้ว"); }),
      btn("ข้ามไปก่อน", "secondary", () => skip(card, it)));
  } else {
    if (it.type === "race") {
      const c = it.content || {}, miss = [["startTime", "เวลาปล่อยตัว"], ["priceNote", "ค่าสมัคร"], ["registrationDeadline", "วันปิดรับสมัคร"]].filter(([k]) => !c[k]).map(([, t]) => t);
      if (miss.length) card.append(el("p", "ib-note muted", "ยังไม่รู้" + (miss.length > 1 ? miss.slice(0, -1).join(" ") + " และ" + miss.at(-1) : miss[0])));
      if (c.registrationStatus && c.registrationStatus !== "unknown") card.append(el("p", "ib-note", REG[c.registrationStatus]));
    }
    const checked = Date.parse(it.checkedAt || "");
    if (it.from !== "form" && Number.isFinite(checked) && now - checked > STALE_DAYS * 864e5) card.append(el("p", "ib-warn", "เช็กล่าสุดเกิน " + STALE_DAYS + " วันแล้ว เปิดหน้าต้นทางดูอีกครั้งก่อนแสดงบนเว็บ"));
    const edit = it.type === "race" ? btn("แก้ก่อน", "secondary", () => raceEditor(card, it, row)) : Object.assign(el("a", "btn secondary", "แก้ก่อน"), { href: "/admin/event-manager/?id=" + it.id });
    row.append(btn("แสดงบนเว็บ", "", () => publish(card, it)), edit, btn("ไม่ใช้", "secondary danger-text", () => confirmArchive(card, it, row)));
  }
  card.append(row, sourceLine(it));
  return card;
}

/** Changes to things already on the website first (they affect what people see now), then the rest by date. */
export const order = (list) => [...list].sort((a, b) => (a.held ? 1 : 0) - (b.held ? 1 : 0) || (b.change && b.status === "published" ? 1 : 0) - (a.change && a.status === "published" ? 1 : 0) || String(a.date).localeCompare(String(b.date)));
export function summaryText(list) {
  const live = list.filter((x) => x.change && x.status === "published").length, held = list.filter((x) => x.held).length, arts = list.filter((x) => x.type === "article").length, fresh = list.length - live - held - arts;
  if (!list.length) return "";
  return [live && live + " งานบนเว็บมีข้อมูลใหม่", fresh && fresh + " งานใหม่รอตรวจ", arts && arts + " บทความรอตรวจ", held && held + " รายการพักไว้เพราะข้อมูลไม่ตรงกัน"].filter(Boolean).join(" และ ");
}

function chips() {
  const box = $("chips"), n = (k) => k === "all" ? items.length : items.filter((x) => kindOf(x) === k).length;
  box.replaceChildren(...[["all", "ทั้งหมด"], ["race", "งานแข่ง"], ["run", "นัดวิ่ง"], ["article", "บทความ"]].map(([k, t]) => {
    const b = btn(t + " " + n(k), "ib-chip", () => { filter = k; render(); });
    b.setAttribute("aria-pressed", String(filter === k));
    return b; }));
}

let solo = null; // a race opened with ?race=<id> from นัดวิ่ง
function render() {
  chips();
  const shown = order(filter === "all" ? items : items.filter((x) => kindOf(x) === filter));
  $("total").hidden = !items.length; $("total").textContent = items.length;
  const badge = document.querySelector("[data-inbox-count]"); if (badge) { badge.hidden = !items.length; badge.textContent = items.length; }
  $("summary").textContent = summaryText(shown); $("summary").hidden = !shown.length;
  const inList = solo && items.some((x) => x.id === solo.id);
  $("solo").hidden = !solo || inList; if (solo && !inList) $("solo-list").replaceChildren(cardFor(solo));
  $("list").replaceChildren(...shown.map((it) => cardFor(it)));
  $("empty").hidden = !!shown.length;
  $("empty").textContent = items.length ? "ไม่มี" + (filter === "race" ? "งานแข่ง" : filter === "article" ? "บทความ" : "นัดวิ่ง") + "รอตรวจ" : "ไม่มีอะไรรอตรวจ";
  renderManaged();
}

async function load() {
  try {
    items = (await api(BASE + "/inbox")).items || [];
    loadManaged();
    const want = Number(new URLSearchParams(location.search).get("race"));
    if (want && !items.some((x) => x.id === want)) {
      const ev = (await api(BASE + "/" + want)).event;
      if (ev?.content?.type === "race") { const { scout, ...content } = ev.content;
        solo = { id: ev.id, slug: ev.slug, status: ev.status, type: "race", title: ev.content.title, date: ev.content.date, from: scout ? "scout" : "owner", change: null,
          checkedAt: scout?.checkedAt || null, evidence: scout?.evidence || [{ url: ev.content.registrationUrl, sourceType: "official-registration" }], content, hasPoster: ev.hasPoster, standalone: true }; }
    }
    render();
    if (solo) { const c = $("solo-list").querySelector(".ib-card"); if (c) { c.scrollIntoView({ block: "start" }); c.querySelector("button")?.focus(); } }
    else if (want) { const c = document.querySelector('.ib-card[data-id="' + want + '"]'); if (c) c.scrollIntoView({ block: "start" }); }
  }
  catch (e) { $("summary").textContent = ""; notice(msg, e.userMessage || errText(e), true); }
}

// ---- file import (fallback when the daily send can't run): look first, then import ----
let pending = null;
const STATUS_TEXT = { created: "เข้ากล่องรอตรวจ", changed: "มีข้อมูลใหม่", unchanged: "ไม่เปลี่ยน", held: "พักไว้", rejected: "ไม่รับ" };
export function fileSummary(res) {
  const by = (s) => res.results.filter((r) => r.status === s).length;
  return ["created", "changed", "unchanged", "held", "rejected"].filter((s) => by(s)).map((s) => STATUS_TEXT[s] + " " + by(s)).join(" · ") || "ไฟล์นี้ไม่มีรายการ";
}
async function look(file) {
  notice(msg, "");
  if (file.size > 512 * 1024) { notice(msg, "ไฟล์ใหญ่เกิน 512 KB", true); return; }
  let body; try { body = JSON.parse(await file.text()); } catch { notice(msg, "ไฟล์นี้ไม่ใช่ JSON", true); return; }
  try {
    const res = await api(BASE + "/import?dry=1", { method: "POST", body });
    pending = body; $("file-box").hidden = false;
    $("file-sum").textContent = file.name + ": " + fileSummary(res);
    $("file-list").replaceChildren(...res.results.filter((r) => r.status !== "unchanged").slice(0, 30).map((r) => el("li", "", r.id + ": " + STATUS_TEXT[r.status] + (r.message ? " (" + r.message + ")" : ""))));
    $("file-go").disabled = !res.results.some((r) => r.status === "created" || r.status === "changed");
    $("file-box").scrollIntoView({ block: "nearest" }); $("file-go").focus();
  } catch (e) { notice(msg, e.userMessage || errText(e), true); }
}
$("file-open").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", () => { const f = $("file").files[0]; $("file").value = ""; if (f) look(f); });
$("file-cancel").addEventListener("click", () => { pending = null; $("file-box").hidden = true; $("file-open").focus(); });
$("file-go").addEventListener("click", async () => {
  if (!pending) return; $("file-go").disabled = true;
  try { const res = await api(BASE + "/import", { method: "POST", body: pending }); pending = null; $("file-box").hidden = true; notice(msg, "นำเข้าแล้ว: " + fileSummary(res)); await load(); }
  catch (e) { $("file-go").disabled = false; notice(msg, e.userMessage || errText(e), true); }
});
load();
