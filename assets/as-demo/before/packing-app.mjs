// Packing sheet: one place to see, per delivery method, which customer gets which model, size and quantity, plus the total
// to pick. Read-only: ticking an item is a private checklist on this device and never changes an order.
import { $, api, el, notice } from "./common.mjs";
import { store } from "./autorefresh.mjs";
import { mountWorkflowBar } from "./workflow-bar.mjs";
const SL = { short: "แขนสั้น", long: "แขนยาว" };
const VIA = [["all", "ทั้งหมด"], ["ship", "จัดส่ง"], ["city", "นัดรับในเมือง"], ["event", "รับที่งาน"]];
const SIZE_ORDER = ["XS", "S", "M", "L", "XL", "2XL", "XXL", "3XL", "XXXL", "4XL", "5XL"];
const rank = (s) => { const i = SIZE_ORDER.indexOf(String(s).toUpperCase()); return i < 0 ? 99 : i; };
const baht = (n) => Number(n).toLocaleString("th-TH");
let orders = [], via = new URLSearchParams(location.search).get("via") || "all", redrawBar = () => {};
const ticks = { key: "norx-pack-ticks", get() { try { return new Set(JSON.parse(sessionStorage.getItem(this.key) || "[]")); } catch { return new Set(); } }, save(s) { try { sessionStorage.setItem(this.key, JSON.stringify([...s])); } catch {} } };

function drawFilter() {
  const counts = Object.fromEntries(VIA.map(([k]) => [k, shown(k).length]));
  $("deliveryFilter").replaceChildren(...VIA.map(([key, label]) => {
    const b = el("button", "secondary filter-chip", label + " " + counts[key]); b.type = "button";
    b.setAttribute("aria-pressed", String(key === via));
    // Tap a chip to show its orders; tap the chosen chip again to hide the list (nothing chosen, chips back to plain).
    b.onclick = () => { via = key === via ? "none" : key; const u = new URL(location.href); if (via === "none") u.searchParams.delete("via"); else u.searchParams.set("via", via); history.replaceState(null, "", u); draw(); };
    return b;
  }));
}
const shown = (key = via) => orders.filter((o) => (key === "all" || o.delivery === key) && (!$("readyOnly").checked || o.ready));

function draw() {
  drawFilter();
  $("print").disabled = via === "none";
  if (via === "none") {
    $("sumScope").textContent = "";
    $("pickSummary").replaceChildren(el("p", "muted pick-hint", "แตะวิธีรับด้านบนเพื่อดูรายการ"));
    $("packList").replaceChildren();
    return;
  }
  const list = shown(), label = VIA.find(([k]) => k === via)?.[1] ?? "";
  $("sumScope").textContent = "· " + label + " · " + list.length + " ออเดอร์";
  // Pick totals count only pieces already in hand.
  const sum = new Map();
  for (const o of list) for (const it of o.items) {
    if (!it.received) continue;
    const key = [it.product, it.fitName, it.sleeve, it.size].join("|");
    sum.set(key, { ...it, n: (sum.get(key)?.n ?? 0) + it.received });
  }
  const rows = [...sum.values()].sort((a, b) => a.product.localeCompare(b.product, "th") || a.sleeve.localeCompare(b.sleeve) || rank(a.size) - rank(b.size));
  // One line per model and sleeve with its sizes side by side: short enough to read on a phone and to print.
  const groups = new Map();
  for (const r of rows) {
    const key = r.product + "|" + r.fitName + "|" + r.sleeve;
    if (!groups.has(key)) groups.set(key, { title: r.product + " · " + r.fitName + " · " + SL[r.sleeve], sizes: [], n: 0 });
    const g = groups.get(key); g.sizes.push(r); g.n += r.n;
  }
  const box = $("pickSummary"); box.replaceChildren();
  if (!rows.length) box.append(el("p", "muted", "ไม่มีเสื้อรอแพ็กในวิธีรับนี้"));
  else {
    const ul = el("ul", "pick-groups");
    for (const g of groups.values()) {
      const li = el("li", "pick-group"), head = el("div", "pick-head");
      head.append(el("strong", "", g.title), el("span", "pick-n", g.n + " ตัว"));
      const sizes = el("div", "pick-sizes");
      // Tap a size once you have pulled that many shirts from the pile; tap again to undo. Kept on this device only.
      for (const r of g.sizes) {
        const id = "s-" + [r.product, r.fitName, r.sleeve, r.size, r.n].join("|"), b = el("button", "pick-size", r.size + " × " + r.n); b.type = "button";
        const show = (on) => { b.setAttribute("aria-pressed", String(on)); b.textContent = (on ? "✓ " : "") + r.size + " × " + r.n; };
        show(ticks.get().has(id));
        b.onclick = () => { const s = ticks.get(), on = !s.has(id); on ? s.add(id) : s.delete(id); ticks.save(s); show(on); };
        sizes.append(b);
      }
      li.append(head, sizes); ul.append(li);
    }
    const total = el("p", "pick-total"); total.append(el("strong", "", "รวมทั้งหมด " + rows.reduce((n, r) => n + r.n, 0) + " ตัว"));
    box.append(ul, total);
  }
  const done = ticks.get(), host = $("packList"); host.replaceChildren();
  if (!list.length) host.append(el("p", "muted", $("readyOnly").checked ? "ยังไม่มีออเดอร์ที่ของครบในวิธีรับนี้" : "ไม่มีออเดอร์ที่รับของแล้วรอแพ็ก"));
  for (const o of list) {
    const card = el("article", "pack-card" + (o.ready ? "" : " pack-short")), title = el("h3", "", o.orderNo);
    title.append(el("span", "tag", VIA.find(([k]) => k === o.delivery)?.[1] ?? o.delivery));
    if (o.isTest) title.append(el("span", "tag", "ทดสอบ"));
    title.append(el("span", o.ready ? "tag ship-done" : "tag ship-wait", o.ready ? "ของครบ" : "ขาด " + o.missing + " ตัว"));
    if (o.delivery === "ship" && o.printedCount) title.append(el("span", "tag", "พิมพ์ใบปะหน้าแล้ว"));
    card.append(title, el("p", "pack-who", (o.delivery === "ship" ? o.recipient || o.customer : o.customer) + " · " + o.round));
    if (o.paymentStatus === "deferred_on_site") card.append(el("p", "pack-pay", "เก็บเงินหน้างาน " + baht(o.total) + " บาท"));
    const mates = o.delivery === "ship" && o.recipientKey ? list.filter((x) => x !== o && x.recipientKey === o.recipientKey) : [];
    if (mates.length) card.append(el("p", "muted", "รวมกล่องได้กับ " + mates.map((m) => m.orderNo).join(", ")));
    const ul = el("ul", "pack-items");
    o.items.forEach((it, i) => {
      const li = el("li"), id = "t-" + o.orderNo + "-" + i, cb = el("input"); cb.type = "checkbox"; cb.id = id; cb.checked = done.has(id);
      cb.onchange = () => { const s = ticks.get(); cb.checked ? s.add(id) : s.delete(id); ticks.save(s); };
      const lab = el("label", "", it.product + " · " + it.fitName + " · " + SL[it.sleeve] + " · ไซส์ " + it.size + " × " + it.qty); lab.htmlFor = id;
      if (it.received < it.qty) lab.append(el("span", "muted", " (ได้แล้ว " + it.received + ")"));
      li.append(cb, lab); ul.append(li);
    });
    card.append(ul); host.append(card);
  }
}

async function load() {
  const includeTest = $("test").checked;
  $("pickupLink").href = "/admin/pickup/?includeTest=" + (includeTest ? "1" : "0");
  try { orders = (await api("/api/admin/packing?includeTest=" + (includeTest ? "1" : "0"))).orders; draw(); notice($("notice"), ""); }
  catch (e) { notice($("notice"), e.userMessage || "โหลดข้อมูลไม่ได้ (" + (e.code || e.message) + ")", true); }
}
$("test").checked = false; // test orders never show on the live admin
$("test").onchange = async () => { store.set("norx-include-test", $("test").checked ? "1" : "0"); await load(); await redrawBar(); };
$("readyOnly").onchange = draw;
// Printing can't open inside a home-screen app or a chat app's browser (LINE, Facebook, Instagram): say so instead of doing nothing.
const cantPrint = () => navigator.standalone === true || matchMedia("(display-mode: standalone)").matches || /\bLine\/|FBAN|FBAV|Instagram/i.test(navigator.userAgent);
$("print").onclick = () => { if (cantPrint()) { $("printHint").textContent = "พิมพ์จากแอปนี้ไม่ได้ เปิดใน Safari หรือ Chrome หรือบนคอม แล้วกดอีกครั้ง"; $("printHint").classList.add("print-warn"); return; } window.print(); };
await load();
redrawBar = await mountWorkflowBar($("workflowBar"), "pack");
