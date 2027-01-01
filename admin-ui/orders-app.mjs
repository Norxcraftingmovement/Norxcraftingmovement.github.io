import { $, api, notice, el } from "./common.mjs";
import { startAutoRefresh, trackInteraction } from "./autorefresh.mjs";
import { DELIVERY_OPTIONS, defaultRound, roundToForm, roundBody, toLocalInput, rollingOutlook } from "./round-form.mjs";
const TH_PHASE = { draft: "ยังไม่เปิดรับ", scheduled: "ตั้งเวลาเปิด", accepting: "กำลังเปิดรับ", closed: "ปิดรับแล้ว", sent: "ส่งโรงงานแล้ว" };
const BTN = { "ชำระแล้ว": "ยืนยันรับเงิน", "จ่ายหน้างาน": "จ่ายหน้างาน", "รอโอน": "กลับเป็นรอโอน", "ยกเลิก": "ยกเลิก", "ส่งมอบแล้ว": "ลูกค้ารับแล้ว", "ส่งร้านแล้ว": "ย้อนเป็นส่งโรงงานแล้ว" };
// A39: an on-site order is paid AT the hand-over — one button records the money (on_site) and the delivery together.
const btnLabel = (o, to) => (o.status === "จ่ายหน้างาน" && to === "ส่งมอบแล้ว" ? "รับเงิน ลูกค้ารับแล้ว" : BTN[to] || to);
// Order status values stay as stored; only what the screen says changes.
const statusWord = (s) => ({ "ส่งร้านแล้ว": "ส่งโรงงานแล้ว", "ส่งมอบแล้ว": "ลูกค้ารับแล้ว" })[s] || s;
const CLS = { "รอโอน": "pending", "ชำระแล้ว": "paid", "ส่งร้านแล้ว": "paid", "ส่งมอบแล้ว": "paid", "จ่ายหน้างาน": "later", "ยกเลิก": "cancel" };
const baht = (n) => Number(n).toLocaleString("th-TH") + " บาท";
const hhmm = () => new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
let lastR = null, lastN = [], lastL = { order_creation: { count: 0 }, notification: { count: 0 } };
let rounds = [], orders = [], total = 0, current = "", busy = false, errs = 0, roundDetailsKey = null, pageSize = 500;
const filters = new URLSearchParams(location.search);
const queue = filters.get("queue");
const filteredQueue = ["review", "unpaid", "pickup"].includes(queue);
// Orders by what has to happen next, so a phone shows the open work first and finished orders stay out of the way.
const STEPS = [["open", "ยังไม่เสร็จ"], ["pay", "ตรวจยอดโอน"], ["toshop", "รอส่งโรงงาน"], ["making", "กำลังผลิต"], ["ready", "พร้อมส่ง/นัดรับ"], ["done", "เสร็จแล้ว"]];
function stepOf(o) {
  if (o.status === "ยกเลิก" || o.status === "ส่งมอบแล้ว" || ["shipped", "completed", "cancelled"].includes(o.fulfillmentStatus)) return "done";
  if (["pending", "slip_received"].includes(o.paymentStatus)) return "pay";
  if (["ready_ship", "ready_pickup"].includes(o.fulfillmentStatus)) return "ready";
  if (["in_production", "qc"].includes(o.fulfillmentStatus)) return "making";
  return "toshop";
}
let step = STEPS.some(([k]) => k === filters.get("step")) ? filters.get("step") : "open";
const inStep = (o, key = step) => (key === "open" ? stepOf(o) !== "done" : stepOf(o) === key);
// What the card's badge says: the step in plain words, not the old order status (which reads "ส่งร้านแล้ว" until hand-over).
function stepTag(o) {
  const st = stepOf(o);
  if (o.status === "ยกเลิก" || o.fulfillmentStatus === "cancelled") return ["ยกเลิกแล้ว", "cancel"];
  if (st === "done") return [o.delivery === "ship" ? "ส่งแล้ว" : "ลูกค้ารับแล้ว", "paid"];
  if (st === "pay") return [o.paymentStatus === "slip_received" ? "รอตรวจสลิป" : "รอโอน", "pending"];
  if (st === "ready") return [o.fulfillmentStatus === "ready_ship" ? "รอส่งพัสดุ" : "รอนัดรับ", o.status === "จ่ายหน้างาน" ? "later" : "paid"];
  if (st === "making") return ["กำลังผลิต", "paid"];
  return ["รอส่งโรงงาน", "paid"];
}
// Codex audit #03/#10/#11: the search and the status filter go to the server, which applies them before its page limit,
// so an old order is found and `total` says how many match. The list asks for 500 at a time and says when it shows part of them.
const searchText = () => $("q").value.trim().slice(0, 60);
function orderFilters() {
  const query = new URLSearchParams();
  if (current) query.set("round", current);
  query.set("includeTest", "0");
  if (filteredQueue) query.set("queue", queue);
  if (searchText()) query.set("q", searchText());
  if ($("status").value) query.set("status", $("status").value);
  return query;
}
function orderListUrl(offset = 0) {
  const query = orderFilters();
  query.set("limit", "500");
  if (offset) query.set("offset", String(offset));
  return "/api/admin/orders?" + query;
}
// The first 500, or as many as the owner already opened with "โหลดเพิ่ม" (the server gives at most 500 per request).
async function fetchOrders() {
  const first = await api(orderListUrl()); let list = first.orders; const all = first.total ?? list.length;
  while (list.length < Math.min(pageSize, all)) { const next = await api(orderListUrl(list.length)); if (!next.orders.length) break; list = list.concat(next.orders); }
  return { orders: list, total: all };
}
const complete = () => orders.length >= total;
const msg = (e) => e.userMessage || (e.code === "USER_ERROR" ? e.message : "เกิดข้อผิดพลาด (" + (e.code || e.message) + ")");

// One reusable confirm dialog; resolves with the typed value (or true) or null when cancelled.
let askExtra = "", askPending = false;
function ask({ title, text, label, label2, validate, ok, no }) {
  // Keep the action locked after the dialog closes, until the write and reconciliation finish.
  // A second click must not open a stale action underneath the disappearing dialog.
  if (askPending) return Promise.resolve(null);
  askPending = true;
  return new Promise((resolve) => {
    $("dlgT").textContent = title; $("dlgP").textContent = text || ""; $("dlgOk").textContent = ok || "ยืนยัน"; $("dlgNo").textContent = no || "ยกเลิก"; $("dlgIn").hidden = !label; $("dlgL").textContent = label || ""; $("dlgInput").value = ""; $("dlgIn2").hidden = !label2; $("dlgL2").textContent = label2 || ""; $("dlgInput2").value = ""; notice($("dlgErr"), "");
    let settled = false, cancelled = false;
    const done = (v) => { if (settled) return; settled = true; cancelled = v === null; $("dlgForm").onsubmit = null; $("dlgNo").onclick = null; $("dlg").close(); resolve(v); };
    $("dlgForm").onsubmit = (ev) => { ev.preventDefault(); const v = label ? $("dlgInput").value.trim() : true; const bad = validate && validate(v); if (bad) { notice($("dlgErr"), bad, true); return; } askExtra = label2 ? $("dlgInput2").value.trim() : ""; done(v); };
    $("dlgNo").onclick = () => done(null); $("dlg").onclose = () => { if ($("dlg").open) return; /* a late close event of the previous dialog, not this one */ if (cancelled) askPending = false; if (!settled) { settled = true; $("dlgForm").onsubmit = null; $("dlgNo").onclick = null; askPending = false; resolve(null); } }; $("dlg").showModal();
  });
}

// Codex review on #142: a load asked for while another runs (a new search typed meanwhile) runs again once that one ends,
// so the list always matches the newest search and filter.
let again = false, gen = 0, listSig = "";
async function load({ quiet = false } = {}) {
  if (busy) { again = true; return; } busy = true; gen++;
  try {
    const sig = orderFilters().toString();
    const [r, o, n, l, p] = await Promise.all([api("/api/admin/rounds"), fetchOrders(), api("/api/admin/notifications"), api("/api/admin/metrics/latency"), api("/api/admin/pulse")]);
    rounds = r.rounds; orders = o.orders; total = o.total; listSig = sig; errs = 0; paintRolling();
    if (current && !rounds.some((x) => x.id === current)) { current = ""; const again = await fetchOrders(); orders = again.orders; total = again.total; listSig = orderFilters().toString(); }
    draw(n.notifications, l.latency, n.readiness); refresher?.setToken(p.token); $("fresh").hidden = true; $("live").textContent = "อัปเดตล่าสุด " + hhmm() + " · รีเฟรชอัตโนมัติทุก 15 วินาที";
    // A quiet reconciliation must not erase the reason an action was rejected.
    // Explicit refresh or a successful action clears it through the normal load.
    if (!quiet) notice($("notice"), "");
  } catch (e) { errs++; if (!quiet) notice($("notice"), msg(e), true); $("live").textContent = "เชื่อมต่อไม่ได้ จะลองใหม่อัตโนมัติ"; }
  busy = false;
  if (again) { again = false; await load({ quiet: true }); }
}

function draw(notifs, lat, ready = lastR) {
  lastN = notifs; lastL = lat; lastR = ready;
  $("ready").textContent = ready ? (ready.ready ? "ช่องทางแจ้งเตือน: ตั้งค่าครบ (" + ready.mode + ") · ยังไม่ยืนยันการส่งถึงผู้รับ" : "ช่องทางแจ้งเตือน: ยังไม่พร้อม — " + (ready.missing || []).join(", ")) : "";
  const sel = $("round"); sel.replaceChildren(...rounds.slice().reverse().map((r) => { const o = el("option", "", r.name + " (" + r.id + ") · " + TH_PHASE[r.phase]); o.value = r.id; return o; })); sel.value = current;
  {
    const all = el("option", "", "ทุกรอบ รวมรอบเก่า");
    all.value = "";
    sel.prepend(all);
    sel.value = current;
  }
  const r = rounds.find((x) => x.id === current), box = $("roundBox"); box.replaceChildren();
  const detailsKey = current + ":" + (r?.phase || "all");
  if (roundDetailsKey !== detailsKey) { $("roundDetails").open = false; roundDetailsKey = detailsKey; }
  if (r) {
    const s = r.summary, st = el("div", "stats");
    for (const [k, v] of [["ออเดอร์", s.orders], ["ชำระแล้ว", s.paidOrders], ["รอโอน", s.pendingOrders + " (" + baht(s.pendingAmount) + ")"], ["จ่ายหน้างาน", s.laterOrders + " (ค้าง " + baht(s.laterAmount) + ")"], ["ยอดรับแล้ว", baht(s.revenue)], ["ต้องผลิต (ตัว)", s.pieces]]) { const d = el("div", "stat", k); d.append(el("b", "", String(v))); st.append(d); }
    box.append(el("p", "", "สถานะรอบ: " + TH_PHASE[r.phase]), st);
    const acts = el("div", "acts");
    const add = (t, f, alt = true) => { const b = el("button", alt ? "secondary" : "", t); b.type = "button"; b.onclick = f; acts.append(b); };
    if (r.state === "draft" || r.state === "closed") if (r.phase !== "closed" || r.state === "closed") add("เปิดรับ", () => roundOp(r, "open", "เปิดรับรอบนี้?"));
    if (r.state === "open" && r.phase === "accepting") add("ปิดรับตอนนี้", () => roundOp(r, "close", "ปิดรับรอบนี้ตอนนี้?"));
    if (r.state !== "sent") add("แก้ไขรอบนี้", () => openRoundDialog(r));
    box.append(acts); if (s.pieces) box.append(el("pre", "shop", r.shopText));
  }
  // "ทุกรอบ" shows the card for the round that has work: the one open now, else a closed one not yet sent to the factory.
  nextStep(r || rounds.find((x) => x.phase === "accepting") || rounds.find((x) => x.phase === "closed" && x.state !== "sent"));
  const q = searchText().toLowerCase(), f = $("status").value, ul = $("orders"); ul.replaceChildren(); // same 60 characters as the server and the CSV
  const base = orders.filter((o) => (!f || o.status === f) && (!q || (o.id + " " + o.name + " " + o.phone).toLowerCase().includes(q)));
  // Tabs apply to the full list only; a search, a status filter or a dashboard queue looks across every step
  // (Codex audit #03: "ยกเลิก" lives under "เสร็จแล้ว", so a status filter inside the "ยังไม่เสร็จ" tab showed nothing).
  const filtered = !!(q || f);
  const useTabs = !filteredQueue && !filtered;
  $("stepTabs").hidden = !useTabs;
  if (useTabs) $("stepTabs").replaceChildren(...STEPS.map(([key, label]) => {
    const n = base.filter((o) => inStep(o, key)).length, btn = el("button", "secondary filter-chip", label + " " + n); btn.type = "button";
    btn.setAttribute("aria-pressed", String(key === step));
    // Tap a chip to show that step; tap the chosen chip again to hide the list (nothing chosen, chips back to plain).
    btn.onclick = () => { step = key === step ? "none" : key; const u = new URL(location.href); if (step === "none") u.searchParams.delete("step"); else u.searchParams.set("step", step);
      history.replaceState(null, "", u); draw(lastN, lastL); };
    return btn;
  }));
  const rankOf = (o) => STEPS.findIndex(([k]) => k === stepOf(o));
  const shown = useTabs ? (step === "none" ? [] : base.filter((o) => inStep(o))) : base;
  if (useTabs && step === "open") shown.sort((a, b) => rankOf(a) - rankOf(b)); // stable: newest first inside each step
  if (useTabs && step === "none") ul.append(el("li", "muted pick-hint", "แตะสถานะด้านบนเพื่อดูรายการ"));
  else if (!shown.length) {
    if (filtered) {
      const li = el("li", "muted empty-filter"), clear = el("button", "secondary small", "ล้างตัวกรอง"); clear.type = "button";
      clear.onclick = () => { $("q").value = ""; $("status").value = ""; const u = new URL(location.href); u.searchParams.delete("status"); history.replaceState(null, "", u); load(); };
      li.append(document.createTextNode("ไม่พบออเดอร์ที่ตรงกับตัวกรอง "), clear); ul.append(li);
    } else ul.append(el("li", "muted", useTabs && step === "open" ? (complete() ? "ไม่มีออเดอร์ค้าง ทุกออเดอร์เสร็จแล้ว" : "ไม่พบออเดอร์ค้างใน " + orders.length + " ออเดอร์ล่าสุดที่โหลดไว้") : "ไม่พบออเดอร์"));
  }
  let lastStep = null;
  for (const o of shown) {
    if (useTabs && step === "open" && stepOf(o) !== lastStep) { lastStep = stepOf(o); ul.append(el("li", "step-head", STEPS.find(([k]) => k === lastStep)[1])); }
    const li = el("li"), g = el("div", "grow"), t = el("strong", "", o.id); const [stepText, stepCls] = stepTag(o); const b = el("span", "badge " + stepCls, stepText);
    g.append(t, b, el("span", "tag", o.roundId)); if (o.isTest) g.append(el("span", "tag", "ทดสอบ"));
    if (o.status === "จ่ายหน้างาน" && stepOf(o) !== "done") g.append(el("span", "tag", "เก็บเงินตอนลูกค้ารับ"));
    if (o.payment?.legacyPayee && o.status === "รอโอน") g.append(el("span", "tag", "QR บัญชีเดิม"));
    // Glance line: who, how they receive it, how much and how many pieces; the item list and phone open on tap.
    const pieces = o.items.reduce((n, i) => n + i.qty, 0);
    g.append(el("br"), document.createTextNode(o.name + " · " + ({ city: "นัดรับในเมือง", event: "รับที่งาน", ship: "ส่งพัสดุ" }[o.delivery])), el("br"),
      el("b", "", baht(o.total) + (o.shipping ? " (รวมส่ง " + baht(o.shipping) + ")" : "") + " · " + pieces + " ตัว"));
    if (o.sizeEdits?.length) g.append(el("span", "tag size-edited", "แก้ไซส์แล้ว"));
    // Each line on its own row with its own "เปลี่ยนไซต์" button (24 Dec 2026), only while the round has not gone to the factory.
    const more = el("details", "order-items"), lines = el("ul", "item-lines");
    for (const i of o.items) {
      const li2 = el("li", "item-line");
      li2.append(el("span", "", itemText(i)));
      if (i.sizes?.length > 1) { const sb = el("button", "secondary small", "เปลี่ยนไซต์"); sb.type = "button"; sb.onclick = () => changeSize(o, i); li2.append(sb); }
      lines.append(li2);
    }
    more.append(el("summary", "", "ดูรายการสินค้าและเบอร์โทร"), lines);
    for (const e of o.sizeEdits || []) more.append(el("p", "size-history", "แก้ไซส์ " + e.from + " เป็น " + e.to + " (" + e.qty + " ตัว) · " + thTime(Date.parse(e.at))));
    more.append(el("small", "", "โทร " + o.phone));
    more.ontoggle = () => { if (more.open) openItems.add(o.id); else openItems.delete(o.id); };
    if (openItems.has(o.id)) more.open = true;
    g.append(more);
    // One main action per card, named for the next step; everything else waits under "ตัวเลือกอื่น".
    const acts = el("div", "acts"), otherActs = el("div", "acts other-acts"), st = stepOf(o);
    const handOver = o.delivery !== "ship" && o.fulfillmentStatus === "ready_pickup" && o.moves.includes("ส่งมอบแล้ว");
    const main = handOver ? "ส่งมอบแล้ว" : st === "pay" && o.moves.includes("ชำระแล้ว") ? "ชำระแล้ว" : null;
    const moveBtn = (to, style, label) => { const bt = el("button", style, label || btnLabel(o, to)); bt.type = "button"; bt.onclick = () => move(o, to); return bt; };
    if (main) acts.append(moveBtn(main, "", main === "ส่งมอบแล้ว" && o.status !== "จ่ายหน้างาน" ? "ลูกค้ารับแล้ว" : null));
    if (o.fulfillmentStatus === "ready_ship") { const a = el("a", "btn", "ไปหน้าส่งพัสดุ"); a.href = "/admin/shipping/?queue=ready&includeTest=0"; acts.append(a); }
    if (st === "making") { const a = el("a", "btn secondary", "ดูรอบนี้ในหน้ารับของ"); a.href = "/admin/production/?" + new URLSearchParams({ round: o.roundId || o.round || current, includeTest: "0" }); acts.append(a); }
    if (st === "done" && o.delivery === "ship" && o.fulfillmentStatus === "shipped") { const a = el("a", "btn secondary", "ดูเลขพัสดุ"); a.href = "/admin/shipping/?tab=shipped"; acts.append(a); }
    if (queue !== "pickup") for (const to of o.moves) {
      if (to === main) continue;
      if (to === "ส่งมอบแล้ว") continue; // hand-over only from the main button, once the order is ready to pick up
      otherActs.append(moveBtn(to, to === "ยกเลิก" ? "secondary danger-text" : "secondary"));
    }
    if (acts.childElementCount) g.append(acts);
    if (otherActs.childElementCount) { const d = el("details", "order-more"); d.append(el("summary", "", "ตัวเลือกอื่น"), otherActs); g.append(d); }
    li.append(g); ul.append(li);
  }
  // Codex audit #11: say when the page holds only part of the matching orders, with a way to load the rest.
  $("partial").hidden = complete();
  if (!complete()) $("partialText").textContent = "เห็น " + orders.length + " จาก " + total + " ออเดอร์ (เรียงใหม่ไปเก่า)";
  $("nsum").textContent = notifs.length ? notifs.length + " รายการ (รอส่ง/ล้มเหลว) · ส่งอัตโนมัติและลองใหม่เมื่อล้มเหลว" : "ไม่มีรายการค้าง";
  $("notificationSummary").textContent = "การแจ้งเตือนออเดอร์ · " + (notifs.length ? "ค้าง " + notifs.length + " รายการ" : "ไม่มีรายการค้าง");
  const nl = $("notifs"); nl.replaceChildren();
  const NS = { queued: "รอส่ง", sending: "กำลังส่ง", failed: "ส่งไม่สำเร็จ (จะลองใหม่)", dead: "ส่งไม่สำเร็จ (ครบจำนวนครั้ง)", unconfirmed: "ยืนยันผลการส่งไม่ได้ (หยุดส่งอัตโนมัติ)" };
  for (const n of notifs) { const li = el("li"), g = el("div", "grow"); g.append(el("strong", "", n.orderNo || "-"), el("span", "badge" + (n.status === "dead" || n.status === "unconfirmed" ? " cancel" : ""), NS[n.status] || n.status), el("br"), el("small", "muted", "ลองแล้ว " + n.attempts + "/" + n.maxAttempts + (n.possibleDuplicate ? " · อาจส่งซ้ำ" : "") + (n.lastErrorCode ? " · รหัส: " + n.lastErrorCode : "")));
    const post = (path) => async () => { try { await api("/api/admin/notifications/" + n.id + path, { method: "POST", body: {} }); await load(); } catch (e) { notice($("notice"), msg(e), true); } };
    if (["failed", "dead", "unconfirmed"].includes(n.status)) { const b = el("button", "secondary small", "ส่งใหม่"); b.type = "button"; b.onclick = post("/retry"); g.append(el("br"), b); }
    if (["dead", "unconfirmed"].includes(n.status)) { const b = el("button", "secondary small", "ยืนยันว่าได้รับแล้ว"); b.type = "button"; b.onclick = post("/received"); g.append(b); }
    li.append(g); nl.append(li); }
  const f2 = (k) => (lat[k].count ? "p50 " + lat[k].p50 + " ms · p95 " + lat[k].p95 + " ms (" + lat[k].count + " ครั้ง)" : "ยังไม่มีข้อมูล");
  $("lat").textContent = "สร้างออเดอร์: " + f2("order_creation") + "  |  ส่งแจ้งเตือน: " + f2("notification");
}

const sleeveText = (s) => (s === "short" ? "แขนสั้น" : "แขนยาว");
const itemText = (i) => i.name + " " + sleeveText(i.sleeve) + " ไซต์ " + i.size + " × " + i.qty;
// Keep an opened item list open across the 15-second refresh, so the size change result stays in view.
const openItems = new Set();
// Change a line's size: pick the new size (chips), and how many pieces when the line has more than one.
function changeSize(o, i) {
  if (askPending) return;
  askPending = true;
  let pick = "";
  $("sizeT").textContent = "เปลี่ยนไซต์ " + o.id;
  $("sizeP").textContent = itemText(i);
  const chips = i.sizes.filter((s) => s !== i.size).map((s) => {
    const b = el("button", "secondary filter-chip", s); b.type = "button"; b.setAttribute("aria-pressed", "false");
    b.onclick = () => { pick = s; for (const c of chips) c.setAttribute("aria-pressed", String(c === b)); $("sizeOk").disabled = false; $("sizeOk").textContent = "เปลี่ยนเป็นไซต์ " + s; notice($("sizeErr"), ""); };
    return b;
  });
  $("sizeChoices").replaceChildren(...chips);
  $("sizeQtyWrap").hidden = i.qty < 2;
  $("sizeQty").replaceChildren(...Array.from({ length: i.qty }, (_, k) => { const op = el("option", "", (i.qty - k) + " ตัว" + (k === 0 ? " (ทั้งหมด)" : "")); op.value = String(i.qty - k); return op; }));
  $("sizeOk").disabled = true; $("sizeOk").textContent = "เลือกไซต์ใหม่ก่อน"; notice($("sizeErr"), "");
  const close = () => { $("sizeForm").onsubmit = null; $("sizeNo").onclick = null; if ($("sizeDlg").open) $("sizeDlg").close(); askPending = false; };
  $("sizeNo").onclick = close; $("sizeDlg").onclose = () => { askPending = false; };
  $("sizeForm").onsubmit = async (ev) => {
    ev.preventDefault();
    if (!pick) { notice($("sizeErr"), "เลือกไซต์ใหม่ก่อน", true); return; }
    $("sizeOk").disabled = true;
    try {
      const qty = i.qty < 2 ? i.qty : Number($("sizeQty").value);
      await api("/api/admin/orders/" + encodeURIComponent(o.id) + "/items/size", { method: "POST", body: { itemId: i.itemId, from: i.size, to: pick, qty } });
      openItems.add(o.id); close(); await load();
      notice($("notice"), o.id + " เปลี่ยนไซต์ " + i.size + " เป็น " + pick + " แล้ว (" + qty + " ตัว) ยอดเงินเท่าเดิม");
    } catch (e) { notice($("sizeErr"), msg(e), true); $("sizeOk").disabled = false; }
  };
  $("sizeDlg").showModal();
}

async function move(o, to) {
  let amount;
  if ((to === "ชำระแล้ว" || to === "ส่งมอบแล้ว") && o.status !== "ส่งร้านแล้ว") {
    amount = await ask({ title: btnLabel(o, to) + " " + o.id, text: "ยอดที่ต้องได้รับ " + baht(o.total) + " — พิมพ์ยอดที่ได้รับจริงเพื่อยืนยัน" + (o.payment?.legacyPayee ? "  ⚠ QR ของออเดอร์นี้ออกให้บัญชีผู้รับเดิม (" + (o.payment.payeeMasked || "") + " · " + (o.payment.payeeName || "") + ") — ตรวจเงินเข้าบัญชีนั้น ไม่ใช่บัญชีปัจจุบัน" : ""), label: "ยอดที่ได้รับ (บาท)", label2: to === "ชำระแล้ว" ? "เลขอ้างอิงรายการโอนจากรายการเดินบัญชี (ไม่บังคับ — ใช้กันยืนยันซ้ำ)" : "", validate: (v) => (Number(v) === o.total ? "" : "ยอดไม่ตรงกับยอดออเดอร์") });
    if (amount === null) return; amount = Number(amount);
  } else if (!(await ask({ title: btnLabel(o, to) + " " + o.id + "?", text: "จาก " + statusWord(o.status) + " เป็น " + statusWord(to) }))) return;
  try { await api("/api/admin/orders/" + encodeURIComponent(o.id) + "/status", { method: "POST", body: { from: o.status, to, amount, ...(askExtra ? { bankTxnRef: askExtra } : {}) } }); await load(); } catch (e) { notice($("notice"), msg(e), true); await load({ quiet: true }); }
  finally { askPending = false; }
}

// หลังบ้านแบบเรียบ (แมน เลือกแบบ 2, 25 Dec 2026): one card with the round's next job and one main button. Closing a round
// ("ปิดยอดรอบ") is the same three acts as before, in order: cancel the orders that never paid, send the totals to the
// factory, copy the message for the factory. Each still asks before it changes anything.
function nextStep(r) {
  const box = $("nextStep"); box.replaceChildren();
  if (!r) { box.hidden = true; return; }
  const s = r.summary, review = orders.filter((o) => o.roundId === r.id && stepOf(o) === "pay").length;
  const head = el("div", "next-head"), title = el("h2", "", r.name || r.id), state = el("strong", "next-state", TH_PHASE[r.phase] || "");
  head.append(title, state);
  const line = el("p", "muted", s.orders + " ออเดอร์ · " + s.pieces + " ตัว");
  const main = el("button", "next-main"); main.type = "button";
  const note = el("p", "muted next-note");
  box.append(head, line);
  if (r.state === "sent") {
    main.textContent = "คัดลอกข้อความส่งโรงงาน"; main.onclick = async () => { try { await navigator.clipboard.writeText(r.shopText); notice($("notice"), "คัดลอกแล้ว"); } catch { $("roundDetails").open = true; notice($("notice"), "คัดลอกไม่ได้ เปิด ยอดและตั้งค่ารอบ แล้วเลือกข้อความเอง", true); } };
    note.textContent = "ส่งยอดแล้ว ของมาแล้วไปที่หน้ารับของ";
  } else if (r.phase === "closed" && s.pendingOrders) {
    main.textContent = "ปิดยอดรอบ: ยกเลิกออเดอร์ที่ไม่โอน (" + s.pendingOrders + ")";
    main.onclick = () => roundOp(r, "cancel-unpaid", "ยกเลิกออเดอร์รอโอน " + s.pendingOrders + " รายการ?", { expected: s.pendingOrders });
    note.textContent = "ขั้นที่ 1 จาก 2 · ถ้ามีคนโอนแล้วแต่ยังไม่ได้ตรวจ ให้ตรวจยอดโอนก่อน";
  } else if (r.phase === "closed" && s.pieces) {
    main.textContent = "ปิดยอดรอบ: ส่งยอดให้โรงงาน (" + s.pieces + " ตัว)"; main.onclick = () => roundOp(r, "send-to-shop", "ส่งยอด " + s.pieces + " ตัวให้โรงงาน? หลังจากนี้แก้สถานะรอโอน ชำระแล้ว หรือยกเลิก ไม่ได้", { expectedPieces: s.pieces });
    note.textContent = "ขั้นที่ 2 จาก 2 · ส่งแล้วแก้ไซส์หรือยกเลิกในระบบไม่ได้";
  } else if (review) {
    main.textContent = "ตรวจยอดโอน " + review + " รายการ";
    main.onclick = () => { step = "pay"; const u = new URL(location.href); u.searchParams.set("step", step); history.replaceState(null, "", u); draw(lastN, lastL); $("orders").scrollIntoView({ block: "start" }); };
    note.textContent = r.phase === "closed" ? "" : "พอปิดรับ ปุ่มนี้จะเปลี่ยนเป็น ปิดยอดรอบ";
  } else {
    main.hidden = true;
    note.textContent = r.phase === "closed" ? "รอบนี้ยังไม่มีเสื้อที่ชำระแล้ว" : "ยังไม่มีอะไรต้องทำ";
  }
  box.append(main, note); box.hidden = false;
}
async function roundOp(r, op, text, body = {}) {
  if (!(await ask({ title: r.name, text }))) return;
  try { await api("/api/admin/rounds/" + r.id + "/" + op, { method: "POST", body }); await load(); } catch (e) { notice($("notice"), msg(e), true); await load({ quiet: true }); }
  finally { askPending = false; }
}

// ---- Auto refresh (shared module): cheap pulse every 15 s while visible; never replaces the UI mid-interaction ----
// ---- Create / edit a round (POST /api/admin/rounds: no id = new draft round, id = edit; a draft is opened with the "เปิดรับ" button) ----
let editingRound = null;
function openRoundDialog(r = null) {
  editingRound = r;
  const f = r ? roundToForm(r) : defaultRound(Date.now(), rounds);
  $("roundH").textContent = r ? "แก้ไข " + r.name + " (" + r.id + ")" : "สร้างรอบใหม่";
  $("roundHint").textContent = r ? (r.state === "open" ? "รอบนี้เปิดรับอยู่ แก้วันเวลาหรือค่าส่งมีผลกับออเดอร์ใหม่เท่านั้น ออเดอร์ที่สั่งไปแล้วไม่เปลี่ยน" : "") : "ค่าเริ่มต้นคัดลอกจากรอบก่อนหน้า (ถ้ามี) ตรวจวันเวลาและค่าส่งก่อนบันทึก";
  $("rName").value = f.name; $("rOpen").value = f.opensAt; $("rClose").value = f.closesAt; $("rDue").value = f.paymentDue; $("rShip").value = f.shipping; $("rSup").value = f.supplierShipping; $("rReady").value = f.readyText;
  $("rDeliveries").replaceChildren(...DELIVERY_OPTIONS.map(([k, label]) => { const l = el("label"), c = el("input"); c.type = "checkbox"; c.value = k; c.checked = f.deliveries.includes(k); l.append(c, document.createTextNode(label)); return l; }));
  $("rEvent").value = f.eventName; syncEventField();
  $("rOpenNow").checked = false; $("rOpenNowL").hidden = !!r; notice($("rErr"), ""); $("roundDlg").showModal();
}
// The event-name field belongs to the "รับที่งานกิจกรรม" tick: shown (and required) only while it is ticked.
function syncEventField() { const on = !!$("rDeliveries").querySelector('input[value="event"]:checked'); $("rEventWrap").hidden = !on; return on; }
$("rDeliveries").addEventListener("change", () => { if (syncEventField()) $("rEvent").focus(); });
$("newRound").onclick = () => openRoundDialog();
$("rCancel").onclick = () => $("roundDlg").close();
$("roundForm").onsubmit = async (ev) => {
  ev.preventDefault();
  const { body, error } = roundBody({ name: $("rName").value, opensAt: $("rOpen").value, closesAt: $("rClose").value, paymentDue: $("rDue").value, shipping: $("rShip").value, supplierShipping: $("rSup").value, readyText: $("rReady").value,
    eventName: $("rEvent").value, deliveries: [...$("rDeliveries").querySelectorAll("input:checked")].map((c) => c.value) }, editingRound?.id ?? null);
  if (error) { notice($("rErr"), error, true); return; }
  $("rSave").disabled = true;
  try {
    const res = await api("/api/admin/rounds", { method: "POST", body });
    if (!editingRound && $("rOpenNow").checked) {
      try { await api("/api/admin/rounds/" + res.id + "/open", { method: "POST", body: {} }); }
      catch (e) { current = res.id; $("roundDlg").close(); await load(); notice($("notice"), "สร้างรอบแล้ว แต่ยังเปิดรับไม่สำเร็จ: " + msg(e), true); return; }
    }
    current = res.id; $("roundDlg").close(); await load();
    notice($("notice"), (editingRound ? "บันทึกการแก้ไขรอบแล้ว" : $("rOpenNow").checked ? (body.opensAt > toLocalInput(Date.now()) ? "สร้างรอบแล้ว ระบบจะเปิดรับเองเมื่อถึงเวลาที่ตั้งไว้" : "สร้างและเปิดรับรอบแล้ว") : "สร้างรอบแล้ว กด \"เปิดรับ\" เมื่อพร้อม"));
  } catch (e) { notice($("rErr"), msg(e), true); }
  finally { $("rSave").disabled = false; }
};

const thTimeFmt = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
const thTime = (ms) => thTimeFmt.format(new Date(ms));
// ---- Weekly automatic rounds (V1 ROLLING_WEEKLY): one shop-wide switch, kept in the storefront settings ----
// The hint under the switch says what will happen next; it is repainted whenever the round list reloads.
let rollingOn = null;
function paintRolling() {
  if (rollingOn === null) return;
  $("rollingHint").textContent = rollingOn ? "ตอนนี้: เปิดอยู่ · " + rollingOutlook(rounds, Date.now(), thTime).text : "ตอนนี้: ปิดอยู่";
}
async function loadRolling() {
  try {
    const s = (await api("/api/admin/settings/storefront")).storefront;
    if (!s) { $("rolling").disabled = true; $("rollingHint").textContent = "ยังไม่ได้ตั้งค่าร้านที่หน้า \"ตั้งค่า\" จึงยังเปิดใช้ไม่ได้"; return; }
    $("rolling").checked = !!s.rolling; $("rolling").disabled = false;
    rollingOn = !!s.rolling; paintRolling();
  } catch (e) { $("rolling").disabled = true; $("rollingHint").textContent = "โหลดสถานะไม่สำเร็จ: " + msg(e); }
}
$("rolling").onchange = async () => {
  const want = $("rolling").checked;
  const ok = await ask(want
    ? { title: "เปิดรอบอัตโนมัติไหม", text: rollingOutlook(rounds, Date.now(), thTime).text, ok: "เปิดรอบอัตโนมัติ", no: "ยังไม่เปิด" }
    : { title: "ปิดรอบอัตโนมัติไหม", text: "หลังจากนี้ระบบจะไม่เปิดรอบใหม่และไม่ยืดรอบให้เอง รอบที่มีอยู่ไม่เปลี่ยน", ok: "ปิดรอบอัตโนมัติ", no: "ยังไม่ปิด" });
  if (!ok) { $("rolling").checked = !want; return; }
  $("rolling").disabled = true;
  try { await api("/api/admin/settings/rolling", { method: "PUT", body: { rolling: want } }); notice($("notice"), want ? "เปิดรอบอัตโนมัติแล้ว" : "ปิดรอบอัตโนมัติแล้ว"); }
  catch (e) { $("rolling").checked = !want; notice($("notice"), msg(e), true); }
  try { await loadRolling(); } finally { askPending = false; }
};
loadRolling();

const interacting = trackInteraction(() => $("dlg").open || $("roundDlg").open || $("sizeDlg").open || document.activeElement === $("q"));
let refresher = null;
$("refresh").onclick = () => load(); $("showFresh").onclick = () => load();
$("round").onchange = async () => { current = $("round").value; pageSize = 500; await load(); };
let searchTimer = null;
$("q").oninput = () => { draw(lastN, lastL); clearTimeout(searchTimer); searchTimer = setTimeout(() => { pageSize = 500; load({ quiet: true }); }, 350); };
$("status").onchange = () => { const u = new URL(location.href); if ($("status").value) u.searchParams.set("status", $("status").value); else u.searchParams.delete("status"); history.replaceState(null, "", u); pageSize = 500; draw(lastN, lastL); load(); };
$("loadMore").onclick = async () => {
  // Only the list on screen can grow: while it reloads or after its round/search/filter changed, reload it instead.
  if (busy || listSig !== orderFilters().toString()) { load({ quiet: true }); return; }
  $("loadMore").disabled = true; $("loadMore").textContent = "กำลังโหลด…";
  // Codex review on #142: a page that arrives after the round, search or filter changed (or the list reloaded) is dropped.
  const asked = orderFilters().toString(), g = gen;
  try { const more = await api(orderListUrl(orders.length)); if (g !== gen || asked !== orderFilters().toString()) return; const seen = new Set(orders.map((o) => o.id));
    orders = orders.concat(more.orders.filter((o) => !seen.has(o.id))); total = more.total ?? total; pageSize = orders.length; draw(lastN, lastL); }
  catch (e) { notice($("notice"), msg(e), true); }
  finally { $("loadMore").disabled = false; $("loadMore").textContent = "โหลดเพิ่มอีก 500"; }
};
// Codex audit #10: the file is what the screen shows (round, step tab, status, search; test orders left out), and the owner sees
// how many orders and that it holds names, phones and addresses before it downloads.
$("csv").onclick = async () => {
  const query = orderFilters(), f = $("status").value, s = searchText(), useStep = !filteredQueue && !f && !s && step !== "none";
  if (useStep) query.set("step", step);
  let n = null;
  try { const c = new URLSearchParams(query); c.set("limit", "1"); n = (await api("/api/admin/orders?" + c)).total; } catch (e) { notice($("notice"), msg(e), true); return; }
  if (!n) { notice($("notice"), "ไม่มีออเดอร์ที่ตรงกับสิ่งที่เลือกอยู่ จึงยังไม่มีไฟล์ให้ส่งออก"); return; }
  const r = rounds.find((x) => x.id === current);
  const scope = [r ? "รอบ " + r.name : "ทุกรอบ", useStep ? "ขั้น " + STEPS.find(([k]) => k === step)[1] : "ทุกขั้นงาน", f ? "สถานะ " + statusWord(f) : "", s ? "คำค้น \"" + s + "\"" : ""].filter(Boolean).join(" · ");
  const ok = await ask({ title: "ส่งออก " + n + " ออเดอร์เป็น CSV", text: scope + " · ไม่รวมออเดอร์ทดสอบ ไฟล์มีชื่อ เบอร์โทร และที่อยู่จัดส่งของลูกค้า เก็บไว้ในเครื่องที่ไว้ใจได้และไม่ส่งต่อ", ok: "ดาวน์โหลด CSV", no: "ยังไม่ส่งออก" });
  askPending = false;
  if (ok) location.href = "/api/admin/orders/export.csv?" + query;
};
if (!filteredQueue && filters.get("status")) { $("status").value = filters.get("status"); $("moreFilter").open = true; }
if (filters.get("round")) current = filters.get("round");
// A dashboard follow-up link must reveal the queue inside its disclosure.
const revealNotificationQueue = () => { if (location.hash === "#notifs") $("notificationDetails").open = true; };
window.addEventListener("hashchange", revealNotificationQueue);
revealNotificationQueue();
if (filteredQueue) {
  $("reviewQueue").hidden = false;
  $("reviewQueueText").textContent = { review: "เฉพาะออเดอร์ที่ส่งสลิปแล้ว", unpaid: "ออเดอร์ที่ยังไม่ได้ตรวจยอดโอน", pickup: "เฉพาะออเดอร์ที่ของครบและรอลูกค้ามารับ" }[queue];
  $("moreFilter").hidden = true;
  $("csv").hidden = true;
}
refresher = startAutoRefresh({ pulse: () => api("/api/admin/pulse"), reload: load, interacting, onPending: (v) => { $("fresh").hidden = !v; }, onError: () => { $("live").textContent = "เชื่อมต่อไม่ได้ จะลองใหม่อัตโนมัติ"; } });
await load();
