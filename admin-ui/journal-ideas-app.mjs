// [Claude] 1 Jan 2027. Article ideas (/admin/inbox/ideas/), layout approved by แมน ("ผ่าน", 1 Jan 09:53). The owner types
// an idea; the writer (Mon and Thu mornings) writes waiting ideas before any topic of its own. Each idea shows where its
// article stands. Nothing here goes on the website: an article still needs "แสดงบนเว็บ" in the inbox.
import { $, api, notice, el, errText } from "./common.mjs";
import { nextRun, rowNote } from "./journal-ideas-util.mjs";
import { setJournalCount, loadJournalCounts } from "./journal-counts.mjs";
const BASE = "/api/admin/journal/ideas";
const KINDS = [["safety", "ความปลอดภัย"], ["training", "เทคนิคและการซ้อม"], ["gear", "อุปกรณ์"], ["routes", "เส้นทาง"], ["problems", "ปัญหาที่พบบ่อย"], ["news", "ข่าววงการวิ่ง"]];
const AUTHORS = ["NORX", "แมน"];
const STATE = { waiting: "รอเขียน", review: "รอแมนตรวจ", returned: "ส่งกลับให้แก้", live: "ขึ้นเว็บแล้ว", hidden: "เอาออกจากเว็บแล้ว", rejected: "ไม่ใช้" };
const GROUP = { all: () => true, waiting: (x) => x.state === "waiting", review: (x) => x.state === "review" || x.state === "returned", live: (x) => x.state === "live" };
const FILTERS = [["all", "ทั้งหมด"], ["waiting", "รอเขียน"], ["review", "รอตรวจ"], ["live", "ขึ้นเว็บแล้ว"]];
const msg = $("notice");
let ideas = [], filter = "all", kind = null, author = "NORX", editing = null, saving = false, clean = "";
// Codex audit #07: typed text is not lost by tapping แก้ไข on another idea, and the form can't be switched while it is sending
// (same question as the run editor, admin-ui/event-manager-app.mjs).
const LEAVE = "มีที่พิมพ์ไว้ยังไม่ได้บันทึก ทิ้งแล้วเปิดเรื่องอื่นไหม";
const formSig = () => JSON.stringify([$("f-title").value.trim(), $("f-note").value.trim(), $("f-link").value.trim(), kind, author]);
const dirty = () => formSig() !== clean;
window.addEventListener("beforeunload", (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ""; } });
const btn = (text, cls, fn) => { const b = el("button", cls, text); b.type = "button"; b.addEventListener("click", fn); return b; };

function pick(box, list, current, set) {
  box.replaceChildren(...list.map(([v, t]) => { const b = btn(t, "", () => { set(current() === v && box.id === "kinds" ? null : v); pick(box, list, current, set); });
    b.setAttribute("aria-pressed", String(current() === v)); return b; }));
}
const drawChoices = () => { pick($("kinds"), KINDS, () => kind, (v) => { kind = v; }); pick($("authors"), AUTHORS.map((a) => [a, a]), () => author, (v) => { author = v; }); };

function row(x) {
  const li = el("li", "ji-row"), top = el("div", "ji-top");
  top.append(el("h3", "", x.title), el("span", "ji-st " + x.state, STATE[x.state] || x.state));
  li.append(top, el("p", "ji-meta", [x.kindName, "ในชื่อ " + x.author].filter(Boolean).join(" · ")));
  if (x.state === "waiting" && x.note) li.append(el("p", "ji-text", x.note));
  li.append(el("p", "ji-text", rowNote(x)));
  const acts = el("div", "ib-acts");
  if (x.state === "waiting") {
    acts.append(btn("แก้ไข", "", () => startEdit(x)), btn("ลบ", "", () => {
      acts.replaceChildren(el("p", "ji-text", "ลบไอเดียนี้ใช่ไหม นักเขียนจะไม่เห็นอีก"),
        btn("ลบไอเดีย", "danger", () => remove(x, acts)), btn("ยกเลิก", "", () => render()));
      acts.querySelector("button").focus(); }));
  } else if (x.state === "review" || x.state === "returned") acts.append(Object.assign(el("a", "btn", "อ่านร่าง"), { href: "/admin/inbox/?type=article" }));
  else if (x.state === "live" && x.slug) acts.append(Object.assign(el("a", "btn", "เปิดหน้าเว็บ"), { href: "/journal/" + x.slug + "/", target: "_blank", rel: "noopener" }));
  if (acts.childElementCount) li.append(acts);
  return li;
}
function render() {
  const n = (k) => ideas.filter(GROUP[k]).length;
  setJournalCount("ideas", ideas.length);
  $("filters").replaceChildren(...FILTERS.map(([k, t]) => { const b = btn(t + " " + n(k), "ib-chip", () => { filter = k; render(); }); b.setAttribute("aria-pressed", String(filter === k)); return b; }));
  const shown = ideas.filter(GROUP[filter]);
  $("summary").textContent = ideas.length ? (shown.length ? "" : "ไม่มีไอเดียในกลุ่มนี้") : "ยังไม่มีไอเดีย พิมพ์เรื่องแรกได้เลย";
  $("summary").hidden = !$("summary").textContent;
  $("ideas").replaceChildren(...shown.map(row));
}
async function load() {
  try { ideas = (await api(BASE)).ideas || []; render(); loadJournalCounts(["inbox", "live"]); }
  catch (e) { $("summary").textContent = ""; notice(msg, e.userMessage || errText(e), true); }
}
function resetForm() {
  editing = null; $("form").reset(); kind = null; author = "NORX"; drawChoices();
  $("send").textContent = "ส่งให้นักเขียน"; $("cancel-edit").hidden = true; $("form-h").textContent = "ส่งไอเดียให้นักเขียน";
  clean = formSig();
}
function startEdit(x) {
  if (saving) { notice(msg, "รอให้บันทึกเรื่องเดิมเสร็จก่อน แล้วค่อยเปิดเรื่องอื่น"); return; }
  if (editing?.id !== x.id && dirty() && !confirm(LEAVE)) return;
  editing = x; $("f-title").value = x.title; $("f-note").value = x.note || ""; $("f-link").value = x.link || "";
  kind = x.kind; author = x.author; drawChoices();
  $("send").textContent = "บันทึกการแก้"; $("cancel-edit").hidden = false; $("form-h").textContent = "แก้ไอเดีย";
  clean = formSig();
  $("form").scrollIntoView({ block: "start" }); $("f-title").focus();
}
async function remove(x, acts) {
  for (const b of acts.querySelectorAll("button")) b.disabled = true;
  try { await api(BASE + "/" + x.id + "/remove", { method: "POST", body: { revision: x.revision } }); if (editing?.id === x.id) resetForm(); notice(msg, "ลบไอเดียแล้ว: " + x.title); await load(); }
  catch (e) { notice(msg, e.userMessage || errText(e), true); await load(); }
}
$("form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const title = $("f-title").value.trim();
  if (title.length < 3) { notice(msg, "พิมพ์หัวข้อที่อยากให้เขียนก่อน", true); $("f-title").focus(); return; }
  const body = { title, note: $("f-note").value, link: $("f-link").value.trim(), kind, author };
  $("send").disabled = true; saving = true; $("form").setAttribute("aria-busy", "true");
  try {
    if (editing) { await api(BASE + "/" + editing.id, { method: "POST", body: { ...body, revision: editing.revision } }); notice(msg, "บันทึกการแก้แล้ว: " + title); }
    else { await api(BASE, { method: "POST", body }); notice(msg, "ส่งให้นักเขียนแล้ว: " + title + (nextRun() ? " นักเขียนจะหยิบ" + nextRun() : "")); }
    resetForm(); filter = "all"; await load();
  } catch (e) { notice(msg, e.userMessage || errText(e), true); }
  finally { $("send").disabled = false; saving = false; $("form").removeAttribute("aria-busy"); }
});
$("cancel-edit").addEventListener("click", () => { if (saving) return; if (dirty() && !confirm(LEAVE)) return; resetForm(); });
if (nextRun()) $("next-run").textContent = "นักเขียนหยิบไอเดียของแมนไปเขียนก่อนหัวข้ออื่น รอบถัดไปคือ" + nextRun();
drawChoices(); clean = formSig();
load();
