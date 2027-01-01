// [Claude] 1 Jan 2027. The owner edits a Journal article's text himself (mockup "ภาพจำลอง: จุดโฟกัสภาพปก และช่องแก้บทความ Journal",
// แมน "เริ่มทำ" 16:58). Drafts and articles on the website alike; a published one changes on the website when he confirms.
// A field he changed keeps his words when the writer sends a newer draft; the writer's text waits beside it.
import { api, el, errText } from "./common.mjs";

const JBASE = "/api/admin/journal";
export const FIELD_NAME = { title: "หัวเรื่อง", teaser: "ข้อความโปรย", summary: "ย่อหน้าเปิด", takeaways: "สรุปสั้น", sections: "หัวข้อในบทความ", norxNote: "NORX Notes", sources: "แหล่งที่มา" };
const ORDER = ["title", "teaser", "summary", "takeaways", "sections", "norxNote", "sources"];
const same = (x, y) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null);
const btn = (text, cls, fn) => { const b = el("button", cls, text); b.type = "button"; b.addEventListener("click", fn); return b; };

/** The seven fields the owner edits, from a stored article. */
export function modelOf(a) {
  return {
    title: a.title || "", teaser: a.teaser || "", summary: a.summary || "",
    takeaways: (a.takeaways || []).slice(), sections: (a.sections || []).map((s) => ({ heading: s.heading || "", body: s.body || "" })),
    norxNote: a.norxNote || "", sources: (a.sources || []).map((s) => ({ name: s.name || "", url: s.url || "", note: s.note || "" }))
  };
}
/** What the writer last sent for each field (his words where the owner changed one). */
export function writerModel(a) { return modelOf({ ...a, ...(a.writerVersion || {}) }); }
/** Fields that differ between two models, in screen order. */
export function changedFields(m, base) { return ORDER.filter((k) => !same(m[k], base[k])); }
/** Problems the server would refuse, said before sending (same rules as journal.readEdit). */
export function problems(m) {
  const bad = {}, t = (v) => String(v || "").trim();
  if (!t(m.title)) bad.title = "ใส่หัวเรื่อง";
  if (!t(m.teaser)) bad.teaser = "ใส่ข้อความโปรย";
  // 1 Jan 2027: สรุปสั้น and NORX Notes may be left out (แมน's own articles have neither).
  if (m.takeaways.length && (m.takeaways.length < 3 || m.takeaways.length > 5 || m.takeaways.some((x) => !t(x)))) bad.takeaways = "สรุปสั้นต้องมี 3 ถึง 5 ข้อ ไม่มีข้อว่าง หรือลบให้หมดถ้าไม่ใช้";
  if (!m.sections.length || m.sections.length > 8 || m.sections.some((s) => !t(s.heading) || !t(s.body))) bad.sections = "ทุกหัวข้อต้องมีชื่อและเนื้อหา (1 ถึง 8 หัวข้อ)";
  if (!m.sources.length || m.sources.some((s) => !t(s.name) || !/^https:\/\/\S+$/.test(t(s.url)))) bad.sources = "ทุกแหล่งต้องมีชื่อ และลิงก์ที่ขึ้นต้นด้วย https://";
  return bad;
}
const listText = (k, v) => k === "sections" ? v.map((s) => s.heading + "\n" + s.body).join("\n\n")
  : k === "takeaways" ? v.map((x) => "- " + x).join("\n") : k === "sources" ? v.map((s) => s.name + " " + s.url).join("\n") : String(v || "");

let seq = 0;
/**
 * The editor for one article card (it = the card from the server). live = the article is on the website.
 * render(a) draws the whole article as in the inbox; onSaved(card) after a save; onClose() when he leaves without saving.
 */
export function articleEditor(it, { live, render, onSaved, onClose }) {
  const n = ++seq, a = it.article || {}, start = modelOf(a), writer = writerModel(a);
  const changedByWriter = new Set(Array.isArray(a.writerChangedOwned) ? a.writerChangedOwned : []);
  let m = modelOf(a), tab = "edit", tried = false, busy = false, confirm = false, focusAfter = "";
  const wrap = el("section", "ib-ed"); wrap.setAttribute("aria-label", "แก้บทความ " + (a.title || ""));
  const head = el("div", "ib-ed-head");
  head.append(el("span", "ib-tag" + (live ? " live" : ""), live ? "แสดงบนเว็บอยู่" : "ร่างรอตรวจ"),
    el("span", "ib-hint", live ? "กดบันทึกแล้ว เว็บเปลี่ยนเป็นฉบับใหม่ทันที" : "บันทึกแล้วยังเป็นร่าง ยังไม่มีใครเห็น"));
  const mine = ORDER.filter((k) => !same(start[k], writer[k]));
  const banner = el("div", "ib-ed-banner"); banner.setAttribute("role", "status");
  if (changedByWriter.size && mine.length) banner.append(el("strong", "", "นักเขียนส่งร่างใหม่มา"),
    el("span", "", " ช่องที่แมนแก้เอง " + mine.length + " ช่องยังเป็นของแมนตามเดิม ช่องอื่นเปลี่ยนตามร่างใหม่แล้ว ดูของนักเขียนได้ใต้ช่องที่ติดป้าย แก้เอง"));
  else banner.hidden = true;

  const tabs = el("div", "ib-seg ib-ed-tabs"); tabs.setAttribute("role", "group"); tabs.setAttribute("aria-label", "มุมมอง");
  const tEdit = btn("แก้ไข", "", () => { tab = "edit"; draw(); }), tPrev = btn("ดูตัวอย่าง", "", () => { tab = "prev"; draw(); });
  tabs.append(tEdit, tPrev);
  const grid = el("div", "ib-ed-grid"), form = el("div", "ib-ed-form"), prev = el("div", "ib-ed-prev");
  form.id = "ed-form-" + n; prev.id = "ed-prev-" + n;
  tEdit.setAttribute("aria-controls", form.id); tPrev.setAttribute("aria-controls", prev.id);
  grid.append(form, prev);
  const confirmBox = el("div", "ib-ed-confirm"); confirmBox.hidden = true;
  const bar = el("div", "ib-ed-bar"), barText = el("p", "ib-ed-bartext"); barText.setAttribute("role", "status");
  const err = el("p", "ib-warn"); err.setAttribute("role", "alert"); err.hidden = true;
  const acts = el("div", "ib-acts");
  bar.append(barText, err, acts);
  wrap.append(head, banner, tabs, grid, confirmBox, bar);

  const set = (k, v) => { m = { ...m, [k]: v }; draw(); };
  const guard = (e) => { if (changedFields(m, start).length && !busy) { e.preventDefault(); e.returnValue = ""; } };
  window.addEventListener("beforeunload", guard);
  const close = (fn) => { window.removeEventListener("beforeunload", guard); fn(); };

  // ---- one labelled field with its "แก้เอง" tag and the writer's text ----
  const ownEls = {};
  function fieldHead(k, id) {
    const top = el("div", "ib-ed-lab");
    if (id) { const l = el("label", "f", FIELD_NAME[k]); l.htmlFor = id; top.append(l); }
    const tag = el("span", "ib-tag ink", "แก้เอง"), rev = btn("คืนเป็นของนักเขียน", "ib-link", () => { focusAfter = id || ""; set(k, structuredClone(writer[k])); });
    top.append(tag, rev); ownEls[k] = [tag, rev];
    return top;
  }
  function writerNote(k) {
    if (!changedByWriter.has(k) || same(m[k], writer[k])) return null;
    const box = el("div", "ib-ed-writer");
    box.append(el("p", "ib-art-lab", "ร่างใหม่ของนักเขียนเขียนว่า"), el("p", "ib-ed-wtext", listText(k, writer[k])),
      btn("ใช้ของนักเขียน", "secondary", () => set(k, structuredClone(writer[k]))));
    return box;
  }
  // Each field's error line is always there (hidden), so it can come and go while he types without redrawing the field.
  const errEls = {};
  function errLine(k, input) { const p = el("p", "ib-warn"); p.id = "ed-err-" + n + "-" + k; p.hidden = true; errEls[k] = { p, input }; return p; }
  function showErrors() {
    const b = tried ? problems(m) : {};
    for (const [k, { p, input }] of Object.entries(errEls)) {
      p.hidden = !b[k]; p.textContent = b[k] || "";
      if (input) { if (b[k]) { input.setAttribute("aria-invalid", "true"); input.setAttribute("aria-describedby", p.id); } else { input.removeAttribute("aria-invalid"); input.removeAttribute("aria-describedby"); } }
    }
    if (!Object.keys(b).length) err.hidden = true;
  }
  function textField(k, rows, help) {
    const w = el("div", "ib-ed-field"), id = "ed-" + n + "-" + k;
    const input = rows === 1 ? el("input") : el("textarea"); input.id = id;
    if (rows === 1) input.type = "text"; else input.rows = rows;
    input.value = m[k]; input.addEventListener("input", () => { m = { ...m, [k]: input.value }; refresh(); });
    w.append(fieldHead(k, id)); if (help) w.append(el("p", "ib-hint", help)); w.append(input, errLine(k, input));
    const wn = writerNote(k); if (wn) w.append(wn);
    return w;
  }
  function takeawaysField() {
    const w = el("fieldset", "ib-ed-field ib-ed-set"), lg = el("legend", "f", FIELD_NAME.takeaways + " (3 ถึง 5 ข้อ หรือไม่ใส่)");
    w.append(lg, fieldHead("takeaways"));
    w.append(el("p", "ib-hint", m.takeaways.length ? "กล่องข้อสั้นๆ ข้างบทความบนเว็บ ลบให้หมดถ้าไม่ใช้" : "ไม่มีสรุปสั้น บทความบนเว็บจะไม่มีกล่องนี้"));
    m.takeaways.forEach((t, i) => {
      const row = el("div", "ib-ed-row"), id = "ed-" + n + "-tk-" + i, l = el("label", "ib-sr", "ข้อ " + (i + 1)); l.htmlFor = id;
      const input = el("input"); input.type = "text"; input.id = id; input.value = t;
      input.addEventListener("input", () => { const arr = m.takeaways.slice(); arr[i] = input.value; m = { ...m, takeaways: arr }; refresh(); });
      const del = btn("ลบ", "secondary danger-text", () => { focusAfter = "ed-" + n + "-tk-" + Math.max(0, i - 1); set("takeaways", m.takeaways.filter((_, j) => j !== i)); });
      del.setAttribute("aria-label", "ลบสรุปข้อ " + (i + 1)); 
      row.append(l, input, del); w.append(row);
    });
    const add = btn("เพิ่มข้อ", "secondary", () => { focusAfter = "ed-" + n + "-tk-" + m.takeaways.length; set("takeaways", m.takeaways.concat([""])); }); add.disabled = m.takeaways.length >= 5; w.append(add);
    w.append(errLine("takeaways"));
    const wn = writerNote("takeaways"); if (wn) w.append(wn);
    return w;
  }
  function sectionsField() {
    const w = el("fieldset", "ib-ed-field ib-ed-set"); w.append(el("legend", "f", FIELD_NAME.sections));
    w.append(fieldHead("sections"));
    // Buttons read m.sections when pressed, not this draw's copy: typing updates m without a redraw (Codex #132 P2).
    const secs = m.sections, put = (arr) => set("sections", arr);
    secs.forEach((s, i) => {
      const box = el("div", "ib-ed-sec"), bar = el("div", "ib-ed-sechead");
      bar.append(el("span", "ib-art-num", "หัวข้อ " + (i + 1)));
      const moves = el("div", "ib-acts");
      const up = btn("ขึ้น", "secondary", () => { focusAfter = "ed-" + n + "-sh-" + (i - 1); const a2 = m.sections.slice(); [a2[i - 1], a2[i]] = [a2[i], a2[i - 1]]; put(a2); });
      const down = btn("ลง", "secondary", () => { focusAfter = "ed-" + n + "-sh-" + (i + 1); const a2 = m.sections.slice(); [a2[i + 1], a2[i]] = [a2[i], a2[i + 1]]; put(a2); });
      const del = btn("ลบ", "secondary danger-text", () => { focusAfter = "ed-" + n + "-sh-" + Math.max(0, i - 1); put(m.sections.filter((_, j) => j !== i)); });
      up.disabled = i === 0; down.disabled = i === secs.length - 1; del.disabled = secs.length <= 1;
      up.setAttribute("aria-label", "ย้ายหัวข้อ " + (i + 1) + " ขึ้น"); down.setAttribute("aria-label", "ย้ายหัวข้อ " + (i + 1) + " ลง"); del.setAttribute("aria-label", "ลบหัวข้อ " + (i + 1));
      moves.append(up, down, del); bar.append(moves); box.append(bar);
      const hid = "ed-" + n + "-sh-" + i, bid = "ed-" + n + "-sb-" + i;
      const hl = el("label", "f", "ชื่อหัวข้อ"); hl.htmlFor = hid; const h = el("input"); h.type = "text"; h.id = hid; h.value = s.heading;
      const bl = el("label", "f", "เนื้อหา"); bl.htmlFor = bid; const b = el("textarea"); b.id = bid; b.rows = 6; b.value = s.body;
      h.addEventListener("input", () => { m = { ...m, sections: m.sections.map((x, j) => (j === i ? { ...x, heading: h.value } : x)) }; refresh(); });
      b.addEventListener("input", () => { m = { ...m, sections: m.sections.map((x, j) => (j === i ? { ...x, body: b.value } : x)) }; refresh(); });
      box.append(hl, h, bl, el("p", "ib-hint", "เว้นบรรทัดว่างเพื่อขึ้นย่อหน้าใหม่ บรรทัดที่ขึ้นต้นด้วย - เป็นข้อ"), b);
      w.append(box);
    });
    const add = btn("เพิ่มหัวข้อ", "secondary", () => { focusAfter = "ed-" + n + "-sh-" + m.sections.length; put(m.sections.concat([{ heading: "", body: "" }])); }); add.disabled = secs.length >= 8; w.append(add);
    w.append(errLine("sections"));
    const wn = writerNote("sections"); if (wn) w.append(wn);
    return w;
  }
  function sourcesField() {
    const w = el("fieldset", "ib-ed-field ib-ed-set"); w.append(el("legend", "f", FIELD_NAME.sources));
    w.append(fieldHead("sources"));
    m.sources.forEach((s, i) => {
      const box = el("div", "ib-ed-sec"), nid = "ed-" + n + "-sn-" + i, uid = "ed-" + n + "-su-" + i;
      const nl = el("label", "f", "ชื่อแหล่ง " + (i + 1)); nl.htmlFor = nid; const nm = el("input"); nm.type = "text"; nm.id = nid; nm.value = s.name;
      const ul = el("label", "f", "ลิงก์"); ul.htmlFor = uid; const u = el("input"); u.type = "url"; u.id = uid; u.value = s.url; u.inputMode = "url"; u.autocomplete = "off";
      nm.addEventListener("input", () => { m = { ...m, sources: m.sources.map((x, j) => (j === i ? { ...x, name: nm.value } : x)) }; refresh(); });
      u.addEventListener("input", () => { m = { ...m, sources: m.sources.map((x, j) => (j === i ? { ...x, url: u.value } : x)) }; refresh(); });
      const del = btn("ลบ", "secondary danger-text", () => { focusAfter = "ed-" + n + "-sn-" + Math.max(0, i - 1); set("sources", m.sources.filter((_, j) => j !== i)); });
      del.setAttribute("aria-label", "ลบแหล่งที่มา " + (i + 1)); del.disabled = m.sources.length <= 1;
      box.append(nl, nm, ul, u, del); w.append(box);
    });
    const add = btn("เพิ่มแหล่งที่มา", "secondary", () => { focusAfter = "ed-" + n + "-sn-" + m.sources.length; set("sources", m.sources.concat([{ name: "", url: "https://", note: "" }])); }); add.disabled = m.sources.length >= 12; w.append(add);
    w.append(errLine("sources"));
    const wn = writerNote("sources"); if (wn) w.append(wn);
    return w;
  }
  function drawForm() {
    form.replaceChildren(
      textField("title", 1), textField("teaser", 2, "บรรทัดใต้ชื่อ บนการ์ดหน้า Journal และหัวบทความ"),
      textField("summary", 4, "ย่อหน้าแรกใต้ภาพปก ไม่ใส่ก็ได้"), takeawaysField(), sectionsField(),
      textField("norxNote", 4, "กล่องดำท้ายบทความ ไม่ใส่ก็ได้"), sourcesField());
  }
  function drawPreview() {
    const view = { ...a, ...m, summary: m.summary.trim() || null };
    prev.replaceChildren(el("p", "ib-art-lab", "ตัวอย่างบทความ"), el("h3", "ib-title", view.title || "ยังไม่มีหัวเรื่อง"), el("p", "ib-meta", view.teaser), render(view));
  }
  // The bar, the buttons and the preview follow every key press; the form itself is redrawn only on a structural change.
  function refresh() {
    const changed = changedFields(m, start), probs = problems(m);
    for (const [k, els] of Object.entries(ownEls)) { const own = !same(m[k], writer[k]); for (const x of els) x.hidden = !own; }
    if (tried && !Object.keys(probs).length) tried = false;
    showErrors();
    barText.textContent = busy ? "กำลังบันทึก…" : changed.length ? "ยังไม่ได้บันทึก: " + changed.map((k) => FIELD_NAME[k]).join(", ") : live ? "ตรงกับที่แสดงบนเว็บตอนนี้" : "ยังไม่ได้แก้อะไร";
    acts.replaceChildren();
    const save = btn(live ? "บันทึกและเปลี่ยนบนเว็บ" : "บันทึกร่าง", "ib-ed-save", trySave); save.disabled = busy || !changed.length;
    if (changed.length) acts.append(btn("ทิ้งที่แก้", "secondary", () => { m = modelOf(a); tried = false; err.hidden = true; confirm = false; draw(); }));
    acts.append(save, btn("ปิด", "secondary", () => {
      if (changed.length && !window.confirm("ทิ้งที่แก้ไว้ แล้วปิดใช่ไหม")) return; close(onClose); }));
    if (!changed.length) confirm = false;
    drawConfirm(changed);
    if (tab === "prev" || window.matchMedia("(min-width: 900px)").matches) drawPreview();
  }
  function drawConfirm(changed) {
    confirmBox.hidden = !confirm;
    if (!confirm) return confirmBox.replaceChildren();
    const h = el("p", "ib-ed-confirm-h", "เปลี่ยนบทความบนเว็บตอนนี้เลยไหม"); h.id = "ed-cf-" + n; h.tabIndex = -1;
    confirmBox.setAttribute("role", "group"); confirmBox.setAttribute("aria-labelledby", h.id);
    const yes = btn("ยืนยัน เปลี่ยนบนเว็บ", "", () => send()); yes.disabled = busy;
    confirmBox.replaceChildren(h, el("p", "", "คนอ่านจะเห็นฉบับใหม่ทันที ส่วนที่เปลี่ยน: " + changed.map((k) => FIELD_NAME[k]).join(", ")),
      (() => { const r = el("div", "ib-acts"); r.append(yes, btn("กลับไปแก้", "secondary", () => { confirm = false; refresh(); })); return r; })());
  }
  function trySave() {
    err.hidden = true;
    if (Object.keys(problems(m)).length) {
      tried = true; tab = "edit"; draw();
      err.hidden = false; err.textContent = "ยังบันทึกไม่ได้ ดูช่องที่มีข้อความสีแดง";
      form.querySelector("[aria-invalid=true], .ib-warn")?.scrollIntoView({ block: "center" });
      form.querySelector("[aria-invalid=true]")?.focus();
      return;
    }
    if (live) { confirm = true; refresh(); confirmBox.querySelector("[tabindex='-1']")?.focus(); return; }
    send();
  }
  // While the save is on its way nothing can be typed or moved, so what is sent is exactly what is on screen (Codex #132 P2).
  const lock = (on) => { for (const x of wrap.querySelectorAll("input, textarea, button")) x.disabled = on; wrap.setAttribute("aria-busy", String(on)); };
  async function send() {
    busy = true; refresh(); lock(true);
    try {
      const fields = { ...m, summary: m.summary.trim(), takeaways: m.takeaways.map((x) => x.trim()) };
      const r = await api(JBASE + "/" + encodeURIComponent(it.articleId) + "/edit", { method: "POST", body: { fields, revision: it.revision } });
      busy = false; close(() => onSaved(r, live));
    } catch (e) { busy = false; confirm = false; lock(false); draw(); err.hidden = false; err.textContent = e.userMessage || errText(e); }
  }
  function draw() {
    // Keep the place: the field that had focus (or the first field of the same block) gets it back after the redraw.
    const had = document.activeElement && wrap.contains(document.activeElement) ? document.activeElement.id : "";
    drawForm();
    const want = focusAfter || had; focusAfter = "";
    if (want) document.getElementById(want)?.focus();
    tEdit.setAttribute("aria-pressed", String(tab === "edit")); tPrev.setAttribute("aria-pressed", String(tab === "prev"));
    wrap.dataset.tab = tab;
    refresh();
    if (tab === "prev") drawPreview();
  }
  draw();
  return wrap;
}
