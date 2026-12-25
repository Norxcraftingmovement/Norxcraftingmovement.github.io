// Packing (25 Dec 2026, แมน: "ทำให้จบใน loop เดียว"). Two ways, one result:
// - on the phone: tick every piece as it goes in the box; when the last one is ticked the order is saved as packed;
// - from paper: print the sheet (only orders still waiting), pack, come back and tap once for the whole sheet.
// Item ticks stay on this device; "packed" is saved on the order (orders.packed_at, migration 0004). Until that
// column exists the page works as before and says the packed switch is not ready.
import { $, api, el, notice } from "./common.mjs";
import { store } from "./autorefresh.mjs";
import { mountWorkflowBar } from "./workflow-bar.mjs";
const SL = { short: "แขนสั้น", long: "แขนยาว" };
const VIA = [["all", "ทั้งหมด"], ["ship", "ส่งพัสดุ"], ["city", "นัดรับในเมือง"], ["event", "รับที่งาน"]];
const baht = (n) => Number(n).toLocaleString("th-TH");
const hhmm = (d) => new Date(d).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });
let orders = [], packedReady = false, via = new URLSearchParams(location.search).get("via") || "all", redrawBar = () => {}, undoTimer = 0;
const session = (key, empty) => ({ get() { try { return JSON.parse(sessionStorage.getItem(key)) ?? empty(); } catch { return empty(); } }, save(v) { try { sessionStorage.setItem(key, JSON.stringify(v)); } catch {} } });
const tickStore = session("norx-pack-ticks", () => []), sheetStore = session("norx-pack-sheet", () => null);
const ticks = { get: () => new Set(tickStore.get()), save: (s) => tickStore.save([...s]) };

const waiting = (key = via) => orders.filter((o) => !o.packed && (key === "all" || o.delivery === key) && (!$("readyOnly").checked || o.ready));
const packed = () => orders.filter((o) => o.packed);

function drawFilter() {
  $("deliveryFilter").replaceChildren(...VIA.map(([key, label]) => {
    const b = el("button", "secondary filter-chip", label + " " + waiting(key).length); b.type = "button";
    b.setAttribute("aria-pressed", String(key === via));
    b.onclick = () => { via = key === via ? "all" : key; const u = new URL(location.href); u.searchParams.set("via", via); history.replaceState(null, "", u); draw(); };
    return b;
  }));
}

async function setPacked(orderNos, isPacked) {
  const r = await api("/api/admin/packing/packed", { method: "POST", body: { orderNos, packed: isPacked } });
  for (const o of orders) if (orderNos.includes(o.orderNo)) o.packed = isPacked;
  return r.changed;
}
function showUndo(text, orderNos) {
  clearTimeout(undoTimer);
  $("undoText").textContent = text; $("undo").hidden = false;
  $("undoBtn").onclick = async () => {
    $("undo").hidden = true;
    try { await setPacked(orderNos, false); draw(); await redrawBar(); } catch (e) { notice($("notice"), e.userMessage || "ยกเลิกไม่ได้", true); }
  };
  undoTimer = setTimeout(() => { $("undo").hidden = true; }, 8000);
}

function card(o) {
  const done = ticks.get();
  const c = el("article", "pack-card" + (o.ready ? "" : " pack-short")), title = el("h3", "", o.delivery === "ship" ? o.recipient || o.customer : o.customer);
  title.append(el("span", "tag", VIA.find(([k]) => k === o.delivery)?.[1] ?? o.delivery));
  if (o.isTest) title.append(el("span", "tag", "ทดสอบ"));
  if (!o.ready) title.append(el("span", "tag ship-wait", "ขาด " + o.missing + " ตัว"));
  c.append(title, el("p", "pack-who", o.orderNo + " · " + o.round));
  if (o.paymentStatus === "deferred_on_site") c.append(el("p", "pack-pay", "เก็บเงินหน้างาน " + baht(o.total) + " บาท"));
  const mates = o.delivery === "ship" && o.recipientKey ? waiting("all").filter((x) => x !== o && x.recipientKey === o.recipientKey) : [];
  if (mates.length) c.append(el("p", "muted", "ใส่กล่องเดียวกันได้กับ " + mates.map((m) => m.orderNo).join(", ")));
  const ul = el("ul", "pack-items"), boxes = [];
  o.items.forEach((it, i) => {
    const li = el("li"), id = "t-" + o.orderNo + "-" + i, cb = el("input"); cb.type = "checkbox"; cb.id = id; cb.checked = done.has(id); boxes.push(cb);
    cb.onchange = async () => {
      const s = ticks.get(); cb.checked ? s.add(id) : s.delete(id); ticks.save(s);
      // Last piece ticked on an order with everything in hand: save it as packed.
      if (!packedReady || !o.ready || !boxes.every((b) => b.checked)) { if (c.querySelector(".pk-done-row")) draw(); return; }
      try { await setPacked([o.orderNo], true); showUndo((o.recipient || o.customer) + " แพ็กแล้ว", [o.orderNo]); draw(); await redrawBar(); }
      catch (e) { notice($("notice"), e.userMessage || "บันทึกแพ็กแล้วไม่ได้", true); }
    };
    const lab = el("label", "", it.product + " · " + it.fitName + " · " + SL[it.sleeve] + " · ไซส์ " + it.size + " × " + it.qty); lab.htmlFor = id;
    if (it.received < it.qty) lab.append(el("span", "muted", " (ได้แล้ว " + it.received + ")"));
    li.append(cb, lab); ul.append(li);
  });
  c.append(ul);
  // Every piece ticked but not saved as packed (after ยกเลิก, or ticked before the switch was ready): one tap to save it.
  if (packedReady && o.ready && boxes.length && boxes.every((b) => b.checked)) {
    const b = el("button", "secondary small", "แพ็กแล้ว"); b.type = "button"; b.setAttribute("aria-label", "บันทึกแพ็กแล้ว " + o.orderNo);
    b.onclick = async () => { b.disabled = true; try { await setPacked([o.orderNo], true); showUndo((o.recipient || o.customer) + " แพ็กแล้ว", [o.orderNo]); draw(); await redrawBar(); } catch (e) { notice($("notice"), e.userMessage || "บันทึกแพ็กแล้วไม่ได้", true); b.disabled = false; } };
    const row = el("div", "pk-done-row"); row.append(b); c.append(row);
  }
  return c;
}

function drawSheet() {
  const sheet = sheetStore.get(), box = $("sheet");
  const left = sheet ? sheet.orderNos.map((n) => orders.find((o) => o.orderNo === n && !o.packed)).filter(Boolean) : [];
  if (!packedReady || !left.length) { box.hidden = true; return; }
  box.hidden = false; $("sheetH").textContent = "ใบที่พิมพ์ " + hhmm(sheet.at) + " · " + left.length + " ออเดอร์";
  const ul = $("sheetList"); ul.replaceChildren();
  for (const o of left) {
    const li = el("li"), cb = el("input"), id = "sh-" + o.orderNo; cb.type = "checkbox"; cb.id = id; cb.checked = true; cb.value = o.orderNo;
    cb.onchange = () => { const n = ul.querySelectorAll("input:checked").length; $("sheetDone").textContent = "แพ็กครบตามใบ " + n + " ออเดอร์"; $("sheetDone").disabled = !n; };
    const lab = el("label", "", (o.recipient || o.customer) + " · " + o.orderNo); lab.htmlFor = id; li.append(cb, lab); ul.append(li);
  }
  $("sheetDone").textContent = "แพ็กครบตามใบ " + left.length + " ออเดอร์"; $("sheetDone").disabled = false;
  $("sheetDone").onclick = async () => {
    const picked = [...ul.querySelectorAll("input:checked")].map((i) => i.value); if (!picked.length) return;
    $("sheetDone").disabled = true;
    try { await setPacked(picked, true); showUndo("แพ็กแล้ว " + picked.length + " ออเดอร์", picked); sheetStore.save(null); draw(); await redrawBar(); } // the sheet is done; unfinished ones stay in รอแพ็ก
    catch (e) { notice($("notice"), e.userMessage || "บันทึกแพ็กแล้วไม่ได้", true); $("sheetDone").disabled = false; }
  };
  $("sheetClose").onclick = () => { sheetStore.save(null); box.hidden = true; };
}

function draw() {
  drawFilter();
  const list = waiting();
  $("listH").textContent = "รอแพ็ก " + list.length;
  $("print").disabled = !list.length;
  $("packHint").textContent = packedReady ? "ติ๊กทุกตัวที่ใส่กล่องแล้ว ครบเมื่อไหร่ ออเดอร์ย้ายไป แพ็กแล้ว เอง"
    : "ติ๊กตัวที่ใส่กล่องแล้ว จำไว้ในเครื่องนี้ (ปุ่มแพ็กแล้วใช้ได้หลังเพิ่มช่องแพ็กแล้วในฐานข้อมูล)";
  const host = $("packList"); host.replaceChildren();
  if (!list.length) host.append(el("p", "muted", $("readyOnly").checked ? "ไม่มีออเดอร์รอแพ็กในวิธีรับนี้" : "ไม่มีออเดอร์ที่รับของแล้วในวิธีรับนี้"));
  for (const o of list) host.append(card(o));
  const done = packed(), pl = $("packedList"); pl.replaceChildren();
  $("packedBox").hidden = !packedReady;
  $("packedH").textContent = "แพ็กแล้ว " + done.length;
  if (!done.length) pl.append(el("li", "muted", "ยังไม่มี"));
  for (const o of done) {
    const li = el("li"), b = el("button", "secondary small", "ยกเลิก"); b.type = "button";
    b.setAttribute("aria-label", "ยกเลิกแพ็กแล้ว " + o.orderNo);
    b.onclick = async () => { b.disabled = true; try { await setPacked([o.orderNo], false); draw(); await redrawBar(); } catch (e) { notice($("notice"), e.userMessage || "ยกเลิกไม่ได้", true); b.disabled = false; } };
    li.append(el("span", "", (o.recipient || o.customer) + " · " + (VIA.find(([k]) => k === o.delivery)?.[1] ?? o.delivery)), b); pl.append(li);
  }
  drawSheet();
}

async function load() {
  const includeTest = $("test").checked;
  $("pickupLink").href = "/admin/pickup/?includeTest=" + (includeTest ? "1" : "0");
  try { const r = await api("/api/admin/packing?includeTest=" + (includeTest ? "1" : "0")); orders = r.orders; packedReady = r.packedReady === true; draw(); notice($("notice"), ""); }
  catch (e) { notice($("notice"), e.userMessage || "โหลดข้อมูลไม่ได้ (" + (e.code || e.message) + ")", true); }
}
$("test").checked = false; // test orders never show on the live admin
$("test").onchange = async () => { store.set("norx-include-test", $("test").checked ? "1" : "0"); await load(); await redrawBar(); };
$("readyOnly").onchange = draw;
// Printing can't open inside a home-screen app or a chat app's browser (LINE, Facebook, Instagram): say so instead of doing nothing.
const cantPrint = () => navigator.standalone === true || matchMedia("(display-mode: standalone)").matches || /\bLine\/|FBAN|FBAV|Instagram/i.test(navigator.userAgent);
$("print").onclick = () => {
  if (cantPrint()) { $("printHint").textContent = "พิมพ์จากแอปนี้ไม่ได้ เปิดใน Safari หรือ Chrome หรือบนคอม แล้วกดอีกครั้ง"; $("printHint").classList.add("print-warn"); return; }
  const list = waiting(); if (!list.length) return;
  sheetStore.save({ at: Date.now(), orderNos: list.map((o) => o.orderNo) }); // the "packed as printed" tap afterwards
  window.print(); drawSheet(); $("sheet").scrollIntoView({ block: "start", behavior: "smooth" });
};
await load();
redrawBar = await mountWorkflowBar($("workflowBar"), "pack");
