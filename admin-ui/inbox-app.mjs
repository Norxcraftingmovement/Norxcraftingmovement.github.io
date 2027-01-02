// [Claude] 30 Dec 2026. The review inbox (/admin/inbox/), layout approved by แมน on 30 Dec 2026 ("ผ่าน").
// Everything that came in by itself waits here: new races and club runs from the daily intake, runs sent from the public
// form, and news about items already on the website. Nothing goes on the website until the owner presses a button.
import { $, api, notice, el, errText } from "./common.mjs";
import { articleEditor } from "./journal-edit.mjs";
import { cropper, applyCrop, cropFromCover, shareJpeg } from "./cover-crop.mjs";
import { setJournalCount, loadJournalCounts } from "./journal-counts.mjs";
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
// 1 Jan 2027 (แมน "แยก ควรแยก" 18:39): /admin/inbox/articles/ runs this same module for the articles already decided on;
// รอตรวจ keeps only what waits for a decision, with a link across when the บทความ chip is on.
const ARTS_PAGE = document.body?.dataset.page === "articles";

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
  catch (e) { for (const b of card.querySelectorAll("button")) b.disabled = false; notice(msg, e.userMessage || errText(e), true); if (e.code === "STALE") load(); }
}
const publish = (card, it) => act(card, it, () => api(BASE + "/" + it.id + "/status", { method: "POST", body: { status: "published", rev: it.rev } }), "แสดงบนเว็บแล้ว");
const archive = (card, it) => act(card, it, () => api(BASE + "/" + it.id + "/status", { method: "POST", body: { status: "archived", rev: it.rev } }), "ไม่ใช้งานนี้แล้ว");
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
export const CATEGORY = { training: "เทคนิคและการซ้อม", gear: "อุปกรณ์", problems: "ปัญหาที่พบบ่อย", news: "ข่าววงการวิ่ง", routes: "เส้นทาง", knowledge: "ความรู้เรื่องวิ่ง" };
const catName = (a) => a?.contentType === "safety" ? "ความปลอดภัย" : CATEGORY[a?.category] || "บทความ";
const dayText = (d) => dateText(d).replace(/^\S+ /, "");
const moveArticle = (card, it, move, done, body) => act(card, it, async () => { await api(JBASE + "/" + encodeURIComponent(it.articleId) + "/" + move, { method: "POST", body: { ...(body || {}), revision: it.revision } }); loadManaged(); }, done);
/** The whole article as the website will show it, text only (the owner reads it before deciding). */
export function articleBody(a) {
  const box = el("div", "ib-art");
  if (a.summary) box.append(el("p", "ib-art-lead", a.summary));
  // 1 Jan 2027: an article with no สรุปสั้น or NORX Notes shows neither box, as on the website.
  if (a.takeaways?.length) { const tk = el("div", "ib-art-sum"); tk.append(el("p", "ib-art-lab", "สรุปสั้น")); const ul = el("ul"); for (const t of a.takeaways) ul.append(el("li", "", t)); tk.append(ul); box.append(tk); }
  (a.sections || []).forEach((sec, i) => {
    box.append(el("p", "ib-art-num", String(i + 1).padStart(2, "0")), el("h3", "ib-art-h", sec.heading));
    for (const para of String(sec.body).split(/\n{2,}/)) box.append(el("p", "ib-art-p", para));
  });
  if (a.norxNote) { const nn = el("div", "ib-art-norx"); nn.append(el("p", "ib-art-lab", "NORX Notes"), el("p", "", a.norxNote)); box.append(nn); }
  const src = el("div", "ib-art-src"); src.append(el("p", "ib-art-lab", "แหล่งที่มา"));
  const sl = el("ul"); for (const x of a.sources || []) { const li = el("li"), l = el("a", "", x.name); l.href = x.url; l.target = "_blank"; l.rel = "noopener noreferrer"; li.append(l); if (x.note) li.append(" · " + x.note); sl.append(li); }
  src.append(sl, el("p", "muted small-note", "ตรวจแหล่งที่มาล่าสุด " + dayText(a.checkedAt))); box.append(src);
  if (a.meetPoint) box.append(el("p", "muted small-note", "ท้ายบทความจะมี \"วิ่งเสร็จแล้วไปไหนต่อ\" จากคลังร้านรอบจุดนัดพบ"));
  return box;
}
// An open editor survives a redraw of the lists (another card saved, published or closed): the same element is put back, so
// words not yet saved are never dropped (Codex #132 P2). Keyed by list ("d" inbox draft, "m" articles in the system) and id.
const openEditors = new Map();
function articleCard(it) {
  const kept = openEditors.get("d:" + it.articleId); if (kept) return kept;
  const a = it.article || {}, card = el("article", "ib-card art"); card.dataset.id = it.id;
  const tags = el("div", "ib-tags");
  tags.append(el("span", "ib-tag warn", it.feedback ? "ฉบับแก้" : "บทความใหม่"), el("span", "ib-tag", catName(a)));
  const head = el("div"); head.append(el("h2", "ib-title", a.title || it.title), el("p", "ib-meta", a.teaser || ""));
  card.append(tags, head);
  card.append(coverBlock(it, () => { load(); loadManaged(); }));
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
  // [Claude] 1 Jan 2027: the owner edits the text himself ("เริ่มทำ" 16:58); the editor takes the card's place until saved or closed.
  const edit = () => { openEditors.set("d:" + it.articleId, card); card.replaceChildren(articleEditor(it, { live: false, render: articleBody,
    onSaved: () => { openEditors.delete("d:" + it.articleId); notice(msg, "บันทึกร่างแล้ว ยังไม่ขึ้นเว็บ: " + (it.title || "")); load(); loadManaged(); },
    onClose: () => { openEditors.delete("d:" + it.articleId); render(); } })); };
  row.append(btn("แสดงบนเว็บ", "", () => moveArticle(card, it, "publish", "แสดงบนเว็บแล้ว")), btn("แก้เอง", "secondary", () => { edit(); card.querySelector("input")?.focus(); }),
    btn("แก้ก่อน", "secondary", ask), btn("ไม่ใช้", "secondary danger-text", no));
  card.append(read, full, row, el("p", "ib-src", "\"แก้เอง\" แก้ข้อความในหลังบ้านได้เลย \"แก้ก่อน\" ส่งความเห็นกลับให้นักเขียนแก้ในรอบถัดไป"));
  return card;
}
// ---- the owner's cover editor (1 Jan 2027, mockup "ผ่าน" 11:09) ----
// Two ways: a Commons page link (the system checks its rights; credit comes from Commons) or NORX's own photo (ticked as allowed).
// The website shows covers at 16:9. 1 Jan 2027 17:43 (แมน "ทำมาเลย"): the owner drags and zooms the photo in that frame
// (cover-crop.mjs) instead of picking top, middle or bottom, and sees the Journal card and the share picture at once.
const coverSrc = (it) => JBASE + "/" + encodeURIComponent(it.articleId) + "/cover?v=" + encodeURIComponent(it.revision || "");
export const coverCaption = (c) => (c.source === "norx" ? "ภาพ: " + (c.credit || "NORX : Crafting Movement") : "ภาพ: " + c.author + " · " + c.license + " (Wikimedia Commons)");
function coverBlock(it, reload, live = false) {
  const box = el("div", "ib-coverbox"), c = it.cover || {};
  const show = () => {
    box.replaceChildren();
    if (c.ok) {
      const fig = el("figure", "ib-cover"), frame = el("div", "ib-cover-frame"), img = el("img"); img.src = coverSrc(it); img.alt = c.alt || ""; img.loading = "lazy";
      applyCrop(img, cropFromCover(c)); frame.append(img);
      fig.append(frame, el("figcaption", "muted small-note", coverCaption(c))); box.append(fig);
    } else box.append(el("p", "ib-warn", "ยังไม่มีภาพปก บทความจะขึ้นเป็นกล่องดำชื่อหมวด" + (c.why ? " (" + c.why + ")" : "")));
    const row = el("div", "ib-acts");
    row.append(btn(c.ok ? "เปลี่ยนภาพปก" : "ใส่ภาพปก", "secondary", () => { box.replaceChildren(coverEditor(it, reload, show)); box.querySelector("button[aria-pressed=true]")?.focus(); }));
    if (c.ok) row.append(btn("เอาภาพออก", "secondary danger-text", () => {
      row.replaceChildren(el("p", "ib-note", "เอาภาพปกออกใช่ไหม บทความจะขึ้นเป็นกล่องดำชื่อหมวด" + (live ? " หน้าเว็บเปลี่ยนทันที" : "")),
        btn("เอาออก", "danger", () => saveCover(box, it, { source: "remove" }, reload, "เอาภาพปกออกแล้ว")), btn("ยกเลิก", "secondary", show));
      row.querySelector("button").focus(); }));
    box.append(row);
    if (live) box.append(el("p", "ib-src", "เปลี่ยนภาพของบทความที่ขึ้นเว็บแล้ว หน้าเว็บเปลี่ยนตามทันทีที่กดบันทึก"));
  };
  show();
  return box;
}
const postImage = async (url, blob) => {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": blob.type }, body: blob, credentials: "same-origin" });
  const d = await r.json().catch(() => null);
  if (!r.ok || !d?.ok) { const err = new Error(d?.error || "HTTP_" + r.status); err.userMessage = d?.message; throw err; }
  return d;
};
// share = { src, crop }: after the cover is saved, the 1200x630 picture for Facebook and LINE is drawn here from the same photo and
// sent with the new revision. If that step fails the cover is still saved; the website then shares the whole photo as before.
async function saveCover(box, it, body, reload, done, file, share) {
  for (const b of box.querySelectorAll("button,input")) b.disabled = true;
  box.setAttribute("aria-busy", "true");
  const base = JBASE + "/" + encodeURIComponent(it.articleId);
  let d;
  try {
    if (file) {
      const cr = body.crop || {};
      const q = new URLSearchParams({ ok: "1", credit: body.credit || "", alt: body.alt || "", crop: [cr.x ?? 0.5, cr.y ?? 0.5, cr.z ?? 1].join(","), revision: it.revision });
      d = await postImage(base + "/cover/photo?" + q, file);
    } else d = await api(base + "/cover", { method: "POST", body: { ...body, revision: it.revision } });
  } catch (e) { box.removeAttribute("aria-busy"); for (const b of box.querySelectorAll("button,input")) b.disabled = false; notice(msg, e.userMessage || errText(e), true); return; }
  let extra = "";
  if (share?.src && d?.cover?.ok) {
    try { await postImage(base + "/cover/share?" + new URLSearchParams({ revision: d.revision }), await shareJpeg(share.src, share.crop)); }
    catch { extra = " แต่ภาพตอนแชร์ยังเป็นภาพเต็ม กดเปลี่ยนภาพปกแล้วบันทึกอีกครั้งได้"; }
  }
  box.removeAttribute("aria-busy");
  notice(msg, done + ": " + (it.article?.title || it.title) + extra, !!extra); reload();
}
// Phones take 5–12 MB photos: shrink on the device to 1600px JPEG (also drops the location the camera wrote into the file).
async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.85));
    if (!blob) throw new Error("shrink");
    return { blob, w: c.width, h: c.height };
  } finally { URL.revokeObjectURL(url); }
}
let editorSeq = 0;
function coverEditor(it, reload, cancel) {
  const c = it.cover || {}, n = ++editorSeq, wrap = el("div", "ib-cv");
  const st = { tab: c.ok && c.source === "norx" ? "norx" : "commons", crop: cropFromCover(c), src: "", checked: null, checkedLink: "", photo: null, photoUrl: "", shape: "", pick: 0, preparing: false };
  const keepCommons = c.ok && c.source !== "norx", keepNorx = c.ok && c.source === "norx";
  wrap.append(el("h3", "ib-cv-h", c.ok ? "เปลี่ยนภาพปก" : "ใส่ภาพปก"));
  const seg = el("div", "ib-seg"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "ที่มาของรูป");
  const tabN = btn("รูปของ NORX", "", () => pick("norx")), tabC = btn("จาก Wikimedia Commons", "", () => pick("commons")); seg.append(tabN, tabC);
  // Commons
  const pc = el("div", "ib-cv-pane"), li = el("input"); li.type = "url"; li.id = "cv-link-" + n; li.inputMode = "url"; li.autocomplete = "off"; li.placeholder = "https://commons.wikimedia.org/wiki/File:...";
  const ll = el("label", "f", "ลิงก์หน้ารูปใน Commons"); ll.htmlFor = li.id;
  const result = el("div", "ib-cv-res"); result.setAttribute("aria-live", "polite");
  const check = btn("ตรวจรูปนี้", "secondary", async () => {
    const link = li.value.trim(); if (!link) { li.focus(); return; }
    check.disabled = true; li.readOnly = true; check.textContent = "กำลังตรวจ…"; result.replaceChildren();
    try {
      const d = await api(JBASE + "/" + encodeURIComponent(it.articleId) + "/cover/check", { method: "POST", body: { link } });
      // The answer counts only for the link still in the box (Codex #125 P2).
      if (li.value.trim() !== link) throw Object.assign(new Error("changed"), { userMessage: "ลิงก์เปลี่ยนระหว่างตรวจ กดตรวจรูปนี้อีกครั้ง" });
      st.checked = d; st.checkedLink = link; st.shape = "";
      result.replaceChildren(Object.assign(el("div", "ib-ok"), { textContent: "" }));
      const okBox = result.firstChild; okBox.append(el("strong", "", "ใช้ได้"), " · " + d.license + " · ภาพ: " + d.author);
      result.append(el("p", "ib-hint", "เครดิตขึ้นใต้ภาพตามนี้ แก้ไม่ได้ เพราะต้องตรงกับที่เจ้าของรูปกำหนด"));
    } catch (e) { st.checked = null; st.badLink = link; const bad = el("div", "ib-bad"); bad.setAttribute("role", "alert"); bad.append(el("strong", "", "ใช้ไม่ได้"), " · " + (e.userMessage || errText(e))); result.replaceChildren(bad); }
    check.disabled = false; li.readOnly = false; check.textContent = "ตรวจรูปนี้"; update();
  });
  li.addEventListener("input", () => { if (st.checked && li.value.trim() !== st.checkedLink) { st.checked = null; result.replaceChildren(); } update(); });
  pc.append(ll, li, el("p", "ib-hint", "เปิดรูปใน commons.wikimedia.org แล้วคัดลอกลิงก์จากแถบที่อยู่มาวาง" + (keepCommons ? " ถ้าไม่วางลิงก์ใหม่ จะใช้รูปเดิม" : "")), check, result);
  // NORX
  const pn = el("div", "ib-cv-pane"), file = el("input"); file.type = "file"; file.accept = "image/jpeg,image/png,image/webp"; file.hidden = true; file.id = "cv-file-" + n;
  const chosen = el("p", "ib-hint");
  const choose = btn("เลือกรูป", "secondary", () => file.click());
  file.addEventListener("change", async () => {
    const f = file.files[0]; file.value = ""; if (!f) return;
    // Save waits until the newest photo is ready; an older pick that finishes later is dropped (Codex #125 P2).
    const mine = ++st.pick; st.preparing = true; chosen.textContent = "กำลังเตรียมรูป…"; update();
    let r = null; try { r = await shrinkPhoto(f); } catch { r = null; }
    if (mine !== st.pick) return;
    st.preparing = false;
    if (r) { if (st.photoUrl) URL.revokeObjectURL(st.photoUrl); st.photo = r.blob; st.photoUrl = URL.createObjectURL(r.blob); st.shape = r.w >= r.h * 1.6 ? "" : r.w >= r.h ? "wide" : "tall"; chosen.textContent = "เลือกรูปแล้ว: " + f.name; }
    else { st.photo = null; chosen.textContent = "เปิดรูปนี้ไม่ได้ ลองรูป JPG หรือ PNG"; }
    update();
  });
  const cr = el("input"); cr.id = "cv-credit-" + n; cr.maxLength = 80; cr.value = keepNorx ? c.credit || "" : "NORX : Crafting Movement";
  const cl = el("label", "f", "เครดิตรูป"); cl.htmlFor = cr.id;
  const tick = el("input"); tick.type = "checkbox"; tick.id = "cv-ok-" + n; const tl = el("label", "ib-chk"); tl.htmlFor = tick.id; tl.append(tick, el("span", "", "NORX ถ่ายเอง หรือเจ้าของรูปอนุญาตให้ NORX ใช้แล้ว"));
  const tickHint = el("p", "ib-hint", "ต้องติ๊กก่อนถึงจะบันทึกรูปได้");
  tick.addEventListener("change", update); cr.addEventListener("input", update);
  pn.append(choose, file, chosen, el("p", "ib-hint", "JPG PNG หรือ WebP รูปจากมือถือใช้ได้เลย ระบบย่อรูปให้เอง รูปแนวนอนดูดีที่สุด"), cl, cr, el("p", "ib-hint", "ขึ้นใต้ภาพว่า \"ภาพ: ...\" ถ้าเพื่อนถ่ายให้ ใส่ชื่อเพื่อนได้"), tl, tickHint);
  // crop: drag and zoom in the 16:9 frame; the Journal card and the share picture follow at once
  const fl = el("p", "f", "ภาพในกรอบ"), focusHint = el("p", "ib-hint");
  const cropBox = el("div", "ib-crop"), pvEmpty = el("p", "ib-hint", "ตรวจรูปหรือเลือกรูปก่อน แล้วจะเลื่อนและซูมภาพได้ตรงนี้");
  const pvs = [["ib-pv-f pv-card", "การ์ดในหน้า Journal"], ["ib-pv-f pv-share", "ภาพตอนแชร์ลง Facebook และ LINE"]].map(([cls, cap]) => {
    const f = el("figure", cls), frame = el("div", "ib-pv-frame"), im = el("img"); im.alt = ""; frame.append(im);
    f.append(frame, el("figcaption", "ib-hint", cap)); return { f, im };
  });
  const crop = cropper({ onChange: (v) => { st.crop = v; for (const p of pvs) applyCrop(p.im, v); } });
  const frameCap = el("p", "ib-hint ib-crop-cap", "หัวบทความบนเว็บ ใช้กรอบนี้ทั้งมือถือและคอม");
  const pv = el("div", "ib-pv"); pv.append(...pvs.map((p) => p.f));
  cropBox.append(crop.el, frameCap, pv);
  const al = el("label", "f", "คำอธิบายภาพ (สำหรับคนที่มองไม่เห็นภาพ)"), alt = el("input"); alt.id = "cv-alt-" + n; alt.maxLength = 200; alt.value = c.alt || ""; al.htmlFor = alt.id;
  const err = el("p", "ib-warn"); err.hidden = true; err.setAttribute("role", "alert");
  const save = btn("บันทึกภาพปก", "", () => {
    if (st.preparing) return;
    const common = { alt: alt.value.trim(), crop: crop.get() }, share = st.src ? { src: st.src, crop: common.crop } : null;
    if (st.tab === "commons") {
      if (st.checked) return saveCover(wrap, it, { source: "commons", link: st.checkedLink, ...common }, reload, "บันทึกภาพปกแล้ว", null, share);
      if (keepCommons && !li.value.trim()) return saveCover(wrap, it, { source: "keep", ...common }, reload, "บันทึกภาพปกแล้ว", null, share);
      err.hidden = false; err.textContent = !li.value.trim() ? "วางลิงก์หน้ารูปก่อน" : st.badLink === li.value.trim() ? "รูปนี้ใช้ไม่ได้ ลองรูปอื่น" : "กดตรวจรูปนี้ก่อน"; return;
    }
    if (st.photo) { if (!tick.checked) { err.hidden = false; err.textContent = "ติ๊กก่อนว่า NORX ถ่ายเอง หรือเจ้าของรูปอนุญาตให้ใช้แล้ว"; tick.focus(); return; }
      return saveCover(wrap, it, { credit: cr.value.trim(), ...common }, reload, "บันทึกภาพปกแล้ว", st.photo, share); }
    if (keepNorx) return saveCover(wrap, it, { source: "keep", credit: cr.value.trim(), ...common }, reload, "บันทึกภาพปกแล้ว", null, share);
    err.hidden = false; err.textContent = "เลือกรูปก่อน";
  });
  const acts = el("div", "ib-acts"); acts.append(save, btn("ยกเลิก", "secondary", () => { if (st.photoUrl) URL.revokeObjectURL(st.photoUrl); cancel(); }));
  wrap.append(seg, pc, pn, fl, focusHint, pvEmpty, cropBox, al, alt, err, acts);
  function pick(t) { st.tab = t; err.hidden = true; update(); (t === "commons" ? li : choose).focus(); }
  function update() {
    tabN.setAttribute("aria-pressed", String(st.tab === "norx")); tabC.setAttribute("aria-pressed", String(st.tab === "commons"));
    pc.hidden = st.tab !== "commons"; pn.hidden = st.tab !== "norx";
    const saved = coverSrc(it);
    const src = st.tab === "commons" ? (st.checked ? st.checked.preview : keepCommons && !li.value.trim() ? saved : "")
      : st.photo ? st.photoUrl : keepNorx ? saved : "";
    // The saved photo starts from its saved crop; a new photo starts centred.
    if (src !== st.src) { crop.set(src, src === saved ? cropFromCover(c) : null); st.crop = crop.get(); st.src = src; }
    for (const p of pvs) { if (src && p.im.getAttribute("src") !== src) p.im.src = src; if (!src) p.im.removeAttribute("src"); applyCrop(p.im, st.crop); }
    pvEmpty.hidden = !!src; cropBox.hidden = !src;
    focusHint.textContent = st.shape === "tall" ? "รูปนี้เป็นแนวตั้ง บนเว็บจะตัดเป็นแนวนอน 16:9 ลากภาพให้ส่วนที่อยากให้เห็นอยู่ในกรอบ" : "";
    focusHint.hidden = !focusHint.textContent || !src;
    tickHint.hidden = !st.photo || tick.checked;
    save.disabled = st.preparing; choose.disabled = false;
    err.hidden = true;
  }
  update();
  return wrap;
}
/** Articles already decided on: on the website, taken off, or waiting for the writer's fix. */
let managed = [];
const M_STATE = { published: "บนเว็บ", hidden: "เอาออกแล้ว", returned: "รอนักเขียนแก้" };
function managedRow(x) {
  const kept = openEditors.get("m:" + x.articleId); if (kept) return kept;
  const li = el("li", "ib-mrow"), top = el("div", "ib-mtop");
  top.append(el("span", "ib-tag" + (x.status === "published" ? "" : " quiet"), M_STATE[x.status] || x.status), el("span", "ib-mtitle", x.title));
  const acts = el("div", "ib-acts");
  const move = async (m, done) => { for (const b of li.querySelectorAll("button")) b.disabled = true;
    try { await api(JBASE + "/" + encodeURIComponent(x.articleId) + "/" + m, { method: "POST", body: { revision: x.revision } }); notice(msg, done + ": " + x.title); await loadManaged(); }
    catch (e) { for (const b of li.querySelectorAll("button")) b.disabled = false; notice(msg, e.userMessage || errText(e), true); } };
  if (x.status === "published" || x.status === "hidden") li.append(coverBlock(x, () => loadManaged(), true));
  // [Claude] 1 Jan 2027: edit the text of an article in the system; a published one changes on the website after the confirm.
  const live = x.status === "published";
  acts.append(btn("แก้บทความ", "secondary", () => { openEditors.set("m:" + x.articleId, li); li.replaceChildren(articleEditor(x, { live, render: articleBody,
    onSaved: () => { openEditors.delete("m:" + x.articleId); notice(msg, (live ? "บันทึกแล้ว เว็บเปลี่ยนเป็นฉบับใหม่แล้ว: " : "บันทึกแล้ว: ") + x.title); loadManaged(); },
    onClose: () => { openEditors.delete("m:" + x.articleId); renderManaged(); } })); li.querySelector("input")?.focus(); }));
  if (x.status === "published") {
    acts.append(Object.assign(el("a", "btn secondary", "เปิดหน้าเว็บ"), { href: "/journal/" + x.slug + "/", target: "_blank", rel: "noopener" }),
      btn("เอาออกจากเว็บ", "secondary danger-text", () => { acts.replaceChildren(el("p", "ib-note", "เอาบทความนี้ออกจากเว็บใช่ไหม ขึ้นใหม่ได้ภายหลัง"),
        btn("เอาออก", "danger", () => move("hide", "เอาออกจากเว็บแล้ว")), btn("ยกเลิก", "secondary", () => renderManaged())); acts.querySelector("button").focus(); }));
  } else if (x.status === "hidden") acts.append(btn("ขึ้นเว็บอีกครั้ง", "secondary", () => move("show", "ขึ้นเว็บอีกครั้งแล้ว")));
  else if (x.feedback) li.append(el("p", "ib-note muted", "ที่ขอให้แก้: " + x.feedback));
  li.prepend(top); if (acts.childElementCount) li.append(acts);
  return li;
}
const M_FILTERS = [["all", "ทั้งหมด"], ["published", "บนเว็บ"], ["hidden", "เอาออกแล้ว"], ["returned", "รอนักเขียนแก้"]];
let mfilter = "all", mloaded = false, mfailed = false, mAt = 0;
function renderManaged() {
  if (!ARTS_PAGE) { const l = $("arts-link"); if (l) l.hidden = filter !== "article"; return; }
  const n = (k) => (k === "all" ? managed.length : managed.filter((x) => x.status === k).length);
  if (mfilter !== "all" && !n(mfilter)) mfilter = "all";
  $("arts-chips").replaceChildren(...M_FILTERS.filter(([k]) => k === "all" || n(k)).map(([k, t]) => {
    const b = btn(t + " " + n(k), "ib-chip", () => { mfilter = k; renderManaged(); }); b.setAttribute("aria-pressed", String(mfilter === k)); return b; }));
  $("arts-chips").hidden = M_FILTERS.filter(([k]) => k !== "all" && n(k)).length < 2; // one kind only: nothing to pick
  // 1 Jan 2027 (แมน "เพิ่มจำนวนด้วย"): how many articles there are, at the top, when the status chips (which carry the same
  // numbers) are not showing, as when every article is on the website.
  const tot = $("arts-total"); if (tot) { tot.hidden = !mloaded || !managed.length || !$("arts-chips").hidden;
    tot.textContent = ["บนเว็บ " + n("published") + " เรื่อง", ...M_FILTERS.slice(2).filter(([k]) => n(k)).map(([k, t]) => t + " " + n(k))].join(" · "); }
  if (mloaded) setJournalCount("live", n("published"));
  const shown = mfilter === "all" ? managed : managed.filter((x) => x.status === mfilter);
  // Codex audit #06: a list that could not be read is not an empty list. Before the first good read it says so with a retry,
  // and the count beside บทความ is left alone instead of turning into 0.
  const empty = $("arts-empty");
  if (mfailed && !mloaded) {
    const retry = btn("ลองอีกครั้ง", "secondary", () => { empty.textContent = "กำลังโหลด…"; loadManaged(); });
    empty.replaceChildren(document.createTextNode("โหลดรายการบทความไม่ได้ ยังไม่รู้ว่ามีกี่เรื่องบนเว็บ "), retry); empty.hidden = false;
  } else { empty.textContent = "ยังไม่มีบทความบนเว็บ"; empty.hidden = !mloaded || !!shown.length; }
  $("arts-list").replaceChildren(...shown.map(managedRow));
}
async function loadManaged() {
  if (!ARTS_PAGE) return;
  try { managed = (await api(JBASE)).articles || []; mloaded = true; mfailed = false; mAt = Date.now(); }
  catch (e) {
    mfailed = true;
    const when = mAt ? " ยังแสดงรายการเมื่อ " + new Date(mAt).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" }) + " น." : "";
    notice(msg, "โหลดรายการบทความล่าสุดไม่ได้ (" + (e.userMessage || errText(e)) + ")" + when, true);
  }
  renderManaged(); loadJournalCounts(["inbox", "ideas"]);
}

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
  // 1 Jan 2027 (แมน "ทำไมมีศูนย์"): a kind with nothing waiting shows no chip, and with nothing at all there are no chips.
  // The kind the page was opened on stays, so "ไม่มีบทความรอตรวจ" still says which kind is empty.
  box.hidden = !items.length;
  box.replaceChildren(...[["all", "ทั้งหมด"], ["race", "งานแข่ง"], ["run", "นัดวิ่ง"], ["article", "บทความ"]].filter(([k]) => k === "all" || n(k) || filter === k).map(([k, t]) => {
    // Codex audit #19: the chip goes into the address too, so a reload or a copied link opens on the same kind.
    const b = btn(t + " " + n(k), "ib-chip", () => { filter = k; const u = new URL(location.href); if (k === "all") u.searchParams.delete("type"); else u.searchParams.set("type", k); history.replaceState(null, "", u); render(); });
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
    if (!ARTS_PAGE) loadJournalCounts(["live", "ideas"]); // the links under บทความ; re-read after each action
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
if (!ARTS_PAGE) {
$("file-open").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", () => { const f = $("file").files[0]; $("file").value = ""; if (f) look(f); });
$("file-cancel").addEventListener("click", () => { pending = null; $("file-box").hidden = true; $("file-open").focus(); });
$("file-go").addEventListener("click", async () => {
  if (!pending) return; $("file-go").disabled = true;
  try { const res = await api(BASE + "/import", { method: "POST", body: pending }); pending = null; $("file-box").hidden = true; notice(msg, "นำเข้าแล้ว: " + fileSummary(res)); await load(); }
  catch (e) { $("file-go").disabled = false; notice(msg, e.userMessage || errText(e), true); }
});
}
// Old links to the list (รอตรวจ?type=article#arts, before 1 Jan 2027) go to the new page.
if (!ARTS_PAGE && location.hash === "#arts") location.replace("/admin/inbox/articles/");
else if (ARTS_PAGE) loadManaged(); else load();
