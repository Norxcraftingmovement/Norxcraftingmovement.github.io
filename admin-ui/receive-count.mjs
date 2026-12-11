// Receive by count: the shop's bundles are split only by model and sleeve, sometimes across lots and sizes. The owner sorts
// by size, counts, and types one number per model + fit + sleeve + size. The page fills the oldest lot and the earliest
// order first, shows what that does (orders now complete, orders still short, pieces left over) and saves only after review.
import { $, api, el, notice } from "./common.mjs";
const SL = { short: "แขนสั้น", long: "แขนยาว" };
const SIZE_ORDER = ["XS", "S", "M", "L", "XL", "2XL", "XXL", "3XL", "XXXL", "4XL", "5XL"];
const sizeRank = (s) => { const i = SIZE_ORDER.indexOf(String(s).toUpperCase()); return i < 0 ? 99 : i; };
let pool = [], groups = [], includeTest = false, plan = null;

export async function loadReceivePool(withTest, onSaved) {
  includeTest = withTest;
  const box = $("receiveGroups"); if (!box) return;
  try { pool = (await api("/api/admin/receive/pool?includeTest=" + (includeTest ? "1" : "0"))).lines; }
  catch (e) { notice($("receiveError"), e.userMessage || "โหลดรายการรอรับไม่ได้ (" + (e.code || e.message) + ")", true); return; }
  const byKey = new Map();
  for (const line of pool) {
    const key = [line.product, line.fitName, line.sleeve, line.size].join("|");
    if (!byKey.has(key)) byKey.set(key, { key, product: line.product, fitName: line.fitName, sleeve: line.sleeve, size: line.size, lines: [], waiting: 0, lots: new Map() });
    const g = byKey.get(key), left = line.qty - line.received;
    g.lines.push(line); g.waiting += left; g.lots.set(line.roundName || line.round, (g.lots.get(line.roundName || line.round) ?? 0) + left);
  }
  groups = [...byKey.values()].sort((a, b) => a.product.localeCompare(b.product, "th") || a.fitName.localeCompare(b.fitName, "th") || a.sleeve.localeCompare(b.sleeve) || sizeRank(a.size) - sizeRank(b.size));
  plan = null; $("receivePreview").replaceChildren(); $("receiveSave").hidden = true; notice($("receiveError"), "");
  $("receiveTotal").textContent = pool.length ? "รอรับทั้งหมด " + groups.reduce((n, g) => n + g.waiting, 0) + " ตัว จาก " + new Set(pool.map((l) => l.round)).size + " ล็อต" : "ไม่มีของรอรับจากร้าน";
  $("receiveCheck").hidden = !pool.length;
  box.replaceChildren();
  let heading = "";
  for (const g of groups) {
    const head = g.product + " · " + g.fitName + " · " + SL[g.sleeve];
    if (head !== heading) { heading = head; box.append(el("h3", "receive-model", head)); }
    const row = el("div", "receive-row"), id = "rc-" + groups.indexOf(g), label = el("label", "", "ไซส์ " + g.size);
    label.htmlFor = id;
    const input = el("input"); Object.assign(input, { id, type: "number", min: 0, step: 1, inputMode: "numeric", placeholder: "0" }); input.dataset.key = g.key;
    input.oninput = () => { plan = null; $("receiveSave").hidden = true; $("receivePreview").replaceChildren(); };
    const lots = [...g.lots].map(([lot, n]) => lot + " " + n).join(" · ");
    row.append(label, el("span", "muted receive-wait", "รอรับ " + g.waiting + " ตัว" + (g.lots.size > 1 ? " (" + lots + ")" : "")), input);
    box.append(row);
  }
  $("receiveCheck").onclick = () => preview();
  $("receiveSave").onclick = () => save(onSaved);
}

function preview() {
  const counted = new Map([...$("receiveGroups").querySelectorAll("input")].map((i) => [i.dataset.key, Math.max(0, Math.floor(+i.value || 0))]));
  const add = new Map(), extras = [];
  for (const g of groups) {
    let n = counted.get(g.key) ?? 0; if (!n) continue;
    for (const line of g.lines) { const take = Math.min(n, line.qty - line.received); if (take > 0) { add.set(line.id, take); n -= take; } if (!n) break; }
    if (n > 0) extras.push(g.product + " " + g.fitName + " " + SL[g.sleeve] + " " + g.size + ": เกิน " + n + " ตัว");
  }
  const out = $("receivePreview"); out.replaceChildren(); notice($("receiveError"), "");
  if (!add.size) { notice($("receiveError"), "ใส่จำนวนที่นับได้อย่างน้อยหนึ่งไซส์", true); return; }
  const orders = new Map();
  for (const line of pool) {
    if (!orders.has(line.orderNo)) orders.set(line.orderNo, { round: line.roundName || line.round, delivery: line.delivery, short: [], got: 0 });
    const o = orders.get(line.orderNo), got = add.get(line.id) ?? 0, missing = line.qty - line.received - got;
    o.got += got; if (missing > 0) o.short.push(line.product + " " + SL[line.sleeve] + " " + line.size + " ขาด " + missing);
  }
  const touched = [...orders].filter(([, o]) => o.got > 0), complete = touched.filter(([, o]) => !o.short.length), partial = touched.filter(([, o]) => o.short.length);
  const pieces = [...add.values()].reduce((a, b) => a + b, 0);
  out.append(el("p", "receive-summary", "จะบันทึกรับ " + pieces + " ตัว · ออเดอร์ครบพร้อมแพ็ก " + complete.length + " · ยังไม่ครบ " + partial.length));
  const list = (title, rows) => { if (!rows.length) return; const d = el("div", "receive-list"); d.append(el("h4", "", title)); const ul = el("ul"); for (const r of rows) ul.append(el("li", "", r)); d.append(ul); out.append(d); };
  const via = { ship: "จัดส่ง", city: "นัดรับในเมือง", event: "รับที่งาน" };
  list("ครบแล้ว ไปเตรียมแพ็กได้", complete.map(([no, o]) => no + " · " + o.round + " · " + (via[o.delivery] ?? o.delivery)));
  list("ยังไม่ครบ (บันทึกส่วนที่ได้ไว้ก่อน)", partial.map(([no, o]) => no + " · " + o.short.join(", ")));
  list("ของเกินจากที่รอรับ (ระบบไม่บันทึก ตรวจกับร้านอีกครั้ง)", extras);
  plan = [...add].map(([id, n]) => ({ id, expected: pool.find((l) => l.id === id).received, add: n }));
  $("receiveSave").hidden = false; $("receiveSave").textContent = "ยืนยันรับของ " + pieces + " ตัว";
  out.scrollIntoView({ block: "nearest" });
}

async function save(onSaved) {
  if (!plan) return;
  $("receiveSave").disabled = true;
  try {
    const r = await api("/api/admin/receive/counted", { method: "POST", body: { lines: plan, includeTest } });
    notice($("notice"), "บันทึกรับของ " + r.pieces + " ตัวแล้ว · ออเดอร์ที่ครบพร้อมแพ็ก " + r.ready + " ออเดอร์");
    plan = null; await onSaved?.();
  } catch (e) { notice($("receiveError"), e.userMessage || "บันทึกไม่ได้ (" + (e.code || e.message) + ")", true); }
  finally { $("receiveSave").disabled = false; }
}
