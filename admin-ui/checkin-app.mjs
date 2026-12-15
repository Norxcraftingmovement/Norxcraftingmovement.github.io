// Check-in desk on a phone: a list like the printed sheet (number, full name, nickname, one tick).
// One tap ticks (or unticks) a person straight away; saving happens in the background and is retried while the
// signal is weak. Changes still waiting to be sent are kept on this phone only until they reach the server
// (a walk-in's name is among them until then), so nothing is lost if the page closes.
// Extras, when the event database has them: a "received the give-away" tick and people registered at the venue.
// Built for a queue at the table: type part of a name, tap once, the search clears for the next person.
const SLUG = "move-kids-2026";
const API = "/api/admin/checkin/" + SLUG;
const QKEY = "norx-checkin-queue-v2:" + SLUG;
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const MK = /^MK-[A-F0-9]{12}$/, WK = /^WK-[A-F0-9]{12}$/;

let server = [], extras = false, giftLabel = null, loaded = false, filter = "all", query = "", flushing = false, retryTimer = 0, toastTimer = 0, undo = null, online = true;
let queue = readQueue();

function validOp(o) {
  if (!o || typeof o !== "object" || typeof o.t !== "number") return false;
  if (o.k === "arrive" || o.k === "gift") return (MK.test(o.ref) || WK.test(o.ref)) && typeof o.v === "boolean";
  if (o.k === "walkin") return WK.test(o.ref) && typeof o.name === "string" && typeof o.nick === "string" && typeof o.gift === "boolean";
  if (o.k === "walkin-remove") return WK.test(o.ref);
  return false;
}
function readQueue() { try { const v = JSON.parse(localStorage.getItem(QKEY) || "[]"); return Array.isArray(v) ? v.filter(validOp) : []; } catch { return []; } }
function saveQueue() { try { queue.length ? localStorage.setItem(QKEY, JSON.stringify(queue)) : localStorage.removeItem(QKEY); } catch {} }

// What the desk sees = the server's list with the changes still waiting to be sent applied on top.
function view() {
  const rows = server.map((r) => ({ ...r }));
  for (const o of queue) {
    const r = rows.find((x) => x.ref === o.ref);
    if (o.k === "arrive" && r) { r.at = o.v ? (r.at || o.t) : null; if (!o.v) { r.gift = null; r.self = false; } }
    else if (o.k === "gift" && r) { r.gift = o.v ? (r.gift || o.t) : null; if (o.v) r.at = r.at || o.t; }
    else if (o.k === "walkin" && !r) rows.push({ ref: o.ref, name: o.name, nick: o.nick, at: o.t, gift: o.gift ? o.t : null, walkin: true, no: rows.filter((x) => x.walkin).length + 1 });
    else if (o.k === "walkin-remove" && r) rows.splice(rows.indexOf(r), 1);
  }
  return rows;
}
const waiting = (ref) => queue.some((o) => o.ref === ref);

// D1 CURRENT_TIMESTAMP is UTC "YYYY-MM-DD HH:MM:SS"; show Bangkok time.
const hhmm = (at) => {
  if (!at) return "";
  const d = typeof at === "number" ? new Date(at) : new Date(String(at).replace(" ", "T") + "Z");
  return isNaN(d) ? "" : d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });
};
const fold = (s) => String(s || "").toLowerCase().normalize("NFC").replace(/[\s.​-‍]/g, "");
const label = (r) => r.nick || r.name;
const numberOf = (r) => (r.walkin ? "ห" : "") + r.no;

function matches(r) {
  if (!query) return true;
  if (/^\d+$/.test(query)) return !r.walkin && String(r.no) === String(Number(query));
  const q = fold(query);
  return fold(r.nick).includes(q) || fold(r.name).includes(q);
}
function counts(rows) {
  const online = rows.filter((r) => !r.walkin), walk = rows.filter((r) => r.walkin);
  const arrived = online.filter((r) => r.at).length, walkins = walk.filter((r) => r.at).length;
  return { registered: online.length, arrived, notArrived: online.length - arrived, walkins, present: arrived + walkins, gifts: rows.filter((r) => r.at && r.gift).length, selfCheckins: online.filter((r) => r.at && r.self).length };
}

function render() {
  const rows = view(), s = counts(rows);
  $("ci-arrived").textContent = s.arrived; $("ci-total").textContent = s.registered;
  $("ci-meter-fill").style.width = s.registered ? (s.arrived / s.registered * 100).toFixed(1) + "%" : "0";
  const stats = [];
  if (extras) stats.push("หน้างาน +" + s.walkins, "รวมมา " + s.present + " คน");
  if (s.selfCheckins) stats.push("สแกนเอง " + s.selfCheckins);
  if (giftLabel) stats.push("รับ" + giftLabel + " " + s.gifts);
  $("ci-stats").textContent = stats.join(" · "); $("ci-stats").hidden = !stats.length;
  $("ci-n-all").textContent = rows.length; $("ci-n-wait").textContent = s.notArrived; $("ci-n-here").textContent = s.present; $("ci-n-walk").textContent = s.walkins;
  $("ci-f-walk").hidden = !extras; $("ci-walkin").hidden = !extras;
  const keep = (r) => filter === "all" || (filter === "wait" ? !r.at && !r.walkin : filter === "here" ? !!r.at : r.walkin);
  const shown = rows.filter((r) => matches(r) && keep(r));
  // People still to come stay on top; ticked people move below a divider, still visible to untick.
  const wait = shown.filter((r) => !r.at), here = shown.filter((r) => r.at);
  const parts = wait.map(item);
  if (here.length) { if (wait.length) parts.push(el("li", "ci-divider", "มาแล้ว " + here.length + " คน")); parts.push(...here.map(item)); }
  $("ci-list").replaceChildren(...parts);
  const empty = $("ci-empty");
  empty.hidden = !loaded || shown.length > 0;
  empty.textContent = query ? "ไม่พบ \"" + query + "\" ลองพิมพ์แค่บางส่วนของชื่อ หรือเลขลำดับ" : filter === "wait" ? "มาครบทุกคนแล้ว" : filter === "here" ? "ยังไม่มีใครเช็กอิน" : filter === "walk" ? "ยังไม่มีคนลงหน้างาน" : "ยังไม่มีผู้สมัคร";
  syncLine();
}

function item(r) {
  const li = el("li", "ci-item" + (giftLabel ? " has-gift" : "")), b = el("button", "ci-row" + (r.at ? " is-here" : ""));
  b.type = "button"; b.setAttribute("aria-pressed", r.at ? "true" : "false");
  b.setAttribute("aria-label", numberOf(r) + " " + r.name + (r.nick ? " (" + r.nick + ")" : "") + (r.at ? " มาแล้ว " + hhmm(r.at) : " ยังไม่มา"));
  const names = el("span", "ci-names"), top = el("span", "ci-nick", r.nick || "—");
  names.append(top, el("span", "ci-name", r.name));
  const tags = el("span", "ci-tags");
  if (r.walkin) tags.append(el("span", "ci-tag walk", "หน้างาน"));
  if (r.self && r.at) tags.append(el("span", "ci-tag", "สแกนเอง"));
  if (tags.childNodes.length) names.append(tags);
  const tick = el("span", "ci-tick");
  tick.append(el("span", "ci-mark", r.at ? "✓" : ""));
  if (r.at) tick.append(el("span", "ci-time", hhmm(r.at)));
  if (waiting(r.ref)) tick.append(el("span", "ci-wait", "รอส่ง"));
  b.append(el("span", "ci-no", numberOf(r)), names, tick);
  b.onclick = () => toggle(r);
  li.append(b);
  if (giftLabel) {
    const g = el("button", "ci-gift" + (r.gift ? " is-got" : ""), r.gift ? "✓ " + giftLabel : giftLabel);
    g.type = "button"; g.setAttribute("aria-pressed", r.gift ? "true" : "false");
    g.setAttribute("aria-label", (r.gift ? "เอาออก: " : "ติ๊ก: ") + label(r) + " รับ" + giftLabel + "แล้ว");
    g.onclick = () => giftToggle(r);
    li.append(g);
  }
  return li;
}

const snap = (rows, refs) => refs.map((ref) => { const r = rows.find((x) => x.ref === ref); return { ref, at: !!r?.at, gift: !!r?.gift }; });
function push(...ops) { const t = Date.now(); for (const o of ops) queue.push({ ...o, t }); saveQueue(); render(); flush(); }
function buzz(on) { if (navigator.vibrate) try { navigator.vibrate(on ? 30 : [20, 40, 20]); } catch {} }

function toggle(r) {
  const v = !r.at;
  undo = { restore: snap(view(), [r.ref]) };
  push({ k: "arrive", ref: r.ref, v });
  buzz(v);
  toast(v ? "✓ " + label(r) + " มาแล้ว" : "เอา " + label(r) + " ออกแล้ว");
  nextPerson(v);
}
// After a tick from a search, clear it and put the cursor back so the next name can be typed at once.
function nextPerson(ticked) {
  if (!ticked || !query) return;
  query = ""; $("ci-q").value = ""; $("ci-clear").hidden = true; render();
  $("ci-q").focus({ preventScroll: true }); scrollTo({ top: 0 });
}
function giftToggle(r) {
  const v = !r.gift;
  undo = { restore: snap(view(), [r.ref]) };
  push({ k: "gift", ref: r.ref, v });
  buzz(v);
  toast(v ? "✓ " + label(r) + " รับ" + giftLabel + "แล้ว" + (r.at ? "" : " (ติ๊กมาแล้วให้ด้วย)") : "เอาการรับ" + giftLabel + "ของ " + label(r) + " ออกแล้ว");
  nextPerson(v && !r.at);
}
// Undo puts every person the last action touched back the way they were.
function runUndo() {
  if (!undo) return;
  const u = undo; undo = null;
  const ops = [];
  if (u.remove) ops.push({ k: "walkin-remove", ref: u.remove });
  for (const s of u.restore || []) { ops.push({ k: "arrive", ref: s.ref, v: s.at }); if (giftLabel) ops.push({ k: "gift", ref: s.ref, v: s.gift }); }
  push(...ops);
  toast("เลิกทำแล้ว", false);
}

function toast(text, canUndo = true) {
  $("ci-toast-text").textContent = text;
  $("ci-undo").hidden = !canUndo || !undo;
  $("ci-toast").hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $("ci-toast").hidden = true; }, 6000);
}
$("ci-undo").onclick = runUndo;

function syncLine() {
  const s = $("ci-sync");
  s.className = "ci-sync";
  if (!loaded) { s.textContent = online ? "กำลังโหลด…" : "ยังโหลดรายชื่อไม่ได้"; if (!online) s.classList.add("bad"); return; }
  if (queue.length) { s.textContent = (online ? "กำลังบันทึก " : "สัญญาณอ่อน รอส่ง ") + queue.length + " รายการ"; s.classList.add(online ? "busy" : "bad"); return; }
  s.textContent = online ? "บันทึกครบแล้ว" : "ออฟไลน์"; if (!online) s.classList.add("bad");
}
function notice(text) { const n = $("ci-notice"); n.hidden = !text; n.textContent = text || ""; }

function request(o) {
  if (o.k === "arrive") return ["", { ref: o.ref, arrived: o.v }];
  if (o.k === "gift") return ["/gift", { ref: o.ref, received: o.v }];
  if (o.k === "walkin") return ["/walkin", { ref: o.ref, name: o.name, nick: o.nick, gift: o.gift }];
  return ["/walkin-remove", { ref: o.ref }];
}
async function send(o) {
  const [path, body] = request(o);
  const r = await fetch(API + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin", cache: "no-store" });
  let data = null; try { data = await r.json(); } catch {}
  return { status: r.status, data };
}

// Sends waiting changes in order. A network failure keeps them and tries again; a refusal from the server drops that one.
async function flush() {
  if (flushing) return;
  flushing = true; clearTimeout(retryTimer);
  try {
    while (queue.length) {
      const o = queue[0];
      let res;
      try { res = await send(o); } catch { online = false; retryTimer = setTimeout(flush, 5000); break; }
      online = true;
      if (res.status === 403) { notice("หมดเวลาเข้าระบบ ปิดแล้วเปิดหน้านี้ใหม่เพื่อล็อกอิน (รายการที่ติ๊กไว้ยังจำอยู่ในเครื่อง)"); retryTimer = setTimeout(flush, 15000); break; }
      if (res.status >= 500 && res.data?.error !== "NOT_READY") { online = false; retryTimer = setTimeout(flush, 5000); break; }
      if (res.data?.ok) {
        const i = server.findIndex((x) => x.ref === o.ref);
        if (o.k === "walkin-remove") { if (i >= 0) server.splice(i, 1); }
        else if (i >= 0) { server[i].at = res.data.at; server[i].gift = res.data.gift; if (!res.data.at) server[i].self = false; }
        else if (o.k === "walkin") server.push({ ref: o.ref, name: o.name, nick: o.nick, at: res.data.at, gift: res.data.gift, walkin: true, no: server.filter((x) => x.walkin).length + 1 });
      } else notice("บันทึกไม่สำเร็จ 1 รายการ: " + (res.data?.message || "ข้อมูลไม่ถูกต้อง"));
      if (queue[0] === o) queue.shift();
      saveQueue();
    }
  } finally { flushing = false; render(); }
}

async function load() {
  try {
    const r = await fetch(API, { credentials: "same-origin", cache: "no-store" });
    if (r.status === 403) { online = true; notice("ต้องล็อกอินใหม่ ปิดแล้วเปิดหน้านี้อีกครั้ง"); return; }
    const data = await r.json();
    if (!r.ok || !data.ok) throw new Error("load");
    online = true;
    if (!data.connected) notice("ยังไม่ได้เชื่อมกับรายชื่อกิจกรรม");
    $("ci-event").textContent = data.title + " · เช็กอิน";
    document.title = "NORX | เช็กอิน " + data.title;
    server = data.rows; extras = !!data.extras; giftLabel = data.gift || null; loaded = true;
  } catch { online = false; if (!loaded) notice("โหลดรายชื่อไม่ได้ ตรวจสัญญาณแล้วดึงหน้าลงเพื่อโหลดใหม่"); }
  render();
}

// Register someone at the venue. The ref is made here so a retry on a weak signal never adds them twice.
const dlg = $("ci-dlg");
$("ci-walkin").onclick = () => {
  $("ci-w-name").value = ""; $("ci-w-nick").value = ""; $("ci-w-gift").checked = false; $("ci-w-err").hidden = true;
  $("ci-w-giftrow").hidden = !giftLabel; $("ci-w-giftlabel").textContent = "รับ" + (giftLabel || "") + "แล้ว";
  dlg.showModal(); $("ci-w-name").focus();
};
$("ci-w-cancel").onclick = () => dlg.close();
function addWalkin() {
  const name = $("ci-w-name").value.trim().replace(/\s+/g, " "), nick = $("ci-w-nick").value.trim().replace(/\s+/g, " ");
  if (!name) { $("ci-w-err").hidden = false; $("ci-w-name").focus(); return; }
  const hex = [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  const ref = "WK-" + hex, gift = !!giftLabel && $("ci-w-gift").checked;
  dlg.close();
  undo = { remove: ref };
  push({ k: "walkin", ref, name: name.slice(0, 120), nick: nick.slice(0, 60), gift });
  buzz(true);
  toast("✓ ลงหน้างาน: " + (nick || name));
}
$("ci-w-save").onclick = addWalkin;
for (const id of ["ci-w-name", "ci-w-nick"]) $(id).addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addWalkin(); } });

// Print a sheet like the paper one (with ticks already made), as a backup for no signal.
$("ci-print").onclick = () => {
  const rows = view(), s = counts(rows), sheet = $("ci-sheet");
  const table = (list, title) => {
    const t = el("table"), head = el("tr");
    for (const h of ["ลำดับ", "ชื่อ - สกุล", "ชื่อเล่น", "ลงทะเบียน", ...(giftLabel ? ["รับ" + giftLabel] : [])]) head.append(el("th", "", h));
    const thead = el("thead"); thead.append(head); t.append(thead);
    const body = el("tbody");
    for (const r of list) { const tr = el("tr"); tr.append(el("td", "", numberOf(r)), el("td", "", r.name), el("td", "", r.nick), el("td", "", r.at ? "✓ " + hhmm(r.at) : "")); if (giftLabel) tr.append(el("td", "", r.gift ? "✓" : "")); body.append(tr); }
    t.append(body);
    return title ? [el("h2", "", title), t] : [t];
  };
  const printed = new Date().toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
  const line = "สมัคร " + s.registered + " · มาแล้ว " + s.arrived + " · ยังไม่มา " + s.notArrived + (extras ? " · หน้างาน " + s.walkins : "") + (giftLabel ? " · รับ" + giftLabel + " " + s.gifts : "") + " · พิมพ์เมื่อ " + printed;
  const walk = rows.filter((r) => r.walkin);
  sheet.replaceChildren(el("h1", "", $("ci-event").textContent.replace(" · เช็กอิน", "")), el("p", "", line), ...table(rows.filter((r) => !r.walkin)), ...(walk.length ? table(walk, "ลงหน้างาน") : []));
  window.print();
};

$("ci-q").addEventListener("input", (e) => { query = e.target.value.trim(); $("ci-clear").hidden = !e.target.value; render(); });
$("ci-clear").onclick = () => { query = ""; $("ci-q").value = ""; $("ci-clear").hidden = true; render(); $("ci-q").focus(); };
for (const b of document.querySelectorAll(".ci-filter button")) b.onclick = () => {
  filter = b.dataset.f;
  for (const o of document.querySelectorAll(".ci-filter button")) o.setAttribute("aria-pressed", o === b ? "true" : "false");
  render();
};
addEventListener("online", () => { online = true; flush(); load(); });
addEventListener("offline", () => { online = false; render(); });
// Other phones' ticks show up within ~15 s; skipped while the page is hidden or changes are still being sent.
setInterval(() => { if (document.visibilityState === "visible" && !flushing && !queue.length && !dlg.open) load(); }, 15000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { load(); flush(); } });

load().then(() => { if (queue.length) flush(); });
