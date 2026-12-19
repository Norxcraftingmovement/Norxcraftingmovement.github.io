import "./back-close.mjs";
// ---- TEST PAGE: fake API first, then the real page code ----
(() => {
// TEST PAGE ONLY (website preview): made-up names, no real server, nothing leaves this phone.
// Stands in for /api/admin/checkin. Before every answer it makes one real request over the network (/robots.txt),
// so with no signal the call fails exactly as it would on the real page.
const KEY = "norx-demo-server-v1", LOGIN = "norx-demo-login-expired";
const NAMES = [["สมมติ ใจดี", "ต้น"], ["ทดลอง รักวิ่ง", "ฝน"], ["ตัวอย่าง ขึ้นดอย", "หมอก"], ["สมมุติ ชอบเทรล", ""], ["ทดสอบ วิ่งเช้า", "แดด"], ["จำลอง ใจสู้", "ภู"], ["Demo Runner", "Sam"], ["สมมติ ปีนเขา", "ดาว"]];
const seed = () => ({ rows: NAMES.map(([name, nick], i) => ({ no: i + 1, ref: "NX-" + "ABCDEFGH"[i].repeat(6), name, nick, at: null, gift: null, self: false, walkin: false })) });
const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && Array.isArray(v.rows)) return v; } catch {} return seed(); };
const save = (v) => localStorage.setItem(KEY, JSON.stringify(v));
const stamp = (t) => new Date(Number.isSafeInteger(t) && t <= Date.now() ? t : Date.now()).toISOString().slice(0, 19).replace("T", " ");
const realFetch = window.fetch.bind(window);
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json" } });
const META = { slug: "demo-run", title: "นัดซ้อมทดลอง (ชื่อสมมติ)", date: "2026-12-20", type: "practice", connected: true, extras: true, gift: null };
function counts(rows) { const on = rows.filter((r) => !r.walkin), w = rows.filter((r) => r.walkin); return { registered: on.length, arrived: on.filter((r) => r.at).length, walkins: w.filter((r) => r.at).length }; }
function showServer() { const s = load(), n = s.rows.filter((r) => r.at).length, e = document.getElementById("demo-server"); if (e) e.textContent = "ระบบทดลองบันทึกแล้ว " + n + " คน"; }
window.fetch = async (input, opts = {}) => {
  const url = new URL(typeof input === "string" ? input : input.url, location.href);
  if (!url.pathname.startsWith("/api/admin/checkin")) return realFetch(input, opts);
  await realFetch("/robots.txt?demo=" + Date.now(), { cache: "no-store", signal: opts.signal }); // throws with no signal
  if (localStorage.getItem(LOGIN) === "1") return new Response("", { status: 401 });
  const s = load(), method = (opts.method || "GET").toUpperCase();
  if (method === "GET" && url.pathname === "/api/admin/checkin") return json({ ok: true, connected: true, extras: true, events: [{ ...META, ...counts(s.rows), past: false }] });
  if (!url.pathname.startsWith("/api/admin/checkin/e/demo-run")) return json({ ok: false, error: "USER_ERROR", message: "ไม่พบกิจกรรมนี้" }, 400);
  if (method === "GET") return json({ ok: true, ...META, rows: s.rows });
  const b = JSON.parse(opts.body || "{}"), sub = url.pathname.slice("/api/admin/checkin/e/demo-run".length);
  let r = s.rows.find((x) => x.ref === b.ref);
  if (sub === "/walkin") { if (!r) { r = { no: s.rows.filter((x) => x.walkin).length + 1, ref: b.ref, name: b.name, nick: b.nick, at: stamp(b.at), gift: null, self: false, walkin: true }; s.rows.push(r); } }
  else if (sub === "/walkin-remove") { s.rows = s.rows.filter((x) => x.ref !== b.ref); save(s); showServer(); return json({ ok: true, ref: b.ref }); }
  else if (!r) return json({ ok: false, error: "NOT_FOUND", message: "ไม่พบรายชื่อนี้" }, 404);
  else if (sub === "") { r.at = b.arrived ? r.at || stamp(b.at) : null; if (!b.arrived) r.gift = null; }
  save(s); showServer();
  return json({ ok: true, ref: r.ref, at: r.at, gift: r.gift });
};
const btn = () => document.getElementById("demo-login");
const paint = () => { if (btn()) btn().textContent = "จำลองล็อกอินหมดอายุ: " + (localStorage.getItem(LOGIN) === "1" ? "เปิด" : "ปิด"); showServer(); };
document.addEventListener("click", (e) => {
  if (e.target.id === "demo-login") { localStorage.getItem(LOGIN) === "1" ? localStorage.removeItem(LOGIN) : localStorage.setItem(LOGIN, "1"); paint(); }
  if (e.target.id === "demo-reset" && confirm("ล้างข้อมูลทดลองทั้งหมดในเครื่องนี้ แล้วเริ่มใหม่?")) {
    for (const k of Object.keys(localStorage)) if (k.startsWith("norx-")) localStorage.removeItem(k);
    caches.delete("norx-checkin-offline-v1").finally(() => navigator.serviceWorker?.getRegistration("/assets/checkin-demo/").then((r) => r && r.unregister()).finally(() => location.reload()));
  }
});
paint();

})();

// Check-in desk on a phone: a list like the printed sheet (number, full name, nickname, one tick).
// A tap only ticks (or unticks) a person on this phone. Nothing is saved until staff press one Confirm button
// for everyone ticked. Ticks not yet confirmed are kept on this phone (they survive a reload or switching apps),
// a bar at the bottom keeps counting them, and leaving the page with ticks unconfirmed asks first.
// Confirmed changes are sent in the background and retried while the signal is weak; they too are kept on this
// phone until they reach the server (a walk-in's name is among them until then), so nothing is lost if the page closes.
// Works for every meetup made in the event manager (sign-ups have NX- numbers).
// Extras, when the event database has them: a "received the give-away" tick and people registered at the venue.
// Built for a queue at the table: type part of a name, tap once, the search clears for the next person.
// Which meetup: /assets/checkin-demo/?e=<slug>. Without one the page lists the meetups to pick from.
// Offline (19 Dec 2026, แมน): "เตรียมใช้ออฟไลน์" pressed once with signal keeps this page (service worker sw.js) and the
// list of this meetup (RKEY) on the phone, so the page opens and ticks work where there is no signal at all, even after
// the page was closed or the login ran out. Ticks wait on the phone and are sent by themselves when signal comes back.
const SLUG = (() => { const v = new URLSearchParams(location.search).get("e") || ""; return /^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/.test(v) ? v : ""; })();
const API = "/api/admin/checkin/e/" + SLUG;
const QKEY = "norx-checkin-queue-v2:" + SLUG;
const DKEY = "norx-checkin-draft-v1:" + SLUG;
const RKEY_PREFIX = "norx-checkin-roster-v1:", RKEY = RKEY_PREFIX + SLUG;
const SCOPE = "/assets/checkin-demo/", OFFLINE_CACHE = "norx-checkin-offline-v1";
const LOGIN_MSG = "ล็อกอินหมดอายุ ติ๊กต่อได้ตามปกติ ทุกติ๊กเก็บไว้ในเครื่อง พอมีสัญญาณ ปิดแล้วเปิดหน้านี้ใหม่เพื่อล็อกอิน แล้วระบบจะส่งให้เอง";
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const MK = /^NX-[A-HJ-NP-Z2-9]{6}$/, WK = /^WK-[A-F0-9]{12}$/;

let server = [], extras = false, giftLabel = null, loaded = false, filter = "all", query = "", flushing = false, retryTimer = 0, toastTimer = 0, undo = null, online = true;
// meta: the list's details besides the rows (kept with the saved copy). fromPhone: when the list on screen came from
// the copy on this phone, the time that copy was fetched. loginNeeded: the server asked for a new login.
let meta = null, fromPhone = 0, loginNeeded = false, offReady = false, preparing = false;
let queue = readQueue();
let drafts = readDrafts();

function validOp(o) {
  if (!o || typeof o !== "object" || typeof o.t !== "number") return false;
  if (o.k === "arrive" || o.k === "gift") return (MK.test(o.ref) || WK.test(o.ref)) && typeof o.v === "boolean";
  if (o.k === "walkin") return WK.test(o.ref) && typeof o.name === "string" && typeof o.nick === "string" && typeof o.gift === "boolean";
  if (o.k === "walkin-remove") return WK.test(o.ref);
  return false;
}
function readQueue() { try { const v = JSON.parse(localStorage.getItem(QKEY) || "[]"); return Array.isArray(v) ? v.filter(validOp) : []; } catch { return []; } }
// Ticks not yet confirmed: ref -> the state staff want ({ at, gift }).
function readDrafts() {
  try {
    const v = JSON.parse(localStorage.getItem(DKEY) || "{}"), m = new Map();
    if (v && typeof v === "object") for (const [ref, d] of Object.entries(v)) if ((MK.test(ref) || WK.test(ref)) && d && typeof d.at === "boolean" && typeof d.gift === "boolean") m.set(ref, { at: d.at, gift: d.at && d.gift });
    return m;
  } catch { return new Map(); }
}
function saveDrafts() { try { drafts.size ? localStorage.setItem(DKEY, JSON.stringify(Object.fromEntries(drafts))) : localStorage.removeItem(DKEY); } catch {} }
// The state staff will see for a person: the tick waiting for Confirm, or what is saved.
const want = (r) => drafts.get(r.ref) || { at: !!r.at, gift: !!(r.at && r.gift) };
const isDraft = (r) => drafts.has(r.ref);
// Drop drafts that already match what is saved, or for people no longer on the list.
function prune(rows) {
  let changed = false;
  for (const [ref, d] of drafts) {
    const r = rows.find((x) => x.ref === ref);
    if (!r || (d.at === !!r.at && (!giftLabel || d.gift === !!(r.at && r.gift)))) { drafts.delete(ref); changed = true; }
  }
  if (changed) saveDrafts();
}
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
  if (loaded) prune(rows);
  draftBar();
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
  syncLine(); offlineBox();
}

function item(r) {
  const w = want(r), d = isDraft(r);
  const li = el("li", "ci-item" + (giftLabel ? " has-gift" : "")), b = el("button", "ci-row" + (w.at ? " is-here" : "") + (d ? " is-draft" : ""));
  b.type = "button"; b.setAttribute("aria-pressed", w.at ? "true" : "false");
  b.setAttribute("aria-label", numberOf(r) + " " + r.name + (r.nick ? " (" + r.nick + ")" : "") + (d ? (w.at ? " ติ๊กไว้ ยังไม่ยืนยัน" : " จะเอาออก ยังไม่ยืนยัน") : r.at ? " มาแล้ว " + hhmm(r.at) : " ยังไม่มา"));
  // No nickname: the full name takes the big line, with no placeholder dash (แมน, 18 Dec 2026).
  const names = el("span", "ci-names");
  names.append(el("span", "ci-nick", r.nick || r.name));
  if (r.nick) names.append(el("span", "ci-name", r.name));
  const tags = el("span", "ci-tags");
  if (r.walkin) tags.append(el("span", "ci-tag walk", "หน้างาน"));
  if (r.self && r.at) tags.append(el("span", "ci-tag", "สแกนเอง"));
  if (tags.childNodes.length) names.append(tags);
  const tick = el("span", "ci-tick");
  tick.append(el("span", "ci-mark", w.at ? "✓" : ""));
  if (d) tick.append(el("span", "ci-draft", w.at ? "ยังไม่ยืนยัน" : "จะเอาออก"));
  else if (r.at) tick.append(el("span", "ci-time", hhmm(r.at)));
  if (!d && waiting(r.ref)) tick.append(el("span", "ci-wait", "รอส่ง"));
  b.append(el("span", "ci-no", numberOf(r)), names, tick);
  b.onclick = () => toggle(r);
  li.append(b);
  if (giftLabel) {
    const gDraft = d && w.gift !== !!(r.at && r.gift);
    const g = el("button", "ci-gift" + (w.gift ? " is-got" : "") + (gDraft ? " is-draft" : ""), w.gift ? "✓ " + giftLabel : giftLabel);
    g.type = "button"; g.setAttribute("aria-pressed", w.gift ? "true" : "false");
    g.setAttribute("aria-label", (w.gift ? "เอาออก: " : "ติ๊ก: ") + label(r) + " รับ" + giftLabel + "แล้ว");
    g.onclick = () => giftToggle(r);
    li.append(g);
  }
  return li;
}

const snap = (rows, refs) => refs.map((ref) => { const r = rows.find((x) => x.ref === ref); return { ref, at: !!r?.at, gift: !!r?.gift }; });
function push(...ops) { const t = Date.now(); for (const o of ops) queue.push({ ...o, t }); saveQueue(); render(); flush(); }
function buzz(on) { if (navigator.vibrate) try { navigator.vibrate(on ? 30 : [20, 40, 20]); } catch {} }

// A tap only changes the tick on this phone; Confirm saves them all.
function setWant(r, w) {
  const saved = { at: !!r.at, gift: !!(r.at && r.gift) };
  if (!w.at) w.gift = false;
  if (w.at === saved.at && (!giftLabel || w.gift === saved.gift)) drafts.delete(r.ref); else drafts.set(r.ref, w);
  saveDrafts(); render();
}
function toggle(r) {
  const w = want(r), at = !w.at;
  setWant(r, { at, gift: at ? w.gift : false });
  buzz(at);
  nextPerson(at);
}
// After a tick from a search, clear it and put the cursor back so the next name can be typed at once.
function nextPerson(ticked) {
  if (!ticked || !query) return;
  query = ""; $("ci-q").value = ""; $("ci-clear").hidden = true; render();
  $("ci-q").focus({ preventScroll: true }); scrollTo({ top: 0 });
}
function giftToggle(r) {
  const w = want(r), gift = !w.gift;
  setWant(r, { at: gift ? true : w.at, gift });
  buzz(gift);
  nextPerson(gift && !w.at);
}
// Confirm: one press saves every tick waiting on this phone.
function confirmAll() {
  if (!drafts.size) return;
  const rows = view(), ops = [], refs = [];
  let arrived = 0, removed = 0;
  for (const [ref, d] of drafts) {
    const r = rows.find((x) => x.ref === ref);
    if (!r) continue;
    refs.push(ref);
    if (d.at !== !!r.at) { ops.push({ k: "arrive", ref, v: d.at }); d.at ? arrived++ : removed++; }
    if (giftLabel && d.at && d.gift !== !!(r.at && r.gift)) ops.push({ k: "gift", ref, v: d.gift });
  }
  undo = { restore: snap(rows, refs) };
  drafts.clear(); saveDrafts();
  if (ops.length) push(...ops); else render();
  buzz(true);
  const parts = [];
  if (arrived) parts.push("เช็กอิน " + arrived + " คน");
  if (removed) parts.push("เอาออก " + removed + " คน");
  toast("✓ บันทึกแล้ว" + (parts.length ? " · " + parts.join(" · ") : ""));
}
function clearDrafts() {
  if (!drafts.size) return;
  undo = { drafts: new Map(drafts) };
  drafts.clear(); saveDrafts(); render();
  toast("ล้างที่ติ๊กไว้แล้ว ยังไม่ได้บันทึกอะไร");
}
function draftBar() {
  const n = drafts.size;
  $("ci-bar").hidden = !n; document.body.classList.toggle("has-bar", n > 0);
  $("ci-bar-n").textContent = n;
}
$("ci-confirm").onclick = confirmAll;
$("ci-bar-clear").onclick = clearDrafts;
addEventListener("beforeunload", (e) => { if (drafts.size) { e.preventDefault(); e.returnValue = ""; } });
// Undo puts every person the last action touched back the way they were.
function runUndo() {
  if (!undo) return;
  const u = undo; undo = null;
  if (u.drafts) { drafts = u.drafts; saveDrafts(); render(); toast("เอาที่ติ๊กไว้กลับมาแล้ว", false); return; }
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
  if (queue.length) { s.textContent = (loginNeeded ? "รอล็อกอินใหม่ รอส่ง " : online ? "กำลังบันทึก " : "ไม่มีสัญญาณ รอส่ง ") + queue.length + " รายการ"; s.classList.add(online && !loginNeeded ? "busy" : "bad"); return; }
  s.textContent = loginNeeded ? "รอล็อกอินใหม่" : !online ? (fromPhone ? "ออฟไลน์ ใช้รายชื่อในเครื่อง" : "ออฟไลน์") : fromPhone ? "ใช้รายชื่อในเครื่อง" : "บันทึกครบแล้ว";
  if (!online || loginNeeded) s.classList.add("bad");
}
function notice(text) { const n = $("ci-notice"); n.hidden = !text; n.textContent = text || ""; }

// "at": when staff confirmed it on this phone, so a tick sent later (after no signal) keeps its real time.
function request(o) {
  if (o.k === "arrive") return ["", { ref: o.ref, arrived: o.v, at: o.t }];
  if (o.k === "gift") return ["/gift", { ref: o.ref, received: o.v, at: o.t }];
  if (o.k === "walkin") return ["/walkin", { ref: o.ref, name: o.name, nick: o.nick, gift: o.gift, at: o.t }];
  return ["/walkin-remove", { ref: o.ref }];
}
// One call to the server with a time limit. A redirect (Cloudflare sends an expired login to its sign-in page) or a 401/403
// answers { login: true }; an answer that is not JSON gives data null. A network failure or the time limit throws.
async function call(url, opts = {}, ms = 10000) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { credentials: "same-origin", cache: "no-store", redirect: "manual", ...opts, signal: ac.signal });
    if (r.type === "opaqueredirect" || r.status === 401 || r.status === 403 || (r.status >= 300 && r.status < 400)) return { login: true, status: r.status, data: null };
    let data = null; try { data = await r.json(); } catch {}
    return { status: r.status, data };
  } finally { clearTimeout(t); }
}
function send(o) {
  const [path, body] = request(o);
  return call(API + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, 15000);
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
      if (res.login) { loginNeeded = true; notice(LOGIN_MSG); retryTimer = setTimeout(flush, 15000); break; }
      // Not a clear answer from the server (no JSON, busy, overloaded): keep it and try again. Only a clear refusal drops one.
      if (!res.data || res.status === 429 || (res.status >= 500 && res.data.error !== "NOT_READY")) { online = false; retryTimer = setTimeout(flush, 5000); break; }
      if (loginNeeded) { loginNeeded = false; notice(""); }
      if (res.data?.ok) {
        const i = server.findIndex((x) => x.ref === o.ref);
        if (o.k === "walkin-remove") { if (i >= 0) server.splice(i, 1); }
        else if (i >= 0) { server[i].at = res.data.at; server[i].gift = res.data.gift; if (!res.data.at) server[i].self = false; }
        else if (o.k === "walkin") server.push({ ref: o.ref, name: o.name, nick: o.nick, at: res.data.at, gift: res.data.gift, walkin: true, no: server.filter((x) => x.walkin).length + 1 });
      } else notice("บันทึกไม่สำเร็จ 1 รายการ: " + (res.data?.message || "ข้อมูลไม่ถูกต้อง"));
      if (queue[0] === o) queue.shift();
      saveQueue(); saveRoster();
    }
  } finally { flushing = false; render(); }
}

function apply(data) {
  meta = { connected: !!data.connected, slug: data.slug, title: data.title, date: data.date, type: data.type, extras: !!data.extras, gift: data.gift || null };
  if (!data.connected) notice("ยังไม่ได้เชื่อมกับรายชื่อกิจกรรม");
  $("ci-event").textContent = data.title + " · เช็กอิน";
  if (data.type === "practice") $("ci-count-label").textContent = "ลงชื่อไว้ มาแล้ว";
  document.title = "NORX | เช็กอิน " + data.title;
  server = data.rows; extras = !!data.extras; giftLabel = data.gift || null; loaded = true;
}
// The copy of this meetup's list kept on the phone (only after "เตรียมใช้ออฟไลน์"): { savedAt, data }.
function readRoster(key = RKEY) {
  try { const v = JSON.parse(localStorage.getItem(key) || "null"); return v && typeof v.savedAt === "number" && v.data && Array.isArray(v.data.rows) ? v : null; } catch { return null; }
}
// Keeps the copy current. savedAt = when the whole list last came from the server; ticks this phone sent since are in too.
function saveRoster(fresh = false, create = false) {
  if (!loaded || !meta) return;
  const old = readRoster();
  if (!old && !create) return; // not prepared for offline on this phone: keep no names here
  try { localStorage.setItem(RKEY, JSON.stringify({ savedAt: fresh || !old ? Date.now() : old.savedAt, data: { ...meta, rows: server } })); } catch {}
}
function useSaved() {
  const s = readRoster();
  if (!s) return false;
  apply(s.data); fromPhone = s.savedAt;
  return true;
}
async function load() {
  let res = null;
  try { res = await call(API); } catch {}
  if (res?.login) {
    online = true; loginNeeded = true;
    if (!loaded && !useSaved()) notice("ต้องล็อกอินใหม่ ปิดแล้วเปิดหน้านี้อีกครั้ง"); else notice(LOGIN_MSG);
  } else if (res?.status === 200 && res.data?.ok) {
    online = true; fromPhone = 0;
    if (loginNeeded) { loginNeeded = false; notice(""); }
    apply(res.data); saveRoster(true);
  } else {
    online = !!res; // a refusal still means the network works
    if (!loaded && !useSaved()) notice(res ? "โหลดรายชื่อไม่ได้" : "โหลดรายชื่อไม่ได้ ตรวจสัญญาณแล้วดึงหน้าลงเพื่อโหลดใหม่");
  }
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


// "เตรียมใช้ออฟไลน์": one press with signal, before leaving for a place without it.
const canOffline = () => "serviceWorker" in navigator && "caches" in window && window.isSecureContext;
const when = (t) => new Date(t).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });
const savedKeys = () => { const k = []; try { for (let i = 0; i < localStorage.length; i++) { const n = localStorage.key(i); if (n && n.startsWith(RKEY_PREFIX)) k.push(n); } } catch {} return k; };
async function checkReady() {
  offReady = false;
  try { offReady = canOffline() && !!readRoster() && (await caches.has(OFFLINE_CACHE)) && !!(await navigator.serviceWorker.getRegistration(SCOPE)); } catch {}
  offlineBox();
}
function offlineBox() {
  const box = $("ci-off");
  if (!box || !SLUG) return;
  box.hidden = false;
  const text = $("ci-off-text"), btn = $("ci-off-btn"), clr = $("ci-off-clear"), saved = readRoster();
  box.classList.toggle("is-ready", offReady);
  clr.hidden = !saved;
  if (!canOffline()) { text.textContent = "มือถือนี้เก็บหน้าไว้ใช้ออฟไลน์ไม่ได้ ใช้ปุ่มพิมพ์รายชื่อเป็นทางสำรอง"; btn.hidden = true; return; }
  btn.hidden = false; btn.disabled = preparing;
  if (preparing) { text.textContent = "กำลังเตรียม…"; return; }
  if (!offReady) { text.textContent = "จะไปที่ไม่มีสัญญาณ กดเตรียมไว้ตอนยังมีเน็ต"; btn.textContent = "เตรียมใช้ออฟไลน์"; return; }
  const waitN = queue.length;
  text.replaceChildren(el("b", "", "พร้อมใช้ออฟไลน์แล้ว"), el("span", "", "รายชื่อ ณ " + when(saved.savedAt)), el("span", waitN ? "ci-off-wait" : "", waitN ? "ติ๊กที่ยังไม่ได้ส่ง " + waitN + " รายการ" : "ไม่มีติ๊กค้างส่ง"));
  btn.textContent = "อัปเดตรายชื่อ";
}
async function prepareOffline() {
  if (preparing || !canOffline()) return;
  preparing = true; offlineBox();
  let why = "";
  try {
    const res = await call(API);
    if (res.login) { why = "login"; throw 0; }
    if (!(res.status === 200 && res.data?.ok)) throw 0;
    online = true; fromPhone = 0; apply(res.data);
    try { await navigator.serviceWorker.register(SCOPE + "sw.js", { scope: SCOPE }); } catch { why = "sw"; throw 0; }
    // The page, the meetup list page, and every file this page loaded from /assets/checkin-demo/ (styles, scripts, fonts).
    const urls = new Set([location.pathname + location.search, SCOPE, SCOPE + "assets/back-close.mjs"]);
    for (const n of document.querySelectorAll("link[rel=stylesheet][href],script[src]")) urls.add(n.href || n.src);
    try { for (const e of performance.getEntriesByType("resource")) urls.add(e.name); } catch {}
    const list = [...urls].map((u) => new URL(u, location.href)).filter((u) => u.origin === location.origin && u.pathname.startsWith(SCOPE) && u.pathname !== SCOPE + "sw.js").map((u) => u.pathname + u.search);
    const cache = await caches.open(OFFLINE_CACHE);
    // The page itself must be kept; a file that cannot be fetched (for example a font this phone never used) is skipped.
    const page = location.pathname + location.search;
    await Promise.all([...new Set(list)].map(async (u) => {
      const must = u === page || u === SCOPE;
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 20000);
      try {
        const r = await fetch(u, { credentials: "same-origin", cache: "no-store", redirect: "manual", signal: ac.signal });
        if (r.type === "opaqueredirect" || r.status === 401 || r.status === 403) { why = "login"; throw 0; }
        if (!r.ok) { if (must) { why = "file"; throw 0; } return; }
        await cache.put(u, r);
      } catch (e) { if (must || why === "login") throw e; } finally { clearTimeout(t); }
    }));
    await navigator.serviceWorker.ready;
    if (!(await cache.match(page))) throw 0;
    saveRoster(true, true);
    await checkReady();
    if (!offReady) throw 0;
    toast("พร้อมใช้ออฟไลน์แล้ว ปิดหน้านี้ได้ บนดอยเปิดลิงก์เดิมได้เลยแม้ไม่มีสัญญาณ", false);
  } catch {
    toast(why === "login" ? "ต้องล็อกอินใหม่ก่อน ปิดแล้วเปิดหน้านี้ แล้วกดเตรียมอีกครั้ง"
      : why === "sw" ? "เบราว์เซอร์นี้ไม่ยอมให้เก็บหน้าไว้ในเครื่อง (ลองเปิดใน Safari หรือ Chrome ปกติ ไม่ใช่โหมดส่วนตัว)"
      : "เตรียมไม่สำเร็จ" + (why === "file" ? " (โหลดไฟล์ของหน้าไม่ครบ)" : "") + " ลองอีกครั้งตอนสัญญาณดี", false);
  } finally { preparing = false; render(); }
}
// After the meetup: take the names off this phone. Refused while ticks still wait to be sent.
async function clearOffline() {
  if (queue.length || drafts.size) { toast("ยังมีติ๊กที่ยังไม่ได้ส่ง ส่งให้ครบก่อนค่อยลบ", false); return; }
  try { localStorage.removeItem(RKEY); } catch {}
  if (!savedKeys().length) {
    try { await caches.delete(OFFLINE_CACHE); } catch {}
    try { const reg = await navigator.serviceWorker.getRegistration(SCOPE); if (reg) await reg.unregister(); } catch {}
  }
  fromPhone = 0;
  await checkReady();
  toast("ลบรายชื่อนัดนี้ออกจากเครื่องแล้ว", false);
}
if ($("ci-off-btn")) { $("ci-off-btn").onclick = prepareOffline; $("ci-off-clear").onclick = clearOffline; }

// No meetup picked yet: list the ones that can be checked in, nearest date first among those still to come.
async function picker() {
  for (const sel of [".ci-count", ".ci-search", ".ci-filter", ".ci-foot"]) document.querySelector(sel).hidden = true;
  $("ci-print").hidden = true; $("ci-walkin").hidden = true;
  $("ci-event").textContent = "เช็กอิน · เลือกนัด"; $("ci-sync").textContent = "";
  const list = $("ci-list"); list.setAttribute("aria-label", "นัดที่เช็กอินได้");
  let res = null;
  try { res = await call("/api/admin/checkin"); } catch {}
  if (!res || res.login || !res.data?.ok) {
    // No signal or login ran out: offer the meetups kept on this phone.
    const kept = savedKeys().map((k) => [k.slice(RKEY_PREFIX.length), readRoster(k)]).filter(([, v]) => v);
    if (kept.length) {
      notice((res?.login ? "ล็อกอินหมดอายุ" : "ไม่มีสัญญาณ") + " เปิดได้เฉพาะนัดที่เตรียมไว้ในเครื่อง");
      list.replaceChildren(el("li", "ci-pick-head", "เตรียมไว้ในเครื่อง"), ...kept.map(([slug, v]) => {
        const li = el("li", "ci-pick"), a = el("a", "ci-pick-link");
        a.href = "?e=" + encodeURIComponent(slug);
        a.append(el("strong", "", v.data.title || slug), el("span", "ci-pick-meta", (v.data.date ? thaiDate(v.data.date) + " · " : "") + "รายชื่อ ณ " + when(v.savedAt)));
        li.append(a); return li;
      }));
      return;
    }
    notice(res?.login ? "ต้องล็อกอินใหม่ ปิดแล้วเปิดหน้านี้อีกครั้ง" : "โหลดรายการนัดไม่ได้ ตรวจสัญญาณแล้วดึงหน้าลงเพื่อโหลดใหม่");
    return;
  }
  try {
    const data = res.data;
    if (!data.extras) notice("ยังไม่ได้เปิดใช้การเช็กอินในฐานข้อมูล ดูรายชื่อได้ แต่ยังติ๊กไม่ได้");
    const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
    const next = data.events.filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date)), past = data.events.filter((e) => e.date < today);
    const item = (e) => {
      const li = el("li", "ci-pick"), a = el("a", "ci-pick-link");
      a.href = "?e=" + encodeURIComponent(e.slug);
      a.append(el("strong", "", e.title), el("span", "ci-pick-meta", thaiDate(e.date) + " · " + (e.type === "practice" ? "นัดซ้อม" : "อีเวนต์")),
        el("span", "ci-pick-count", (e.type === "practice" ? "ลงชื่อ " : "สมัคร ") + e.registered + " · มาแล้ว " + (e.arrived + e.walkins)));
      li.append(a); return li;
    };
    const head = (t) => { const li = el("li", "ci-pick-head", t); li.setAttribute("aria-hidden", "true"); return li; };
    list.replaceChildren(...(next.length ? [head("กำลังจะมาถึง"), ...next.map(item)] : []), ...(past.length ? [head("ผ่านไปแล้ว"), ...past.map(item)] : []));
    if (!data.events.length) { $("ci-empty").hidden = false; $("ci-empty").textContent = "ยังไม่มีนัดที่เปิดแสดง สร้างนัดในหน้ากิจกรรมก่อน"; }
  } catch { notice("โหลดรายการนัดไม่ได้ ตรวจสัญญาณแล้วดึงหน้าลงเพื่อโหลดใหม่"); }
}
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
function thaiDate(d) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ""); return m ? Number(m[3]) + " " + MONTHS[Number(m[2]) - 1] + " " + (Number(m[1]) + 543) : d; }

if (!SLUG) picker(); else {
$("ci-back").href = "/assets/checkin-demo/"; $("ci-back").textContent = "นัดทั้งหมด";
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
checkReady();
}
