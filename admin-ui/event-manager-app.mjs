import { $, api, notice, el, errText } from "./common.mjs";
import { communityCard } from "./community-card.mjs";
const BASE = "/api/admin/event-manager";
const SITE = document.body.dataset.site || "https://norxcraftingmovement.com";
// Things to bring (แมน, 18 Dec 2026). Same keys and labels as BRING_ITEMS in src/event-catalog.mjs; a test checks they match.
export const BRING = [["water", "เป้น้ำหรือขวดน้ำ"], ["electrolyte", "เกลือแร่"], ["food", "อาหารหรือเจล"], ["medicine", "ยาประจำตัว"],
  ["firstaid", "ชุดปฐมพยาบาล"], ["headlamp", "ไฟฉายคาดหัว"], ["jacket", "เสื้อกันลมหรือกันฝน"], ["powerbank", "โทรศัพท์และแบตสำรอง"]];
const TEXT = ["title", "subtitle", "date", "meetTime", "startTime", "route", "place", "area", "mapUrl", "chatUrl", "feeNote", "cutoff", "fit", "description", "bring", "partner", "gift", "hashtag", "meetPoint", "nearbyNote", "routeSlug"];
const NUM = ["distanceKm", "elevationM", "fee"];
const REG_COLS = ["หมายเลขการสมัคร", "ชื่อ", "ชื่อเล่น", "อายุ", "ประสบการณ์", "ใช้รูปได้"];
// Two kinds of meetup (แมน, 18 Dec 2026): a full event, or a practice run with a short sign-up and no fee or partner.
const isPractice = (c) => c?.type === "practice";
// A third kind (แมน picked layout A, 21 Dec 2026, Jira KAN-20): a run another Chiang Rai group organises. Only the facts
// in the organiser's post, with a link to it. No sign-up, poster, check-in or NORX page, so those boxes are hidden.
const isOther = (c) => c?.type === "other";
const OTHER = { sourceUrl: "o-sourceUrl", organizer: "o-organizer", organizerUrl: "o-organizerUrl", endTime: "o-endTime", distanceKm: "o-distanceKm", fee: "o-fee",
  place: "o-place", area: "o-area", joinHow: "o-joinHow", note: "o-note" };
const typeNow = () => document.querySelector("input[name=type]:checked").value;
const WORD = (p) => (p ? { reg: "ลงชื่อ", open: "เปิดลงชื่อ", close: "ปิดลงชื่อ", who: "คนลงชื่อ", ref: "หมายเลขลงชื่อ", none: "ยังไม่มีคนลงชื่อ" }
  : { reg: "รับสมัคร", open: "เปิดรับสมัคร", close: "ปิดรับสมัคร", who: "คนสมัคร", ref: "หมายเลขการสมัคร", none: "ยังไม่มีคนสมัคร" });
// Show only the boxes this kind of meetup uses, and its words.
function applyType() {
  const o = typeNow() === "other";
  $("other-box").hidden = !o;
  for (const f of document.querySelectorAll("#form > fieldset, #form > details")) if (f !== $("other-box") && f !== $("form").firstElementChild) f.hidden = o;
  // A Community Run may have a poster too (แมน approved the mockup 26 Dec 2026): it shows as a small picture beside the run
  // name on the Events page. The homepage picture stays for NORX runs only.
  $("cover-box").hidden = o; $("poster-box").hidden = false; $("more-pics").hidden = false;
  $("subtitle").hidden = o; document.querySelector("label[for=subtitle]").hidden = o;
  $("meetTime-wrap").hidden = o; $("endTime-wrap").hidden = !o; $("kind-unknown").hidden = !o;
  $("startTime-label").textContent = o ? "เวลาเริ่ม" : "ออกวิ่ง";
  document.querySelector("label[for=slug]").textContent = o ? "ชื่อเรียกในระบบ (อังกฤษ ตัวเลข ขีด) ไม่มีหน้าเว็บของ NORX" : "ชื่อลิงก์ของหน้า (อังกฤษ ตัวเลข ขีด)";
  if (!o && document.querySelector("input[name=kind]:checked").value === "") document.querySelector("input[name=kind][value=trail]").checked = true;
  if (o) { sourceUi(); return; } // sets the note for a club's post or a group-chat run
  const p = typeNow() === "practice", w = WORD(p);
  for (const id of ["fee-wrap", "feeNote-wrap", "partner-wrap"]) $(id).hidden = p;
  $("reg-legend").textContent = "การ" + w.reg;
  const sum = (id) => document.querySelector("#" + id + " > summary > span");
  sum("more-reg").firstChild.textContent = "การ" + w.reg + " ";
  $("cutoff-label").firstChild.textContent = w.close + "เมื่อ ";
  $("partner-legend").textContent = p ? "แฮชแท็ก" : "Partner";
  sum("more-partner").firstChild.textContent = p ? "แฮชแท็ก " : "Partner และแฮชแท็ก ";
  sum("more-partner").lastElementChild.textContent = p ? "" : "ของแจกตอนเช็กอิน";
  $("type-note").textContent = p ? "หน้านัดมีฟอร์มลงชื่อสั้น: ชื่อ เบอร์โทร ผู้ติดต่อฉุกเฉิน และติ๊กรับทราบว่าดูแลตัวเอง ไม่มีค่าสมัคร"
    : "หน้านัดมีฟอร์มสมัครเต็ม: อายุ ประสบการณ์ ผู้ติดต่อฉุกเฉิน และข้อตกลง 2 ข้อ";
  $("reg-word").textContent = w.reg; $("open").textContent = w.open; $("close").textContent = w.close;
}
// "ข้อมูลมาจาก" (26 Dec 2026): a club's post (link needed) or a run shared in a group chat (no link; button to NORX's page).
const sourceNow = () => document.querySelector("input[name=o-source]:checked")?.value === "chat" ? "chat" : "post";
function sourceUi() {
  const chat = sourceNow() === "chat";
  $("o-source-post").hidden = chat; $("o-source-chat").hidden = !chat;
  $("type-note").textContent = chat ? "การ์ดขึ้นในส่วน Local Run Clubs ของหน้า Events ปุ่มพาไปทักถามที่เพจ NORX ไม่ขึ้นหน้าแรก"
    : "การ์ดขึ้นในส่วน Local Run Clubs ของหน้า Events ปุ่มพาไปที่โพสต์ของคลับ ไม่ขึ้นหน้าแรก";
  ocPreview();
}
const DAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const FULL_MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
// The card as the Events page will show it, built from what is typed now (same words as events/event-view.mjs otherCard).
function ocPreview() {
  const box = $("o-preview"); if (!box || $("other-box").hidden) return;
  const v = (id) => $(id).value.trim(), chat = sourceNow() === "chat", org = v("o-organizer") || "ชื่อคลับ";
  const d = $("date").value, [y, m, day] = d ? d.split("-").map(Number) : [];
  const when = d ? DAYS[new Date(Date.UTC(y, m - 1, day)).getUTCDay()] + " " + day + " " + FULL_MONTHS[m - 1] + " " + y : "ยังไม่ใส่วันที่";
  const card = el("div", "em-oc-card");
  const head = el("div", "em-oc-head"), txt = el("div");
  txt.append(el("p", "em-oc-eyebrow", "COMMUNITY RUN · " + when), el("p", "em-oc-org", org), el("strong", "em-oc-title", v("title") || "ชื่อนัด"));
  head.append(txt);
  if (current?.hasPoster && isOther(current.content)) { const im = el("img", "em-oc-thumb"); im.alt = "โปสเตอร์"; im.src = BASE + "/" + current.id + "/poster?v=" + encodeURIComponent(current.updatedAt); head.append(im); }
  const facts = el("dl", "em-oc-facts");
  const time = v("startTime") ? v("startTime") + (v("o-endTime") ? "–" + v("o-endTime") : "") + " น." : "ไม่ระบุในประกาศ";
  for (const [k, val] of [["เวลา", time], ["ระยะ", v("o-distanceKm") ? v("o-distanceKm") + " กม." : "ไม่ระบุในประกาศ"], ["จุดนัดพบ", [v("o-place"), v("o-area")].filter(Boolean).join(" · ") || "ไม่ระบุในประกาศ"]])
    facts.append(el("dt", "", k), el("dd", "", val));
  const src = el("p", "em-oc-src", chat ? "ข้อมูลจาก " + org + " แจ้งผ่าน NORX" : "ข้อมูลจากโพสต์ของ " + org);
  const btn = el("span", "em-oc-btn", chat ? "ทักถามที่เพจ NORX" : "ดูรายละเอียดจาก " + org);
  card.append(head, facts, src, btn); box.replaceChildren(card);
}
const EXP = { regular: "วิ่งประจำ", some: "เคยวิ่งบ้าง", new: "มือใหม่" };
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const shortDate = (d) => { const [y, m, day] = d.split("-").map(Number); return day + " " + MONTHS[m - 1] + " " + y; };
let events = [], current = null, slugTouched = false, posterReady = true, dirty = false, afterDirty = false;
// Unsaved edits: ask before leaving the form, so a tap on the list or the back button doesn't lose them.
const LEAVE = "มีที่แก้ไขยังไม่ได้บันทึก ออกโดยไม่บันทึกไหม";
const mayLeave = () => !(dirty || afterDirty) || confirm(LEAVE);
window.addEventListener("beforeunload", (e) => { if (dirty || afterDirty) { e.preventDefault(); e.returnValue = ""; } });
const msg = (t, err) => notice($("notice"), t, err);
const fail = (e) => msg(e.userMessage || errText(e), true);

async function load(selectId, keepStatus = false) {
  try {
    const d = await api(BASE); events = d.events; posterReady = d.posterReady !== false;
    renderList();
    const pick = selectId && events.find((e) => e.id === selectId);
    if (pick) open(pick, undefined, null, keepStatus); // an id that is gone leaves the list showing, not an empty new form
  } catch (e) { $("count").textContent = ""; fail(e); }
}
// แมน 22 Dec 2026: a meetup whose day has ended (23:59:59 Thai time, the same rule as the website) moves to
// "นัดที่ผ่านไปแล้ว" and its sign-up tag says "จบแล้ว". Upcoming meetups and drafts first, soonest first.
const isPastDay = (d, now = Date.now()) => !!d && Date.parse(d + "T23:59:59+07:00") <= now;
function itemFor(ev) {
  const past = isPastDay(ev.content.date);
  const b = el("button"); b.type = "button"; if (current?.id === ev.id) b.setAttribute("aria-current", "true");
  const tags = el("span");
  tags.append(el("span", "em-tag " + ev.status, ev.status === "published" ? "บนเว็บ" : ev.status === "archived" ? "เก็บแล้ว" : "ร่าง"));
  const p = isPractice(ev.content), o = isOther(ev.content);
  if (isSent(ev)) tags.append(el("span", "em-tag sent", ev.content.submission.revision ? "แก้แล้ว รอตรวจใหม่" : ev.content.submission.review ? "รอคนส่งแก้" : "รอตรวจ"));
  if (ev.content?.submission?.cancelledAt) tags.append(el("span", "em-tag sent", "คนส่งยกเลิก"));
  if (p) tags.append(el("span", "em-tag practice", "Group Run"));
  if (o) tags.append(el("span", "em-tag club", "Community Run"));
  if (ev.content?.type === "race") tags.append(el("span", "em-tag club", "งานแข่ง"));
  if (ev.content?.scout) tags.append(el("span", "em-tag scout", "จาก Scout"));
  if (past) tags.append(el("span", "em-tag ended", "จบแล้ว"));
  else if (ev.registrationOpen) tags.append(el("span", "em-tag open", WORD(p).reg));
  b.append(tags, el("strong", "", ev.content.title), el("span", "em-meta", shortDate(ev.content.date) + " · " + (o ? ev.content.organizer : isMoveKids(ev) ? "รายชื่อคนสมัครเป็นไฟล์ดาวน์โหลด" : (p ? "ลงชื่อ " : "สมัคร ") + ev.registrations + (ev.capacity ? "/" + ev.capacity : "") + " คน")));
  if (ev.content?.type === "race") b.querySelector(".em-meta").textContent = shortDate(ev.content.date) + " · " + ([ev.content.place, ev.content.area].filter(Boolean).join(" ") || "Race Calendar");
  // A race (Race Calendar, 30 Dec 2026) is edited on its own card in รอตรวจ, which has its fields and its poster.
  b.onclick = () => { if (!mayLeave()) return; if (ev.content?.type === "race") location.href = "/admin/inbox/?race=" + ev.id; else open(ev); };
  const li = el("li"); li.append(b); return li;
}
// MOVE KIDS 2026 came before this system (own page, own 55 sign-ups, own check-in). แมน 22 Dec 2026 "เพิ่ม":
// one button adds it as a finished meetup, so it gets photos and a story too. Its sign-ups stay in the old system.
const MOVE_KIDS = "move-kids-2026";
const isMoveKids = (ev) => ev?.slug === MOVE_KIDS;
function moveKidsOffer() {
  const li = el("li", "em-legacy"), b = el("button", "secondary", "เพิ่ม MOVE KIDS");
  li.append(el("p", "", "MOVE KIDS (13 ธ.ค. 2026) ยังไม่อยู่ในรายการนี้"), b);
  b.type = "button";
  b.onclick = async () => {
    if (!mayLeave()) return;
    b.disabled = true; b.textContent = "กำลังเพิ่ม…";
    try { const d = await api(BASE + "/move-kids", { method: "POST" }); dirty = afterDirty = false; msg("เพิ่ม MOVE KIDS แล้ว"); await load(d.event.id); }
    catch (e) { b.disabled = false; b.textContent = "เพิ่ม MOVE KIDS"; fail(e); }
  };
  return li;
}
// A run sent in from the public "ส่งนัดวิ่ง" form (26 Dec 2026): a Community Run draft that carries who sent it.
const isSent = (ev) => ev?.status === "draft" && !!ev.content?.submission;
function sentUi(ev) {
  const on = isSent(ev); $("sent-box").hidden = !on; if (!on) return;
  $("sent-contact").textContent = ev.content.submission.contact || "–";
  const at = Date.parse(ev.content.submission.at);
  $("sent-at").textContent = Number.isFinite(at) ? new Date(at).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" }) : "–";
  const sub = ev.content.submission, rv = sub.review;
  $("sent-revision").hidden = !sub.revision;
  $("sent-review").hidden = !rv; $("sent-review").textContent = rv ? (rv.state === "returned" ? "ขอข้อมูลเพิ่มแล้ว: " : "แจ้งไม่ผ่านแล้ว: ") + rv.note : "";
  $("sent-clear").hidden = !rv;
  $("sent-poster").hidden = !(sub.posterHidden && !ev.hasPoster);
}
// The sender's private link (Poster Studio, 2 Jan 2027): shown for any run that came from the form, whatever its status.
function senderUi(ev) {
  const sub = ev?.content?.submission; $("sender-box").hidden = !sub; $("sender-out").hidden = true; $("sender-link").value = "";
  if (!sub) return;
  const off = Date.parse(sub.cancelledAt || "");
  $("sender-cancel").hidden = !Number.isFinite(off);
  $("sender-cancel").textContent = Number.isFinite(off) ? "คนส่งแจ้งยกเลิกนัดนี้เมื่อ " + new Date(off).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" }) + " นัดจึงหยุดแสดงบนเว็บแล้ว" : "";
}
async function senderReview(state) {
  if (!current) return;
  let note = "";
  if (state !== "clear") { note = prompt(state === "returned" ? "ข้อความถึงคนส่งนัด: ขอข้อมูลอะไรเพิ่ม" : "ข้อความถึงคนส่งนัด: ทำไมยังไม่ผ่าน", "") ?? ""; if (!note.trim()) return; }
  try { const d = await api(BASE + "/" + current.id + "/sender-review", { method: "POST", body: { state, note } }); msg(state === "clear" ? "ล้างข้อความแล้ว" : "บันทึกแล้ว คนส่งเห็นในลิงก์ส่วนตัว"); await load(d.event.id); }
  catch (e) { fail(e); }
}
$("sent-return").onclick = () => senderReview("returned");
$("sent-fail").onclick = () => senderReview("rejected");
$("sent-clear").onclick = () => senderReview("clear");
$("sender-new").onclick = async () => {
  if (!current || !confirm("ออกลิงก์ใหม่ให้คนส่งนัด? ลิงก์เก่าจะใช้ไม่ได้ทันที")) return;
  try { const d = await api(BASE + "/" + current.id + "/sender-link", { method: "POST", body: {} }); $("sender-link").value = d.link; $("sender-out").hidden = false; $("sender-link").select(); msg("ออกลิงก์ใหม่แล้ว คัดลอกส่งให้คนส่งนัดทางช่องทางเดิม"); }
  catch (e) { fail(e); }
};
$("sender-copy").onclick = async () => { try { await navigator.clipboard.writeText($("sender-link").value); msg("คัดลอกลิงก์แล้ว"); } catch { $("sender-link").select(); msg("เลือกลิงก์แล้ว กดคัดลอกบนเครื่อง"); } };
$("sent-publish").onclick = () => setStatus({ status: "published" }, "แสดงบนเว็บแล้ว ในส่วน Local Run Clubs");
$("sent-edit").onclick = () => { reveal($("title")).focus(); $("title").scrollIntoView({ block: "center" }); };
$("sent-reject").onclick = () => { if (confirm("ไม่รับนัดนี้? นัดจะย้ายไปเก็บและไม่ขึ้นเว็บ")) setStatus({ status: "archived" }, "ไม่รับนัดนี้แล้ว ย้ายไปเก็บแล้ว"); };
const groupHead = (text) => { const li = el("li", "em-group"); li.append(el("h3", "", text)); return li; };
function renderList() {
  $("count").textContent = events.length ? "มี " + events.length + " นัด" : "ยังไม่มีนัด กด \"สร้างนัดใหม่\" เพื่อเริ่ม";
  const offer = events.some(isMoveKids) ? [] : [groupHead("Past"), moveKidsOffer()];
  if (!events.length) { $("list").replaceChildren(...offer); return; }
  const byDate = (a, b) => String(a.content.date).localeCompare(String(b.content.date)) || a.id - b.id;
  const sent = events.filter(isSent).sort(byDate), rest = events.filter((ev) => !isSent(ev));
  const upcoming = rest.filter((ev) => !isPastDay(ev.content.date)).sort(byDate);
  const past = rest.filter((ev) => isPastDay(ev.content.date)).sort((a, b) => byDate(b, a));
  const items = sent.length ? [groupHead("นัดที่ส่งเข้ามา"), ...sent.map(itemFor), groupHead("Upcoming")] : [groupHead("Upcoming")];
  if (upcoming.length) items.push(...upcoming.map(itemFor));
  else { const li = el("li", "em-group-none"); li.append(el("p", "muted", "ยังไม่มีนัดที่กำลังจะมา")); items.push(li); }
  if (past.length) items.push(groupHead("Past"), ...past.map(itemFor));
  if (offer.length) items.push(...(past.length ? offer.slice(1) : offer));
  $("list").replaceChildren(...items);
}
function row(s = { time: "", text: "" }) {
  const li = el("li"), t = el("input"), x = el("input"), rm = el("button", "secondary small", "ลบ");
  x.type = "text"; t.type = "time"; t.value = s.time; t.setAttribute("aria-label", "เวลา");
  x.maxLength = 160; x.value = s.text; x.placeholder = "เช่น รวมตัว เช็กชื่อ"; x.setAttribute("aria-label", "รายการ");
  rm.type = "button"; rm.setAttribute("aria-label", "ลบแถวนี้"); rm.onclick = () => { li.remove(); dirty = true; };
  li.append(t, x, rm); return li;
}
// Food and places to stay near the meet point (แมน picked list B, 18 Dec 2026). Same keys as NEARBY_KINDS in src/event-catalog.mjs.
const NEARBY = [["stay", "ที่พัก"], ["food", "ร้านอาหาร"], ["cafe", "กาแฟ"]];
function place(n = {}) {
  const li = el("li"), kind = el("select"), name = el("input"), pt = el("input"), note = el("input"), src = el("input"), chk = el("input"), rm = el("button", "secondary small", "ลบ");
  for (const [k, t] of NEARBY) { const o = el("option", "", t); o.value = k; kind.append(o); }
  kind.value = n.kind || "food"; kind.setAttribute("aria-label", "ประเภท");
  name.type = "text"; name.maxLength = 80; name.value = n.name || ""; name.placeholder = "ชื่อที่พักหรือร้าน"; name.setAttribute("aria-label", "ชื่อ");
  pt.type = "text"; pt.maxLength = 60; pt.inputMode = "decimal"; pt.value = n.point || ""; pt.placeholder = "พิกัด เช่น 19.90, 99.62"; pt.setAttribute("aria-label", "พิกัด");
  note.type = "text"; note.maxLength = 160; note.value = n.note || ""; note.placeholder = "หมายเหตุ เช่น ถามห้องว่างก่อน"; note.setAttribute("aria-label", "หมายเหตุ");
  src.type = "url"; src.maxLength = 500; src.value = n.source || ""; src.placeholder = "ลิงก์แหล่งข้อมูล https://…"; src.setAttribute("aria-label", "ลิงก์แหล่งข้อมูล");
  chk.type = "date"; chk.value = n.checked || ""; chk.setAttribute("aria-label", "วันที่ตรวจ");
  rm.type = "button"; rm.setAttribute("aria-label", "ลบที่นี้"); rm.onclick = () => { li.remove(); dirty = true; };
  li.append(kind, name, pt, note, src, chk, rm); return li;
}
function fill(ev, type = "event", copy = null) {
  const c = ev?.content || copy || { kind: "trail", type, schedule: [] };
  for (const k of TEXT) $(k).value = c[k] ?? "";
  for (const k of NUM) $(k).value = c[k] ?? "";
  for (const [k, id] of Object.entries(OTHER)) $(id).value = isOther(c) ? c[k] ?? "" : "";
  document.querySelector(`input[name=o-source][value=${isOther(c) && c.source === "chat" ? "chat" : "post"}]`).checked = true;
  if (!ev && type === "other") c.kind = "";
  document.querySelector(`input[name=kind][value="${isOther(c) ? c.kind ?? "" : c.kind || "trail"}"]`).checked = true;
  document.querySelector(`input[name=type][value=${isOther(c) ? "other" : isPractice(c) ? "practice" : "event"}]`).checked = true;
  applyType();
  $("capacity").value = ev?.capacity ?? copy?.capacity ?? "";
  $("slug").value = ev?.slug ?? "";
  $("schedule").replaceChildren(...(c.schedule?.length ? c.schedule : [{ time: "", text: "" }]).map(row));
  for (const box of $("bring-items").querySelectorAll("input")) box.checked = (c.bringItems || []).includes(box.value);
  $("nearby").replaceChildren(...(c.nearby || []).map(place));
  slugTouched = !!ev;
  dirty = false;
}
// Places that will show on this meetup's page (แมน, 25 Dec 2026 mockup): same rule as the website's Local Guide:
// his own rows, then open, not hidden library places within 15 km, NORX picks first, then nearest, 4 to eat and 4 to stay.
const NEAR_KM = 15, NEAR_PER = 4, KIND_TXT = Object.fromEntries(NEARBY);
let library = null;
const latLng = (p) => { const m = /^(-?[\d.]+), (-?[\d.]+)$/.exec(p || ""); return m ? [Number(m[1]), Number(m[2])] : null; };
const kmBetween = (a, b) => { const r = (d) => (d * Math.PI) / 180, dLat = r(b[0] - a[0]), dLng = r(b[1] - a[1]);
  return 2 * 6371 * Math.asin(Math.sqrt(Math.sin(dLat / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLng / 2) ** 2)); };
async function loadLibrary() {
  if (library) return library;
  let list = [], hidden = new Set();
  try { const r = await fetch("/api/events/places", { cache: "no-store" }); if (r.ok) list = (await r.json()).places || []; } catch {}
  try { const d = await api("/api/admin/places/added"); const have = new Set(list.map((p) => p.id)); list.push(...d.places.filter((p) => !have.has(p.id))); } catch {}
  try { hidden = new Set((await api("/api/admin/places/hidden")).hidden.map((h) => h.id)); } catch {}
  return (library = list.filter((p) => p.status === "open" && !p.hidden && !hidden.has(p.id)));
}
async function renderNear(c) {
  const box = $("near-preview"), meet = latLng(c?.meetPoint);
  if (!meet || isOther(c)) { box.hidden = true; return; }
  const lib = await loadLibrary();
  const own = (c.nearby || []).filter((n) => n.name).map((n) => ({ ...n, own: true }));
  const names = new Set(own.map((n) => n.name.trim().toLowerCase()));
  const rows = [...own, ...lib.filter((p) => p.name && !names.has(p.name.trim().toLowerCase()))]
    .map((n) => { const at = latLng(n.point); return { ...n, km: at ? kmBetween(meet, at) : null }; })
    .filter((r) => r.own || (r.km !== null && r.km <= NEAR_KM))
    .sort((a, b) => (b.own || b.norx ? 1 : 0) - (a.own || a.norx ? 1 : 0) || (a.km ?? Infinity) - (b.km ?? Infinity));
  const count = { stay: 0, eat: 0 };
  const shown = rows.filter((r) => ++count[r.kind === "stay" ? "stay" : "eat"] <= NEAR_PER);
  $("near-list").replaceChildren(...shown.map((r) => {
    const li = el("li", "em-near-row"), t = el("span", "em-near-text");
    t.append(el("strong", "", r.name), el("span", "muted", [KIND_TXT[r.kind] || "", r.km !== null ? (r.km < 10 ? r.km.toFixed(1) : Math.round(r.km)) + " กม." : "", r.own ? "ใส่เองในนัดนี้" : "", r.norx ? "NORX แนะนำ" : ""].filter(Boolean).join(" · ")));
    li.append(t, el("span", "em-badge on", "ขึ้น"));
    return li;
  }));
  $("near-empty").hidden = shown.length > 0;
  box.hidden = false;
}
function open(ev, type = "event", from = null, keepStatus = false) {
  current = ev || null;
  $("type-pick").hidden = true;
  $("editor").hidden = false; $("main").classList.add("editing"); msg("");
  if (!keepStatus) { $("save-status").textContent = ""; $("save-status").classList.remove("err"); }
  pushEdit();
  fill(ev, type, from && copyOf(from));
  $("h-edit").textContent = ev ? ev.content.title : from ? "ทำซ้ำ: " + from.content.title : type === "practice" ? "Group Run ใหม่" : type === "other" ? "Community Run ใหม่" : "Event ใหม่";
  $("state").textContent = ev ? "แก้ไขล่าสุด " + new Date(ev.updatedAt).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" })
    : from ? "คัดลอกจากนัด " + shortDate(from.content.date) + " แล้ว เลือกวันที่ใหม่ แล้วกดบันทึก รูป คนลงชื่อ และเรื่องเล่าหลังนัดไม่ได้คัดลอกมา"
    : "กรอกแล้วกดบันทึก นัดจะยังไม่ขึ้นเว็บ";
  $("dup-row").hidden = !ev || isOther(ev.content) || isMoveKids(ev);
  $("near-preview").hidden = true; renderNear(ev ? ev.content : from ? from.content : null);
  if (!ev) $("unpublish").hidden = $("archive").hidden = true;
  const locked = ev && (ev.status !== "draft" || ev.registrations > 0);
  $("slug").disabled = !!locked;
  $("slug-note").textContent = locked ? "ลิงก์นี้ใช้แล้ว เปลี่ยนไม่ได้" : "ตั้งให้อัตโนมัติจากวันที่ แก้ได้จนกว่าจะแสดงบนเว็บ";
  $("live").hidden = !ev || readyShown(ev); // a draft shows its state in the badge and the box above
  const other = isOther(ev?.content);
  // Draft preview (แมน, "ทำเลย" 22 Dec 2026): a meetup that isn't on the website yet opens its page as a preview in the
  // admin area, in this same window, so "กลับไปแก้" on that page brings the owner straight back here (home-screen app too).
  const draftView = !!ev && ev.status !== "published" && !other && !isMoveKids(ev);
  $("view").hidden = !ev || (ev.status !== "published" && !draftView) || (other && !ev.content.sourceUrl); // a group-chat run has no post to open
  $("view-note").hidden = !draftView;
  $("checkin").hidden = !ev || ev.status === "draft" || other || isMoveKids(ev);
  $("open").parentElement.hidden = other;
  if (ev) $("checkin").href = "/admin/checkin/?e=" + encodeURIComponent(ev.slug);
  if (ev) {
    if (draftView) { $("view").href = "/admin/events/preview/" + ev.id + "/"; $("view").textContent = "ดูร่าง"; $("view").removeAttribute("target"); $("view").removeAttribute("rel"); }
    else { $("view").href = other ? ev.content.sourceUrl : SITE + "/events/" + ev.slug + "/"; $("view").textContent = other ? "ดูโพสต์ของคลับ" : "ดูหน้าเว็บ"; $("view").target = "_blank"; $("view").rel = "noopener"; }
    $("live-status").textContent = ev.status === "published" ? "แสดงอยู่" : ev.status === "archived" ? "เก็บเข้าคลังแล้ว" : "ยังไม่แสดง (ร่าง)";
    const ended = isPastDay(ev.content.date); // the website already stopped sign-ups at the end of the day
    $("reg-status").textContent = ended ? "นัดจบแล้ว หน้าเว็บปิดให้เองแล้ว" : ev.registrationOpen ? "เปิดอยู่" : "ปิดอยู่";
    $("h-regs").textContent = WORD(isPractice(ev.content)).who;
    $("publish").hidden = ev.status === "published" || readyShown(ev); $("unpublish").hidden = ev.status !== "published"; $("archive").hidden = ev.status === "archived";
    $("open").hidden = ended || ev.registrationOpen || ev.status !== "published"; $("close").hidden = ended || !ev.registrationOpen;
  }
  const ended = !!ev && isPastDay(ev.content.date);
  $("badge").hidden = !ev;
  if (ev) { $("badge").textContent = ev.status === "archived" ? "เก็บแล้ว" : ended ? "จบแล้ว" : ev.status === "published" ? "บนเว็บ" : "ร่าง · ยังไม่ขึ้นเว็บ"; $("badge").className = "em-badge " + (ev.status === "archived" || ended ? "ended" : ev.status); }
  $("other-box2").hidden = ["unpublish", "archive"].every((id) => $(id).hidden);
  $("pics-sub").textContent = ev?.hasPoster ? "มีโปสเตอร์แล้ว" : other ? "โปสเตอร์ ไม่บังคับ" : "โปสเตอร์ รูปหน้าแรก";
  sentUi(ev); senderUi(ev); ocPreview();
  posterUi(ev);
  readyUi(ev);
  foldUi(ev);
  afterUi(ev);
  regs(ev);
  renderList();
  $("editor").scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  if (from) { dirty = true; $("date").classList.add("em-need"); $("date").scrollIntoView({ block: "center" }); }
}
// Batch 4 (แมน 23 Dec 2026): "ทำซ้ำนัดนี้". A weekly meetup keeps its meet point, route, things to bring, chat link and
// Local Guide; only the day changes. Left out: date and cut-off (they belong to the old day), the page link (set from the
// new date), pictures, sign-ups and the after-the-run story.
function copyOf(ev) {
  const c = JSON.parse(JSON.stringify(ev.content));
  delete c.after; c.date = ""; c.cutoff = "";
  c.capacity = ev.capacity ?? null;
  return c;
}
$("dup").onclick = () => { if (!current || !mayLeave()) return; const src = current; open(null, isPractice(src.content) ? "practice" : "event", src); };
$("date").addEventListener("input", () => $("date").classList.remove("em-need"));
// Batch 4: one box at the top of a meetup that isn't on the website yet: what it still needs, the poster, and one button
// that shows the page and opens sign-ups together. Place and time are a must (the server checks too); the rest is a nudge.
const readyShown = (ev) => !!ev && ev.status !== "published" && !isOther(ev.content) && !isMoveKids(ev) && !isPastDay(ev.content.date);
function readyUi(ev) {
  const show = readyShown(ev);
  $("ready").hidden = !show;
  if (!show) return;
  const c = ev.content, w = WORD(isPractice(c));
  const items = [["ชื่อและวันที่", true, "", true], ["เวลานัดหรือเวลาออกวิ่ง", !!(c.startTime || c.meetTime), "meetTime", true],
    ["จุดนัด", !!String(c.place || "").trim(), "place", true], ["ระยะทาง", c.distanceKm !== null && c.distanceKm !== undefined && c.distanceKm !== "", "distanceKm", false],
    ["โปสเตอร์", !!ev.hasPoster, "poster", false]];
  $("ready-list").replaceChildren(...items.map(([name, ok, field, must]) => {
    const li = el("li", ok ? "ok" : must ? "need" : "soft");
    li.append(el("span", "em-ready-name", name), el("strong", "", ok ? "ครบ" : must ? "ยังขาด" : "ยังไม่มี"));
    if (!ok && field === "poster" && posterReady) { const b = el("button", "em-fix", "เลือกรูป"); b.type = "button"; b.onclick = () => { reveal($("poster-file")); $("poster-file").click(); }; li.append(b); }
    else if (!ok && field) { const b = el("button", "em-fix", "กรอก"); b.type = "button"; b.onclick = () => { reveal($(field)).focus(); $(field).scrollIntoView({ block: "center" }); }; li.append(b); }
    return li;
  }));
  const blocked = items.some(([, ok, , must]) => must && !ok), soft = items.some(([, ok, , must]) => !must && !ok);
  $("go-open-word").textContent = w.open + "พร้อมขึ้นเว็บ";
  $("go-live").disabled = blocked;
  $("ready-note").textContent = blocked ? "ใส่ข้อที่ยังขาดแล้วกดบันทึก ปุ่มขึ้นเว็บจะกดได้" : soft ? "ข้อที่ยังไม่มีข้ามได้ แต่หน้านัดจะดูไม่ครบ" : "ครบแล้ว กดขึ้นเว็บได้เลย";
}
// One button (แมน เลือกแบบ 2, 25 Dec 2026); the tick decides whether sign-ups open with it. It starts ticked.
$("go-live").onclick = () => { const w = WORD(isPractice(current?.content)); setStatus($("go-open").checked ? { status: "published", registrationOpen: true } : { status: "published" }, $("go-open").checked ? "ขึ้นเว็บและ" + w.open + "แล้ว" : "ขึ้นเว็บแล้ว (ยังไม่" + w.open + ")"); };
// Phone back button / swipe: the meetup form is one step, so going back shows the list instead of leaving the page.
let inHist = false;
function pushEdit() { if (inHist) return; try { history.pushState({ ...(history.state || {}), emEdit: 1 }, ""); inHist = true; } catch {} }
function closeEditor() { dirty = false; afterDirty = false; current = null; $("editor").hidden = true; $("main").classList.remove("editing"); renderList(); window.scrollTo(0, 0); }
addEventListener("popstate", () => {
  if (!inHist || history.state?.emEdit) return; // a dialog closing keeps the form; only leaving the form's own step counts
  if ((dirty || afterDirty) && !confirm(LEAVE)) { try { history.pushState({ ...(history.state || {}), emEdit: 1 }, ""); } catch {} return; }
  inHist = false; closeEditor();
});
// Pictures: the poster (event page, shown whole) and the homepage picture (optional; empty = the homepage uses the poster).
const IMAGES = {
  poster: { has: "hasPoster", name: "โปสเตอร์", hint: "JPG PNG หรือ WebP ระบบย่อรูปให้เอง โปสเตอร์ขึ้นหน้าสมัครทั้งใบ" },
  cover: { has: "hasCover", name: "รูปหน้าแรก", hint: "ใช้บนการ์ดหน้าแรกแทนโปสเตอร์ ครอปเป็นแนวตั้งแบบการ์ด MOVE KIDS ไม่ใส่ก็ได้ หน้าแรกจะใช้โปสเตอร์" },
};
function imageUi(kind, ev) {
  const k = IMAGES[kind], img = $(kind), file = $(kind + "-file");
  file.disabled = !ev || !posterReady;
  $(kind + "-note").textContent = !ev ? "บันทึกนัดก่อน แล้วค่อยใส่" + k.name : !posterReady ? "ยังไม่ได้เชื่อมพื้นที่เก็บรูป ใส่" + k.name + "ได้หลังติดตั้ง" : k.hint;
  img.hidden = !ev?.[k.has];
  if (ev?.[k.has]) img.src = BASE + "/" + ev.id + "/" + kind + "?v=" + encodeURIComponent(ev.updatedAt);
}
function posterUi(ev) {
  imageUi("poster", ev); imageUi("cover", ev);
  $("poster-studio").disabled = !ev || ev.content?.type === "race";
}
$("poster-studio").onclick = () => {
  if (!current || current.content?.type === "race") return;
  if (dirty) { msg("บันทึกข้อมูลนัดก่อนเปิด Poster Studio", true); $("save").focus(); return; }
  location.href = "/events/poster-studio/admin/?id=" + encodeURIComponent(current.id);
};
async function regs(ev) {
  $("regs-box").hidden = !ev || isOther(ev.content);
  if (!ev || isOther(ev.content)) return;
  $("regs").replaceChildren();
  $("regs-box").querySelector(".tablewrap").hidden = isMoveKids(ev);
  // [Claude] 22 Dec 2026, แมน: "เก็บเป็นไฟล์ เอาหน้าเก่าออก": the old MOVE KIDS page is gone, its 55 sign-ups are a file download.
  if (isMoveKids(ev)) { const get = el("a", "btn", "ดาวน์โหลดรายชื่อ MOVE KIDS"); get.href = "/admin/events/export"; get.setAttribute("download", ""); $("regs-count").replaceChildren(el("span", "", "รายชื่อ 55 คนของ MOVE KIDS ไม่ได้ย้ายมาที่นี่ เก็บเป็นไฟล์แทน "), get); return; }
  $("regs-count").textContent = "กำลังโหลด…";
  try {
    const { registrations } = await api(BASE + "/" + ev.id + "/registrations");
    const p = isPractice(ev.content), w = WORD(p);
    $("regs-count").textContent = registrations.length ? registrations.length + " คน" : w.none;
    $("regs-sub").textContent = registrations.length + " คน";
    // A practice run asks fewer things, so its table has fewer columns.
    const cols = p ? [w.ref, "ชื่อ", "ใช้รูปได้"] : REG_COLS;
    $("regs-head").replaceChildren(...cols.map((t) => el("th", "", t)));
    $("regs").replaceChildren(...registrations.map((r) => {
      const tr = el("tr");
      const vals = p ? [r.reference, r.fullName, r.mediaConsent ? "ได้" : "ไม่ได้"]
        : [r.reference, r.fullName, r.nickname || "–", r.age ?? "–", EXP[r.experience] || r.experience || "–", r.mediaConsent ? "ได้" : "ไม่ได้"];
      vals.forEach((v, k) => { const td = el("td", "", String(v)); td.dataset.label = cols[k]; tr.append(td); });
      return tr;
    }));
  } catch (e) { $("regs-count").textContent = e.userMessage || errText(e); }
}
function read() {
  if (typeNow() === "other") {
    const content = { type: "other", source: sourceNow(), kind: document.querySelector("input[name=kind]:checked").value, title: $("title").value, date: $("date").value, startTime: $("startTime").value };
    for (const [k, id] of Object.entries(OTHER)) content[k] = $(id).value.trim() === "" ? (k === "fee" || k === "distanceKm" ? null : "") : $(id).value.trim();
    return { slug: $("slug").value.trim(), content, capacity: null };
  }
  const content = { kind: document.querySelector("input[name=kind]:checked").value, type: typeNow(), schedule: [] };
  for (const k of TEXT) content[k] = $(k).value;
  for (const k of NUM) content[k] = $(k).value.trim() === "" ? null : $(k).value.trim();
  if (content.fee === null) content.fee = 0;
  content.bringItems = [...$("bring-items").querySelectorAll("input:checked")].map((b) => b.value);
  content.nearby = [...$("nearby").children].map((li) => { const [kind, name, point, note, source, checked] = li.querySelectorAll("select,input");
    return { kind: kind.value, name: name.value, point: point.value, note: note.value, source: source.value, checked: checked.value }; });
  content.schedule = [...$("schedule").children].map((li) => { const [t, x] = li.querySelectorAll("input"); return { time: t.value, text: x.value }; }).filter((s) => s.time || s.text.trim());
  return { slug: $("slug").value.trim(), content, capacity: $("capacity").value.trim() || null };
}
$("date").addEventListener("change", () => { if (!slugTouched && $("date").value) $("slug").value = (typeNow() === "other" ? "group" : document.querySelector("input[name=kind]:checked").value || "run") + "-" + $("date").value; });
$("slug").addEventListener("input", () => { slugTouched = true; });
$("bring-items").replaceChildren(...BRING.map(([k, t]) => { const l = el("label", "em-check"), b = el("input"); b.type = "checkbox"; b.name = "bringItems"; b.value = k; l.append(b, el("span", "", t)); return l; }));
$("add-nearby").onclick = () => { if ($("nearby").children.length < 12) { const li = place(); $("nearby").append(li); li.querySelector("input").focus(); dirty = true; } };
$("add-row").onclick = () => { if ($("schedule").children.length < 20) { $("schedule").append(row()); dirty = true; } };
$("form").addEventListener("input", () => { dirty = true; ocPreview(); });
for (const r of document.querySelectorAll("input[name=o-source]")) r.addEventListener("change", sourceUi);
$("form").addEventListener("change", () => { dirty = true; });
// "สร้างนัดใหม่" asks first: event or practice run. The choice can still be changed in the form.
$("new").onclick = () => { if (!mayLeave()) return; dirty = false; afterDirty = false; $("type-pick").hidden = false; $("editor").hidden = true; $("main").classList.remove("editing"); $("type-pick").querySelector("button").focus(); };
for (const b of document.querySelectorAll(".em-pick-btn")) b.onclick = () => open(null, b.dataset.type);
$("pick-cancel").onclick = () => { $("type-pick").hidden = true; };
for (const r of document.querySelectorAll("input[name=type]")) r.addEventListener("change", applyType);
// Phones show the list or the editor, not both; this returns to the list.
$("back").onclick = () => { if (inHist && history.state?.emEdit) { history.back(); return; } if (!mayLeave()) return; closeEditor(); };
$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const b = $("save"); $("save-status").classList.remove("err");
  const need = [["title", "ชื่อนัด"], ["date", "วันที่"], ...(typeNow() === "other" ? [...(sourceNow() === "post" ? [["o-sourceUrl", "ลิงก์โพสต์ของคลับ"]] : []), ["o-organizer", "ชื่อคลับ"]] : [])];
  for (const [id, label] of need) if (!$(id).value.trim()) { saveError("กรุณากรอก " + label); return; }
  b.disabled = true; $("save-status").textContent = "กำลังบันทึก…";
  try {
    const body = read();
    const d = current ? await api(BASE + "/" + current.id, { method: "PUT", body }) : await api(BASE, { method: "POST", body });
    $("save-status").textContent = "";
    const done = current ? "บันทึกแล้ว" : "สร้างนัดแล้ว (ยังไม่ขึ้นเว็บ)";
    msg(done);
    await load(d.event.id, true);
    $("save-status").textContent = done; // next to the button, where a phone user is looking
  } catch (err) { saveError(err.userMessage || errText(err)); }
  finally { b.disabled = false; }
});
// Show a save problem next to the button and move to the field it is about.
const FIELD_WORDS = [["ลิงก์โพสต์ของคลับ", "o-sourceUrl"], ["ลิงก์เพจของคลับ", "o-organizerUrl"], ["ชื่อคลับ", "o-organizer"], ["เวลาจบ", "o-endTime"], ["เวลาเริ่ม", "startTime"],
  ["วิธีเข้าร่วม", "o-joinHow"], ["ทางเลือกได้", "kind-unknown"], ["ปิดรับสมัคร", "cutoff"], ["ชื่อลิงก์", "slug"], ["เวลาในกำหนดการ", "schedule"], ["รายการในกำหนดการ", "schedule"], ["เวลาออกวิ่ง", "startTime"], ["เวลานัด", "meetTime"],
  ["ลิงก์แผนที่", "mapUrl"], ["พิกัดจุดนัด", "meetPoint"], ["ข้อความเรื่องที่กินที่พัก", "nearbyNote"], ["ที่กินที่พัก", "nearby"], ["แหล่งข้อมูล", "nearby"], ["วันที่ตรวจ", "nearby"], ["ลิงก์ห้องพูดคุย", "chatUrl"], ["สิ่งที่ต้องเตรียม", "bring"], ["คำโปรย", "subtitle"], ["Partner", "partner"], ["จำนวนรับ", "capacity"], ["รับกี่คน", "capacity"]];
// Optional parts of the form sit in closed <details>; open the one that holds a field before moving to it.
const reveal = (f) => { const d = f?.closest("details"); if (d) d.open = true; return f; };
function saveError(text) {
  $("save-status").textContent = text; $("save-status").classList.add("err"); msg(text, true);
  let id = FIELD_WORDS.find(([w]) => text.includes(w))?.[1];
  if (!id) for (const l of document.querySelectorAll("#form label.f[for]")) { const name = l.firstChild.textContent.trim(); if (name && text.includes(name)) { id = l.getAttribute("for"); break; } }
  const f = id === "schedule" || id === "nearby" ? $(id).querySelector("input") : id && $(id);
  if (f && !f.disabled) reveal(f).focus();
}
async function setStatus(body, done) {
  if (!current) return;
  if (dirty) { msg("บันทึกที่แก้ไขก่อน แล้วค่อยเปลี่ยนสถานะ", true); $("save").focus(); return; }
  // rev: the version on screen. If the sender changed the run meanwhile, the server says STALE and the page reloads it.
  try { const d = await api(BASE + "/" + current.id + "/status", { method: "POST", body: { ...body, rev: current.updatedAt } }); msg(done); await load(d.event.id); }
  catch (e) { if (e.code === "STALE") { const id = current.id; await load(id); msg(e.userMessage, true); } else fail(e); }
}
$("publish").onclick = () => setStatus({ status: "published" }, isOther(current?.content) ? "แสดงบนเว็บแล้ว ในส่วน Local Run Clubs" : "แสดงบนเว็บแล้ว (ยัง" + (isPractice(current?.content) ? "ไม่เปิดลงชื่อ)" : "ไม่เปิดรับสมัคร)"));
$("unpublish").onclick = () => setStatus({ status: "draft" }, "ซ่อนจากเว็บแล้ว และ" + WORD(isPractice(current?.content)).close + "แล้ว");
$("archive").onclick = () => { if (confirm("เก็บนัดนี้เข้าคลัง? หน้าเว็บของนัดจะหายไป")) setStatus({ status: "archived" }, "เก็บเข้าคลังแล้ว"); };
$("open").onclick = () => setStatus({ registrationOpen: true }, WORD(isPractice(current?.content)).open + "แล้ว");
$("close").onclick = () => setStatus({ registrationOpen: false }, WORD(isPractice(current?.content)).close + "แล้ว");

// Poster: shrink on the device first (phones take 5–12 MB photos), then upload as one JPEG.
async function shrink(file, max = 1600, sized = false) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
    let blob = file;
    if (!(scale === 1 && file.size <= 1.5 * 1024 * 1024 && file.type !== "image/png")) {
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.85));
    }
    return sized ? { blob, w, h } : blob;
  } finally { URL.revokeObjectURL(url); }
}
for (const kind of Object.keys(IMAGES)) $(kind + "-file").addEventListener("change", async (e) => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f || !current) return;
  $(kind + "-status").textContent = "กำลังอัปโหลด…";
  try {
    const blob = await shrink(f);
    const r = await fetch(BASE + "/" + current.id + "/" + kind, { method: "POST", headers: { "Content-Type": blob.type }, body: blob, credentials: "same-origin" });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d?.ok) { const err = new Error(d?.error || "HTTP_" + r.status); err.code = d?.error; err.userMessage = d?.message; throw err; }
    $(kind + "-status").textContent = "ใส่" + IMAGES[kind].name + "แล้ว";
    await load(current.id);
  } catch (err) { $(kind + "-status").textContent = err.userMessage || "อัปโหลดไม่สำเร็จ ลองเลือกรูปใหม่"; }
});
// "กลับไปแก้" on the draft preview opens this page with ?id=<meetup>, which opens that meetup straight away.
load(Number(new URLSearchParams(location.search).get("id")) || undefined);
if (new URLSearchParams(location.search).get("new") === "1") { history.replaceState(null, "", location.pathname); $("new").click(); } // from the overview's "สร้างนัดใหม่"

// ---------- 9. หลังจบนัด: photos, story and links for the Community page (round 3, แมน "สร้างตามแบบนี้" 22 Dec 2026) ----------
// Photos upload at once (each one needs a file); order, captions, removals and the text are kept here until a save.
const AFTER_MAX = 10;
const startOf = (c) => Date.parse(c.date + "T" + (c.startTime || c.meetTime || "06:00") + ":00+07:00");
let after = null; // { photos: [{ id, alt }], story, tags, fbUrl, credit, shown } as shown in the form
const km = (v) => (v === null || v === undefined || v === "" ? "" : String(Math.round(Number(v) * 10) / 10) + "K");
/** Card tags from the meetup's own facts, used until แมน writes his own. */
function defaultTags(c) {
  return [km(c.distanceKm), c.kind === "trail" ? "Trail" : c.kind === "road" ? "Road" : "", isPractice(c) ? "Group Run" : "", c.partner || ""].filter(Boolean).join(", ");
}
// A meetup that has started opens on "after the run": the meetup details (1 to 8) fold away under one button (แมน 22 ธ.ค.).
const foldOpen = new Set();
function foldUi(ev) {
  const past = !!ev && !isOther(ev.content) && startOf(ev.content) <= Date.now();
  if (past) $("form").before($("after-box"), $("fold-box")); else $("more-pics").after($("after-box"));
  $("fold-box").hidden = !past;
  const shut = past && !foldOpen.has(ev.id);
  $("editor").classList.toggle("em-folded", shut);
  $("fold").setAttribute("aria-expanded", String(!shut));
  $("fold").textContent = shut ? "แก้ข้อมูลนัด" : "พับข้อมูลนัดเก็บ";
  $("after-legend").textContent = "รูปและเรื่องเล่า";
}
$("fold").onclick = () => {
  if (!current) return;
  if (foldOpen.has(current.id)) foldOpen.delete(current.id); else foldOpen.add(current.id);
  foldUi(current);
  $("fold-box").scrollIntoView({ block: "start" }); // keep the button under the finger, details open below it
};
function afterUi(ev) {
  const box = $("after-box");
  box.hidden = !ev || isOther(ev.content);
  // Saving the main form reloads this meetup: keep section 9 edits that are not saved yet.
  if (!box.hidden && afterDirty && after?.eventId === ev.id) { afterRender(); return; }
  afterDirty = false;
  if (box.hidden) { after = null; return; }
  const c = ev.content, a = c.after || {};
  const open = startOf(c) <= Date.now();
  $("after-wait").hidden = open; $("after-fields").hidden = !open;
  $("after-wait").textContent = "ส่วนนี้ใส่ได้ตั้งแต่วันนัด " + shortDate(c.date);
  after = { eventId: ev.id, photos: (a.photos || []).map((p) => ({ id: p.id, alt: p.alt || "", w: p.w ?? null, h: p.h ?? null })), shown: !!a.shown };
  $("after-story").value = a.story || "";
  $("after-tags").value = a.tags?.length ? a.tags.join(", ") : a.story ? "" : defaultTags(c);
  $("after-fb").value = a.fbUrl || "";
  $("after-credit").value = a.credit || "";
  $("after-upload").textContent = ""; $("after-save-status").textContent = ""; $("after-save-status").classList.remove("err");
  afterRender();
}
function afterRender() {
  if (!current || !after) return;
  const shown = after.shown, n = after.photos.length;
  $("after-state").classList.toggle("on", shown);
  $("after-status").textContent = shown ? "ขึ้นแล้ว · แก้แล้วกดบันทึก การ์ดเปลี่ยนตาม" : "ยังไม่ขึ้น";
  $("after-view").hidden = !shown || current.status !== "published";
  $("after-view").href = SITE + "/community/#run-" + current.slug;
  $("after-hide").hidden = !shown;
  $("after-count").textContent = n ? n + " จาก " + AFTER_MAX + " รูป" : "ได้ถึง " + AFTER_MAX + " รูป";
  $("after-none").hidden = n > 0;
  $("after-pick").hidden = n >= AFTER_MAX;
  $("after-file").disabled = n >= AFTER_MAX || !posterReady;
  $("after-photos").replaceChildren(...after.photos.map(photoRow));
  $("after-show").hidden = shown;
  $("after-save").textContent = shown ? "บันทึก" : "บันทึกไว้ก่อน";
  $("after-save").className = shown ? "" : "secondary";
  const ready = n > 0 && $("after-story").value.trim() !== "";
  $("after-show").disabled = !ready;
  $("after-preview-btn").disabled = n === 0 && $("after-story").value.trim() === "";
  $("after-need").hidden = shown || ready;
  if (current.status !== "published" && !shown) { $("after-need").hidden = false; $("after-need").textContent = "นัดนี้ยังไม่แสดงบนเว็บ การ์ดจะขึ้นเมื่อกด \"แสดงบนเว็บ\" ด้วย"; }
  else $("after-need").textContent = "ใส่รูปอย่างน้อย 1 รูป และเรื่องเล่า ก่อนกดขึ้นหน้า Community";
}
const photoSrc = (pid) => BASE + "/" + current.id + "/after/photos/" + pid;
function photoRow(p, i) {
  const li = el("li"), img = el("img"), box = el("div", "em-photo-info"), cap = el("input"), acts = el("span", "em-photo-act");
  img.src = photoSrc(p.id); img.alt = ""; img.loading = "lazy"; img.width = 72; img.height = 90;
  cap.type = "text"; cap.maxLength = 160; cap.value = p.alt; cap.placeholder = "บรรยายรูปสั้น ๆ"; cap.setAttribute("aria-label", "บรรยายรูปที่ " + (i + 1));
  cap.oninput = () => { p.alt = cap.value; afterDirty = true; afterSaved(""); };
  const up = el("button", "secondary small", "เลื่อนขึ้น"), rm = el("button", "secondary small danger-text", "ลบ");
  up.type = "button"; rm.type = "button"; up.disabled = i === 0;
  up.setAttribute("aria-label", "เลื่อนรูปที่ " + (i + 1) + " ขึ้น"); rm.setAttribute("aria-label", "ลบรูปที่ " + (i + 1));
  up.onclick = () => { [after.photos[i - 1], after.photos[i]] = [after.photos[i], after.photos[i - 1]]; afterDirty = true; afterRender(); afterSaved("ย้ายแล้ว กดบันทึกเพื่อเก็บลำดับใหม่"); $("after-photos").children[i - 1]?.querySelector("button")?.focus(); };
  rm.onclick = () => { after.photos.splice(i, 1); afterDirty = true; afterRender(); afterSaved("เอารูปออกแล้ว กดบันทึกเพื่อลบจริง"); $("after-pick").focus(); };
  acts.append(up, rm);
  box.append(el("span", "em-photo-no", "รูปที่ " + (i + 1)), cap, acts);
  li.append(img, box); return li;
}
const afterSaved = (t, err = false) => { $("after-save-status").textContent = t; $("after-save-status").classList.toggle("err", err); };
for (const id of ["after-story", "after-tags", "after-fb", "after-credit"]) $(id).addEventListener("input", () => { afterDirty = true; if (id === "after-story") afterRender(); });
$("after-file").addEventListener("change", async (e) => {
  const files = [...e.target.files]; e.target.value = "";
  if (!files.length || !current || !after) return;
  const room = AFTER_MAX - after.photos.length, take = files.slice(0, room);
  let done = 0;
  for (const f of take) {
    $("after-upload").textContent = "กำลังอัปโหลด " + (done + 1) + " จาก " + take.length + " รูป…";
    try {
      const { blob, w, h } = await shrink(f, 1600, true);
      const r = await fetch(BASE + "/" + current.id + "/after/photos?w=" + w + "&h=" + h, { method: "POST", headers: { "Content-Type": blob.type }, body: blob, credentials: "same-origin" });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.ok) { const err = new Error(d?.error || "HTTP_" + r.status); err.code = d?.error; err.userMessage = d?.message; throw err; }
      const known = new Set(after.photos.map((p) => p.id));
      for (const p of d.event.content.after?.photos || []) if (!known.has(p.id)) after.photos.push({ id: p.id, alt: "", w: p.w ?? null, h: p.h ?? null });
      current = d.event; done++;
      afterRender();
    } catch (err) { $("after-upload").textContent = (err.userMessage || "อัปโหลดไม่สำเร็จ ลองเลือกรูปใหม่") + (done ? " (ใส่แล้ว " + done + " รูป)" : ""); return; }
  }
  $("after-upload").textContent = "ใส่รูปแล้ว " + done + " รูป" + (files.length > take.length ? " เกิน " + AFTER_MAX + " รูป จึงไม่ได้ใส่อีก " + (files.length - take.length) + " รูป" : "");
});
async function afterSave(shown) {
  if (!current || !after) return;
  const b = shown === undefined ? $("after-save") : shown ? $("after-show") : $("after-hide");
  b.disabled = true; afterSaved("กำลังบันทึก…");
  try {
    const body = { story: $("after-story").value, tags: $("after-tags").value, fbUrl: $("after-fb").value.trim(), credit: $("after-credit").value,
      photos: after.photos.map((p) => ({ id: p.id, alt: p.alt })), shown: shown === undefined ? after.shown : shown };
    const d = await api(BASE + "/" + current.id + "/after", { method: "PUT", body });
    const text = shown === true ? "ขึ้นหน้า Community แล้ว" : shown === false ? "ซ่อนจาก Community แล้ว รูปและข้อความยังเก็บไว้" : after.shown ? "บันทึกแล้ว การ์ดบนหน้า Community เปลี่ยนตามแล้ว" : "บันทึกแล้ว ยังไม่ขึ้นหน้า Community";
    current = d.event; events = events.map((e) => (e.id === current.id ? current : e));
    afterDirty = false;
    afterUi(current);
    afterSaved(text); msg(text);
  } catch (e) { afterSaved(e.userMessage || errText(e), true); }
  finally { b.disabled = false; afterRender(); }
}
// Card preview: the same card the Community page would show, from what is on screen now (saved or not), in a frame
// that loads the Community page's own styles. Nothing is saved or shown to anyone.
const PREVIEW_CSS = ["/community/community.css", "/assets/editorial/v9-shell.css", "/assets/editorial/v9-header.css", "/assets/editorial/v9-community.css"];
function previewCard() {
  const c = current.content;
  return communityCard({ slug: current.slug, title: c.title, date: c.date, place: c.place || "", area: c.area || "",
    story: $("after-story").value.trim(), tags: $("after-tags").value.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 6),
    fbUrl: $("after-fb").value.trim(), credit: $("after-credit").value.trim(),
    photos: after.photos.map((p) => ({ url: photoSrc(p.id), alt: p.alt.trim(), w: p.w, h: p.h })) });
}
function previewMode(desk) {
  $("pv-phone").setAttribute("aria-pressed", String(!desk)); $("pv-desk").setAttribute("aria-pressed", String(desk));
  $("pv-view").classList.toggle("desk", desk);
  previewFit();
}
// Computer view: a 1200 px wide page shrunk to fit the screen, so it reads like a computer without sideways scrolling.
function previewFit() {
  const view = $("pv-view"), f = $("pv-frame");
  if (!view.classList.contains("desk")) { f.style.transform = ""; f.style.height = ""; return; }
  const k = Math.min(1, view.clientWidth / 1200);
  f.style.transform = k < 1 ? "scale(" + k + ")" : ""; f.style.height = view.clientHeight / k + "px";
}
addEventListener("resize", () => { if ($("after-preview").open) previewFit(); });
$("after-preview-btn").onclick = () => {
  if (!current || !after) return;
  const css = PREVIEW_CSS.map((h) => '<link rel="stylesheet" href="' + SITE + h + '">').join("");
  $("pv-frame").srcdoc = '<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank">' + css
    + "<style>body{margin:0}.zoom{pointer-events:none}</style></head><body class=\"v9-skin\"><main class=\"community-page\"><section class=\"community\">" + previewCard() + "</section></main></body></html>";
  $("after-preview-note").textContent = after.shown ? "การ์ดนี้ขึ้นหน้า Community อยู่ ตัวอย่างนี้รวมที่แก้แต่ยังไม่ได้บันทึกด้วย" : "ยังไม่ขึ้นเว็บ คนอื่นยังไม่เห็น";
  previewMode(false);
  $("after-preview").showModal();
  $("pv-close").focus();
};
$("pv-phone").onclick = () => previewMode(false);
$("pv-desk").onclick = () => previewMode(true);
$("pv-close").onclick = () => $("after-preview").close();
$("after-save").onclick = () => afterSave();
$("after-show").onclick = () => afterSave(true);
$("after-hide").onclick = () => afterSave(false);

// ---------- นำเข้าจาก Scout (28 Dec 2026, แมน "ผ่าน" the mockup) ----------
// The owner pastes what GPT reads from Content Staging. "ดูผลก่อน" asks the server what would happen (nothing saved);
// the ticked run-club candidates then become Community Run drafts. The server decides again on every press.
const SCOUT_MAIN = new Set(["READY", "POSSIBLE_DUPLICATE", "BATCH_TWIN", "REPEATED_ID", "ALREADY", "RACE", "NO_DATE"]);
const SCOUT_WAIT = new Set(["POSSIBLE_DUPLICATE", "BATCH_TWIN", "REPEATED_ID"]);
const SCOUT_TAG = { READY: ["พร้อม", "ready"], POSSIBLE_DUPLICATE: ["รอตรวจ", "check"], BATCH_TWIN: ["รอตรวจ", "check"], REPEATED_ID: ["รอตรวจ", "check"], ALREADY: ["อยู่ในคิวแล้ว", "archived"] };
let scoutText = "";
const scoutDay = (d) => (d ? shortDate(d) : "ไม่ระบุวัน");
function scoutOpen(show) {
  $("scout").hidden = !show; $("scout-open").setAttribute("aria-expanded", String(show));
  if (show) { $("type-pick").hidden = true; $("scout-paste").focus(); } else $("scout-open").focus();
}
function scoutCount() {
  const n = document.querySelectorAll("#scout-list input[type=checkbox]:checked").length;
  $("scout-commit").textContent = "เพิ่ม " + n + " นัดเป็นฉบับร่าง"; $("scout-commit").disabled = n === 0;
}
function scoutRow(it, tick) {
  const ready = it.decision === "READY", [tag, cls] = SCOUT_TAG[it.decision] || ["ไม่เข้าคิว", "archived"];
  const li = el("li", "em-scout-row" + (ready || SCOUT_WAIT.has(it.decision) ? "" : " off"));
  const body = el(ready ? "label" : "div", "body"), head = el("span");
  head.append(el("span", "em-tag " + cls, tag), el("strong", "", it.title || it.id));
  body.append(head, el("span", "meta", (it.group || "ไม่รู้ชื่อคลับ") + " · " + scoutDay(it.date)), el("span", "why", it.reason));
  if (ready) {
    const box = el("input"); box.type = "checkbox"; box.checked = tick; box.value = it.id; box.id = "sc-" + it.id; body.htmlFor = box.id;
    box.onchange = scoutCount; li.append(box, body);
  } else li.append(el("span", "gap"), body);
  if (it.match) {
    const b = el("button", "link", it.decision === "ALREADY" ? "เปิดนัดนี้" : "เปิดนัดที่อาจซ้ำ"); b.type = "button";
    b.onclick = () => { if (!mayLeave()) return; scoutOpen(false); const ev = events.find((e) => e.id === it.match.id); if (ev) open(ev); else load(it.match.id); };
    body.append(b);
  }
  return li;
}
// Codex QA 28 Dec (P2-03): ticks start on only for a fresh check. After a save, nothing is ticked, so a second press
// can never add a run the owner had left unticked.
function scoutShow(d, tick = true) {
  const main = d.items.filter((i) => SCOUT_MAIN.has(i.decision)), rest = d.items.filter((i) => !SCOUT_MAIN.has(i.decision));
  const by = (k) => d.items.filter((i) => i.decision === k).length;
  const wait = by("POSSIBLE_DUPLICATE") + by("BATCH_TWIN") + by("REPEATED_ID"), held = d.items.length - by("READY") - by("ALREADY") - wait;
  $("scout-summary").textContent = d.items.length + " นัด" + (d.receipt ? "จากรอบ " + d.receipt : "") + " · พร้อม " + by("READY") +
    " · อยู่ในคิวแล้ว " + by("ALREADY") + " · รอตรวจ " + wait + " · ไม่เข้าคิว " + held;
  $("scout-list").replaceChildren(...main.map((i) => scoutRow(i, tick)));
  if (!main.length) $("scout-list").append(el("li", "em-scout-row off", "ไม่มีนัดวิ่งของคลับในข้อมูลนี้"));
  $("scout-rest").replaceChildren(...rest.map((i) => scoutRow(i, tick)));
  $("scout-more").hidden = !rest.length; $("scout-more-sum").textContent = "ดูอีก " + rest.length + " นัดที่ไม่เข้าคิว";
  $("scout-result").hidden = false; scoutCount();
}
async function scoutCheck(quiet, tick = true) {
  const text = $("scout-paste").value;
  if (!text.trim()) { msg("วางข้อมูลจาก Scout ก่อน", true); $("scout-paste").focus(); return; }
  const b = $("scout-check"); b.disabled = true; b.textContent = "กำลังตรวจ…";
  try { const d = await api(BASE + "/scout/preview", { method: "POST", body: { text } }); scoutText = text; scoutShow(d, tick); if (!quiet) msg(""); }
  catch (e) { $("scout-result").hidden = true; fail(e); }
  finally { b.disabled = false; b.textContent = "ดูผลก่อน"; }
}
async function scoutCommit() {
  const ids = [...document.querySelectorAll("#scout-list input[type=checkbox]:checked")].map((b) => b.value);
  if (!ids.length || $("scout-paste").value !== scoutText) return;
  const b = $("scout-commit"); b.disabled = true; b.textContent = "กำลังเพิ่ม…";
  try {
    const d = await api(BASE + "/scout/commit", { method: "POST", body: { text: scoutText, ids } });
    const skip = d.skipped.length ? " · ไม่ได้เพิ่ม " + d.skipped.length + " นัด (" + [...new Set(d.skipped.map((s) => s.reason))].join(", ") + ")" : "";
    await load(); await scoutCheck(true, false);
    msg("เพิ่ม " + d.made.length + " นัดเป็นฉบับร่างแล้ว" + skip, d.made.length === 0);
  } catch (e) { fail(e); scoutCount(); }
}
$("scout-open").onclick = () => scoutOpen($("scout").hidden);
$("scout-close").onclick = () => scoutOpen(false);
$("scout-check").onclick = () => scoutCheck(false);
$("scout-commit").onclick = scoutCommit;
// Changed text after a check: the old list no longer matches, so it goes until "ดูผลก่อน" again.
$("scout-paste").oninput = () => { if (!$("scout-result").hidden && $("scout-paste").value !== scoutText) { $("scout-result").hidden = true; } };
$("new").addEventListener("click", () => { $("scout").hidden = true; $("scout-open").setAttribute("aria-expanded", "false"); });
// [Claude] 2 Jan 2027: picking a Routes page fills distance and climb from that route's GPX; he can still change them.
$("routeSlug")?.addEventListener("change", (e) => { const o = e.target.selectedOptions[0]; if (!o || !o.value) return; $("distanceKm").value = o.dataset.km; $("elevationM").value = o.dataset.up; });
