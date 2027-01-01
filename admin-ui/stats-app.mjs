import { $, api, notice, errText, el } from "./common.mjs";
import { PAGE as PAGE0, REF, tagName } from "./stats-names.mjs";
const fmt = (n) => Number(n || 0).toLocaleString("th-TH");
let PAGE = { ...PAGE0 }; // run pages get their titles once the run list arrives
const DEV = { mobile: "มือถือ", desktop: "คอมพิวเตอร์", tablet: "แท็บเล็ต" };
const thDay = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "UTC" });
const thDayW = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const baht = (n) => fmt(n) + " บาท";
const CH = { web: "เว็บไซต์", facebook: "Facebook", manual: "แอดมินลงเอง", old: "ระบบเก่า" };
const SLEEVE = { short: "แขนสั้น", long: "แขนยาว" };
const CLICK = { signup_open: "เปิดใบลงชื่อ", signup_submit: "กดส่งใบลงชื่อ", size_pick: "กดเลือกไซส์เสื้อ", add: "กดเพิ่มเสื้อ (+)", checkout: "กดไปชำระเงิน", order_submit: "กดยืนยันสั่งซื้อ", chat: "กดทักแชทเพจ", facebook: "กดไปดูโพสต์ Facebook", instagram: "กดไป Instagram" };
const pct = (a, b) => b ? (Math.round(a / b * 1000) / 10).toLocaleString("th-TH") + "%" : "–";
function tagRows(list, empty) { // tag name, big number of visits, one short line of what they did next
  const ul = $("tags"); ul.replaceChildren();
  if (!list.length) { ul.append(el("li", "muted", empty)); return; }
  for (const t of list) {
    const li = el("li"); li.append(el("span", null, t.tag), el("strong", null, fmt(t.visits) + " คน"), el("small", null, "ลงชื่อ " + fmt(t.signup) + " · สั่งเสื้อ " + fmt(t.order) + " · กดปุ่ม " + fmt(t.clicks) + " ครั้ง")); ul.append(li);
  }
}
function convRows(list, empty) { // label, big %, one short line of the two numbers under the label
  const ul = $("conv"); ul.replaceChildren();
  if (!list.length) { ul.append(el("li", "muted", empty)); return; }
  for (const [label, done, doneWord, seen] of list) {
    const li = el("li"); li.append(el("span", null, label), el("strong", null, pct(done, seen)), el("small", null, fmt(done) + " " + doneWord + " · เปิดหน้า " + fmt(seen) + " ครั้ง")); ul.append(li);
  }
}
const change = (now, before) => { if (!before) return ""; const p = Math.round((now - before) / before * 100); return (p >= 0 ? "+" : "") + p + "% จากช่วงก่อน"; };

function rows(id, list, empty) {
  const ul = $(id); ul.replaceChildren();
  if (!list.length) { ul.append(el("li", "muted", empty)); return; }
  const max = Math.max(...list.map((x) => x[1]), 1);
  for (const [label, n] of list) {
    const li = el("li"); li.append(el("span", null, label), el("span", "n", fmt(n)));
    const bar = el("i"), fill = el("b"); fill.style.width = (n / max * 100) + "%"; bar.append(fill); li.append(bar); ul.append(li);
  }
}
function merge(list, key, names) { // Facebook has several hosts: add them up under one name
  const m = new Map(); for (const x of list) { const k = names[x[key]] ?? x[key]; m.set(k, (m.get(k) || 0) + x.views); }
  return [...m].sort((a, b) => b[1] - a[1]);
}
function kpi(label, value, sub, src, sub2) {
  const d = el("div", "stats-kpi"); d.append(el("span", "muted", label), el("strong", null, value)); if (sub) d.append(el("small", null, sub)); if (sub2) d.append(el("small", "muted", sub2)); d.append(el("span", "stats-src", src)); return d;
}
function render(s) {
  const w = s.web, k = $("kpis"); k.replaceChildren();
  const webOk = w.connected && !w.error;
  k.append(kpi("คนเข้าเว็บ", webOk ? fmt(w.total.visits) : "–", webOk ? change(w.total.visits, w.previous.visits) : (w.connected ? "ดึงจาก Cloudflare ไม่ได้" : "ยังไม่ได้ต่อ Cloudflare"), "Cloudflare"));
  k.append(kpi("หน้าที่ถูกเปิด", webOk ? fmt(w.total.views) : "–", webOk ? change(w.total.views, w.previous.views) : "", "Cloudflare"));
  const o = s.orders;
  const before = s.range.days + " วันก่อนหน้า: ";
  k.append(kpi("ออเดอร์เสื้อ", fmt(o.orders), fmt(o.pieces) + " ตัว", "ระบบออเดอร์ของ NORX", before + fmt(o.previousOrders) + " ออเดอร์"));
  k.append(kpi("ยอดขายเสื้อ", baht(o.baht), "รับเงินแล้ว " + baht(o.paidBaht) + " · ยังไม่ได้รับ " + baht(o.unpaidBaht), "ระบบออเดอร์ของ NORX", before + baht(o.previousBaht)));
  rows("channels", Object.entries(o.channels || {}).sort((a, b) => b[1] - a[1]).map(([c, n]) => [CH[c] ?? c, n]), "ยังไม่มีออเดอร์ในช่วงนี้");
  rows("top", (o.top || []).map((t) => [t.product + " · " + (SLEEVE[t.sleeve] ?? t.sleeve) + " · " + t.size, t.qty]), "ยังไม่มีออเดอร์ในช่วงนี้");
  runRows(s.runs || {}, webOk ? w.pages : null);
  if (webOk) {
    rows("days", w.daily.slice().reverse().map((d) => [thDayW(d.day), d.visits]), "ยังไม่มีข้อมูล"); // phone-friendly: one row per day, newest first, number beside the bar
    rows("pages", w.pages.map((p) => [PAGE[p.path] ?? p.path, p.views]), "ยังไม่มีข้อมูล");
    rows("refs", merge(w.referrers, "host", REF), "ยังไม่มีข้อมูล");
    rows("devices", merge(w.devices, "type", DEV), "ยังไม่มีข้อมูล");
    const views = (paths) => w.pages.filter((p) => paths.includes(p.path)).reduce((a, p) => a + p.views, 0);
    const shirtViews = views(["/home-terrain/", "/woven-stride/"]), webOrders = (o.channels || {}).web || 0;
    const conv = [["หน้าเสื้อ (สั่งผ่านเว็บ)", webOrders, "ออเดอร์", shirtViews]];
    convRows(conv, "ยังไม่มีข้อมูล");
  } else {
    const why = w.connected ? "ดึงข้อมูลจาก Cloudflare ไม่ได้: " + w.error : "ยังไม่ได้ใส่คีย์ Cloudflare (CF_ANALYTICS_TOKEN) ในหลังบ้าน";
    rows("days", [], why); for (const id of ["pages", "refs", "devices"]) rows(id, [], "รอเชื่อม Cloudflare"); convRows([], "รอเชื่อม Cloudflare");
  }
  const c = s.clicks || {};
  if (!c.connected) { rows("clicks", [], "ยังไม่ได้ต่อ Cloudflare"); tagRows([], "ยังไม่ได้ต่อ Cloudflare"); }
  else if (c.empty) { rows("clicks", [], "ยังไม่มีข้อมูล ตัวนับเริ่มนับเมื่อขึ้นเว็บ"); tagRows([], "ยังไม่มีข้อมูล"); }
  else if (c.error) { rows("clicks", [], "ดึงข้อมูลไม่ได้: " + c.error); tagRows([], "ดึงข้อมูลไม่ได้"); }
  else {
    rows("clicks", (c.buttons || []).map((b) => [CLICK[b.key] ?? b.key, b.n]), "ยังไม่มีคนกดในช่วงนี้");
    tagRows((c.tags || []).map((t) => ({ ...t, tag: tagName(t.tag) })), "ยังไม่มีคนเข้าจากลิงก์ติดป้ายในช่วงนี้");
  }
  $("live").textContent = thDay(s.range.from) + " – " + thDay(s.range.to) + (webOk ? " · ยอดเข้าชมอัปเดตทุก 10 นาที" : "");
}
// [Claude] 25 Dec 2026: latest NORX runs with views, sign-ups and who came; a tap opens the run summary.
function runRows(r, pages) {
  const ul = $("runs"); ul.replaceChildren();
  if (!r.connected) { ul.append(el("li", "muted", "ยังไม่ได้ต่อฐานข้อมูลนัด")); return; }
  if (r.error) { ul.append(el("li", "muted", r.error)); return; }
  if (!r.runs?.length) { ul.append(el("li", "muted", "ยังไม่มีนัด")); return; }
  const todayStr = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  for (const x of r.runs) {
    PAGE["/events/" + x.slug + "/"] = x.title;
    const v = pages ? pages.filter((p) => p.path === "/events/" + x.slug + "/" || p.path === "/events/" + x.slug).reduce((a, p) => a + p.views, 0) : null;
    const came = x.checkins + x.walkins, done = x.date < todayStr;
    const a = el("a"); a.href = "/admin/stats/run/?id=" + x.id;
    a.append(el("strong", null, x.title), el("small", null, thDayW(x.date) + " · เปิดหน้า " + (v == null ? "–" : fmt(v)) + " · ลงชื่อ " + fmt(x.signups) + (done ? " · มาวิ่ง " + fmt(came) : "")),
      el("span", "tag" + (done ? "" : " ok"), done ? "จบแล้ว" : "เปิดอยู่"));
    const li = el("li"); li.append(a); ul.append(li);
  }
}
const todayBkk = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
let current = 7, shown = null;
// Codex audit #05: the pressed range button and the date line always belong to the numbers on screen. Only the newest request
// may change the page; a failed one keeps the last good numbers and says which range they are, with a retry.
const rangeName = (r) => (r.from ? thDay(r.from) + " – " + thDay(r.to) : r.days + " วัน");
const pressRange = (r) => { for (const b of document.querySelectorAll(".stats-range button")) b.setAttribute("aria-pressed", String(r ? (r.from ? b.dataset.days === "custom" : +b.dataset.days === r.days) : false)); };
async function load(days, from, to) {
  const want = from ? { days: 0, from, to } : { days }, key = from ? from + "_" + to : String(days); current = key;
  pressRange(want); $("live").textContent = "กำลังโหลด " + rangeName(want) + "…"; $("main").setAttribute("aria-busy", "true");
  try {
    const s = await api("/api/admin/stats?" + (from ? "from=" + from + "&to=" + to : "days=" + days));
    if (key !== current) return;
    notice($("notice"), ""); render(s); shown = want;
  } catch (e) {
    if (key !== current) return;
    pressRange(shown);
    const n = $("notice"); notice(n, "โหลดข้อมูล " + rangeName(want) + " ไม่ได้ (" + errText(e) + ")" + (shown ? " ตอนนี้ยังแสดงข้อมูล " + rangeName(shown) : ""), true);
    const retry = el("button", "secondary small", "ลองอีกครั้ง"); retry.type = "button"; retry.onclick = () => load(days, from, to); n.append(" ", retry);
    $("live").textContent = shown ? "ยังแสดงข้อมูล " + rangeName(shown) : "";
  } finally { if (key === current) $("main").removeAttribute("aria-busy"); }
}
for (const b of document.querySelectorAll(".stats-range button")) b.addEventListener("click", () => {
  if (b.dataset.days === "custom") { const open = $("custom").hidden; $("custom").hidden = !open; b.setAttribute("aria-expanded", String(open)); if (open) { $("to").max = $("from").max = todayBkk(); if (!$("to").value) $("to").value = todayBkk(); $("from").focus(); } return; }
  $("custom").hidden = true; document.querySelector("[data-days=custom]").setAttribute("aria-expanded", "false"); load(+b.dataset.days);
});
$("custom").addEventListener("submit", (e) => {
  e.preventDefault(); let f = $("from").value, t = $("to").value; if (!f || !t) return; if (f > t) [f, t] = [t, f];
  const span = (Date.parse(t) - Date.parse(f)) / 864e5 + 1;
  if (span > 92) { notice($("notice"), "เลือกได้สูงสุด 92 วัน", true); return; }
  load(0, f, t);
});
load(7);
