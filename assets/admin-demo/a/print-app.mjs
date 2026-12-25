// Print-only page (/admin/print/): list paid, not-yet-shipped shipping orders, preview and print labels.
// Uses only /api/admin/print/* (allowed for the owner and the print helper). No edits, no status changes.
import { $, api, notice, el, errText } from "./common.mjs";
import { loadAssets, buildLabel, renderA6, renderA4Sheets, renderA5Sheets, canvasToPng, canvasesToPdf, download, printCanvases } from "./label-canvas.mjs";
import { SIZES } from "./label-layout.mjs";

const sel = new Set(); let orders = [], data = new Map(), sender = null, lastPrintIds = [], timer, layouts = [], version = 0;
const fmt = () => document.querySelector('input[name="fmt"]:checked').value;
const ids = () => orders.map((o) => o.id).filter((i) => sel.has(i));
const MESSAGES = { OUT_OF_SCOPE: "บางออเดอร์ส่งแล้วหรือถูกยกเลิกไปแล้ว รีเฟรชรายการแล้วลองใหม่", ACCESS_REQUIRED: "ไม่มีสิทธิ์ใช้หน้านี้ ลองออกจากระบบแล้วเข้าใหม่ด้วยอีเมลที่ได้รับอนุญาต" };
const message = (e) => MESSAGES[e.code] ?? errText(e);

async function loadOrders() {
  const p = new URLSearchParams({ q: $("q").value, printed: $("printed").value });
  try { orders = (await api("/api/admin/print/orders?" + p)).orders; } catch (e) { notice($("notice"), message(e), true); return; }
  for (const i of [...sel]) if (!orders.some((o) => o.id === i)) sel.delete(i);
  const ul = $("list"); ul.replaceChildren();
  if (!orders.length) ul.append(el("li", "muted", "ไม่มีออเดอร์ที่รอพิมพ์ป้าย"));
  for (const o of orders) {
    const li = el("li"), cb = el("input"); cb.type = "checkbox"; cb.checked = sel.has(o.id); cb.id = "o" + o.id;
    cb.addEventListener("change", () => { cb.checked ? sel.add(o.id) : sel.delete(o.id); changed(); });
    const lab = el("label", "grow"); lab.htmlFor = cb.id;
    const t = el("strong", "", o.orderNo);
    if (o.isTest) t.append(el("span", "tag", "ทดสอบ"));
    if (o.printedCount) t.append(el("span", "tag", "พิมพ์แล้ว ×" + o.printedCount));
    if (!o.ready) t.append(el("span", "tag", "รอรับของจากโรงงาน"));
    lab.append(t, el("br"), document.createTextNode(o.recipient), el("br"), el("small", "muted", o.itemCount + " ชิ้น"));
    li.append(cb, lab); ul.append(li);
  }
  changed();
}

async function fetchLabels(v) {
  const want = ids().filter((i) => !data.has(i));
  if (want.length || !sender) {
    const r = await api("/api/admin/print/labels", { method: "POST", body: { ids: want.length ? want : ids() } });
    if (v !== version) return null;
    sender = r.sender;
    for (const l of r.labels) data.set(l.id, l);
    if (r.missing.length) notice($("notice"), MESSAGES.OUT_OF_SCOPE, true);
  }
  return ids().map((i) => data.get(i)).filter(Boolean);
}

async function refresh() {
  const v = version;
  $("count").textContent = "เลือก " + sel.size + " รายการ";
  $("slotRow").hidden = fmt() !== "A4"; $("slotRowA5").hidden = fmt() !== "A5";
  const c = $("preview"); c.getContext("2d").clearRect(0, 0, c.width, c.height);
  if (!sel.size) { layouts = []; $("selectionHint").textContent = "เลือกออเดอร์เพื่อดูตัวอย่างป้าย"; notice($("warn"), ""); return; }
  let labels; try { labels = await fetchLabels(v); } catch (e) { if (v === version) notice($("notice"), message(e), true); return; }
  if (!labels || v !== version) return;
  layouts = labels.map((l) => buildLabel(l, sender, fmt()));
  const problems = [];
  if (!sender) problems.push("ร้านยังไม่ได้ตั้งค่าผู้ส่ง — แจ้งเจ้าของร้านก่อนพิมพ์");
  layouts.forEach((l, i) => { const w = l.warnings.filter((x) => x !== "SENDER_MISSING"); if (w.length) problems.push(labels[i].orderNo + ": ข้อความยาวเกินป้าย — แจ้งเจ้าของร้านให้แก้ที่อยู่ก่อนพิมพ์"); });
  notice($("warn"), problems.join("\n"), true);
  $("selectionHint").textContent = layouts.length ? "ตรวจชื่อ ที่อยู่ และรายการสินค้าในตัวอย่างก่อนพิมพ์" : "ไม่มีป้ายให้พิมพ์";
  for (const b of ["png", "pdf", "print"]) $(b).disabled = problems.length > 0 || !layouts.length;
  if (!layouts.length) return;
  const ppi = 110, prev = fmt() === "A4" ? renderA4Sheets(layouts, ppi, { startSlot: +$("slot").value })[0] : fmt() === "A5" ? renderA5Sheets(layouts, ppi, { startSlot: +$("slotA5").value })[0] : renderA6(layouts[0], ppi);
  const upright = fmt() === "A5"; // read upright on screen; print/export keep the A5 portrait sheet
  c.width = upright ? prev.height : prev.width; c.height = upright ? prev.width : prev.height;
  const ctx = c.getContext("2d");
  if (upright) { ctx.translate(0, c.height); ctx.rotate(-Math.PI / 2); }
  ctx.drawImage(prev, 0, 0);
}
const changed = () => { version++; for (const b of ["png", "pdf", "print"]) $(b).disabled = true; clearTimeout(timer); timer = setTimeout(refresh, 80); };

const pages = () => fmt() === "A4" ? { canv: renderA4Sheets(layouts, 300, { startSlot: +$("slot").value }), ...SIZES.A4, name: "A4" }
  : fmt() === "A5" ? { canv: renderA5Sheets(layouts, 300, { startSlot: +$("slotA5").value }), ...SIZES.A5, name: "A5" }
  : { canv: layouts.map((l) => renderA6(l, 300)), ...SIZES.A6, name: "A6" };
const stamp = () => new Date().toISOString().slice(0, 10);

$("png").addEventListener("click", async () => {
  const p = pages(), labels = ids().map((i) => data.get(i)).filter(Boolean);
  for (const [i, c] of p.canv.entries()) download(await canvasToPng(c, 300), p.name === "A6" ? `NORX-label-${labels[i].orderNo}.png` : `NORX-${p.name}-${stamp()}-${i + 1}.png`, "image/png");
});
$("pdf").addEventListener("click", async () => { const p = pages(); download(await canvasesToPdf(p.canv, p.w, p.h), `NORX-labels-${p.name}-${stamp()}.pdf`, "application/pdf"); });
$("print").addEventListener("click", async () => { const p = pages(); lastPrintIds = ids().filter((i) => data.has(i)); await printCanvases(p.canv, p.w, p.h); $("afterPrint").hidden = false; });
$("markPrinted").addEventListener("click", async () => {
  $("markPrinted").disabled = true;
  try { await api("/api/admin/print/printed", { method: "POST", body: { ids: lastPrintIds } }); $("afterPrint").hidden = true; await loadOrders(); notice($("notice"), "บันทึกว่าพิมพ์แล้ว " + lastPrintIds.length + " รายการ (สถานะออเดอร์ไม่เปลี่ยน)"); }
  catch (e) { notice($("notice"), message(e), true); }
  finally { $("markPrinted").disabled = false; }
});
$("dismissPrint").addEventListener("click", () => { $("afterPrint").hidden = true; });

$("all").addEventListener("click", () => { for (const o of orders) sel.add(o.id); for (const cb of $("list").querySelectorAll("input")) cb.checked = true; changed(); });
$("none").addEventListener("click", () => { sel.clear(); for (const cb of $("list").querySelectorAll("input")) cb.checked = false; changed(); });
$("q").addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(loadOrders, 250); });
$("printed").addEventListener("change", loadOrders);
for (const r of document.querySelectorAll('input[name="fmt"]')) r.addEventListener("change", changed);
$("slot").addEventListener("change", changed);
$("slotA5").addEventListener("change", changed);
(async () => { await loadAssets("/assets/admin-demo/a/norx-logo.png"); await loadOrders(); })().catch((e) => notice($("notice"), message(e), true));
