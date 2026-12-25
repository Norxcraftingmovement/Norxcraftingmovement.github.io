// Hand-over queue for pick-up orders (in town or at an event): only orders whose goods are all in hand and not yet handed
// over, one card each, one button. Same status change and the same checks as the hand-over button on the orders page.
import { $, api, el, notice } from "./common.mjs";
import { store } from "./autorefresh.mjs";
import { mountWorkflowBar } from "./workflow-bar.mjs";
const VIA = [["all", "ทั้งหมด"], ["city", "นัดรับในเมือง"], ["event", "รับที่งาน"]];
const SL = { short: "แขนสั้น", long: "แขนยาว" };
const baht = (n) => Number(n).toLocaleString("th-TH") + " บาท";
const msg = (e) => e.userMessage || (e.code === "USER_ERROR" ? e.message : "เกิดข้อผิดพลาด (" + (e.code || e.message) + ")");
let orders = [], via = new URLSearchParams(location.search).get("via") || "all", busy = false, redrawBar = () => {};

const matches = (o, key = via) => {
  const q = $("q").value.trim().toLowerCase();
  return (key === "all" || o.delivery === key) && (!q || (o.id + " " + o.name).toLowerCase().includes(q));
};
const collect = (o) => o.status === "จ่ายหน้างาน";
// Same rule as the orders page: any order not already marked "ส่งร้านแล้ว" confirms the hand-over with the amount typed.
const typedAmount = (o) => o.status !== "ส่งร้านแล้ว";

function draw() {
  $("deliveryFilter").replaceChildren(...VIA.map(([key, label]) => {
    const b = el("button", "secondary filter-chip", label + " " + orders.filter((o) => matches(o, key)).length); b.type = "button";
    b.setAttribute("aria-pressed", String(key === via));
    // Tap a chip to show its orders; tap the chosen chip again to hide the list (nothing chosen, chips back to plain).
    b.onclick = () => { via = key === via ? "none" : key; const u = new URL(location.href); if (via === "none") u.searchParams.delete("via"); else u.searchParams.set("via", via); history.replaceState(null, "", u); draw(); };
    return b;
  }));
  if (via === "none") { $("count").textContent = ""; $("list").replaceChildren(el("p", "muted pick-hint", "แตะวิธีรับด้านบนเพื่อดูรายการ")); return; }
  const list = orders.filter((o) => matches(o)), host = $("list");
  $("count").textContent = "· " + list.length + " ออเดอร์";
  host.replaceChildren();
  if (!list.length) {
    host.append(el("p", "muted", orders.length ? "ไม่มีออเดอร์ในวิธีรับนี้" : "ไม่มีออเดอร์รอลูกค้ารับ"));
    const a = el("a", "btn secondary", "ไปหน้าแพ็ก"); a.href = "/admin/packing/"; host.append(a);
    return;
  }
  for (const o of list) {
    const card = el("article", "pack-card pickup-card"), title = el("h3", "", o.id);
    title.append(el("span", "tag", o.delivery === "event" ? "รับที่งาน" : "นัดรับในเมือง"));
    if (o.isTest) title.append(el("span", "tag", "ทดสอบ"));
    if ("packedAt" in o) title.append(el("span", o.packedAt ? "tag ship-done" : "tag ship-wait", o.packedAt ? "แพ็กแล้ว" : "รอแพ็ก")); // 25 Dec 2026
    card.append(title, el("p", "pack-who", o.name + " · " + o.roundId));
    if (collect(o)) card.append(el("p", "pack-pay", "เก็บเงินตอนลูกค้ารับ " + baht(o.total)));
    const pieces = o.items.reduce((n, i) => n + i.qty, 0);
    card.append(el("p", "pickup-items", pieces + " ตัว: " + o.items.map((i) => i.name + " " + SL[i.sleeve] + " " + i.size + " ×" + i.qty).join(", ")));
    const row = el("div", "row");
    if (o.moves.includes("ส่งมอบแล้ว")) {
      const b = el("button", "", collect(o) ? "รับเงิน ลูกค้ารับแล้ว" : "ลูกค้ารับแล้ว"); b.type = "button"; b.onclick = () => handOver(o); row.append(b);
    } else row.append(el("p", "muted", "บันทึกจากหน้านี้ไม่ได้ ดูในหน้าออเดอร์"));
    if (o.phone) { const tel = el("a", "btn secondary", "โทรหาลูกค้า"); tel.href = "tel:" + String(o.phone).replace(/[^0-9+]/g, ""); row.append(tel); }
    card.append(row); host.append(card);
  }
}

// Resolves true when confirmed; for pay-on-site orders the typed amount must equal the order total.
function confirmHandOver(o) {
  return new Promise((resolve) => {
    const typed = typedAmount(o);
    $("dlgT").textContent = (collect(o) ? "รับเงิน ลูกค้ารับแล้ว " : "ลูกค้ารับแล้ว ") + o.id;
    $("dlgP").textContent = typed ? "ยอดที่ต้องได้รับ " + baht(o.total) + " — พิมพ์ยอดที่ได้รับจริงเพื่อยืนยัน" : o.name + " รับของครบแล้ว?";
    $("dlgIn").hidden = !typed; $("dlgInput").value = ""; notice($("dlgErr"), "");
    let settled = false;
    const done = (v) => { if (settled) return; settled = true; $("dlg").close(); resolve(v); };
    $("dlgForm").onsubmit = (e) => {
      e.preventDefault();
      if (typed && Number($("dlgInput").value.trim()) !== o.total) { notice($("dlgErr"), "ยอดไม่ตรงกับยอดออเดอร์", true); return; }
      done(typed ? Number($("dlgInput").value.trim()) : true);
    };
    $("dlgNo").onclick = () => done(null);
    $("dlg").onclose = () => done(null);
    $("dlg").showModal();
  });
}

async function handOver(o) {
  if (busy) return;
  const amount = await confirmHandOver(o);
  if (amount === null) return;
  busy = true;
  try {
    await api("/api/admin/orders/" + encodeURIComponent(o.id) + "/status", { method: "POST", body: { from: o.status, to: "ส่งมอบแล้ว", ...(typedAmount(o) ? { amount } : {}) } });
    busy = false; await load(); await redrawBar();
    notice($("notice"), "บันทึกว่า " + o.id + " ลูกค้ารับแล้ว");
  } catch (e) { busy = false; notice($("notice"), msg(e), true); await load(); }
}

async function load() {
  const includeTest = $("test").checked;
  try { orders = (await api("/api/admin/orders?queue=pickup&includeTest=" + (includeTest ? "1" : "0"))).orders; draw(); }
  catch (e) { notice($("notice"), msg(e), true); }
}
$("test").checked = false; // test orders never show on the live admin
$("test").onchange = async () => { store.set("norx-include-test", $("test").checked ? "1" : "0"); await load(); await redrawBar(); };
$("q").oninput = draw;
await load();
redrawBar = await mountWorkflowBar($("workflowBar"), "pickup");
