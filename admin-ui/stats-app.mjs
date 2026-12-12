import { $, api, notice, errText, el } from "./common.mjs";
const fmt = (n) => Number(n || 0).toLocaleString("th-TH");
const PAGE = { "/": "หน้าแรก", "/events/": "Events (นัดวิ่ง)", "/community/": "Community", "/events/move-kids-2026/": "MOVE KIDS (หน้าสมัคร)", "/home-terrain/": "Home Terrain (เสื้อ)", "/woven-stride/": "Woven Stride (เสื้อ)", "/cart/": "ตะกร้า", "/help/": "ช่วยเหลือ" };
const REF = { "": "เข้าตรง / ไม่ระบุ", "facebook.com": "Facebook", "l.facebook.com": "Facebook", "m.facebook.com": "Facebook", "www.facebook.com": "Facebook", "lm.facebook.com": "Facebook", "www.google.com": "Google", "l.instagram.com": "Instagram", "www.instagram.com": "Instagram", "line.me": "LINE" };
const DEV = { mobile: "มือถือ", desktop: "คอมพิวเตอร์", tablet: "แท็บเล็ต" };
const thDay = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "UTC" });
const thDayW = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const baht = (n) => fmt(n) + " บาท";
const CH = { web: "เว็บไซต์", facebook: "Facebook", manual: "แอดมินลงเอง", old: "ระบบเก่า" };
const SLEEVE = { short: "แขนสั้น", long: "แขนยาว" };
const CLICK = { signup_open: "เปิดหน้าสมัคร MOVE KIDS", signup_submit: "กดส่งใบสมัคร", size_pick: "กดเลือกไซส์เสื้อ", add: "กดเพิ่มเสื้อ (+)", checkout: "กดไปชำระเงิน", order_submit: "กดยืนยันสั่งซื้อ", chat: "กดทักแชทเพจ", facebook: "กดไปดูโพสต์ Facebook", instagram: "กดไป Instagram" };
const pct = (a, b) => b ? (Math.round(a / b * 1000) / 10).toLocaleString("th-TH") + "%" : "–";
function tagRows(list, empty) { // tag name, big number of visits, one short line of what they did next
  const ul = $("tags"); ul.replaceChildren();
  if (!list.length) { ul.append(el("li", "muted", empty)); return; }
  for (const t of list) {
    const li = el("li"); li.append(el("span", null, t.tag), el("strong", null, fmt(t.visits) + " คน"), el("small", null, "สมัคร " + fmt(t.signup) + " · สั่งเสื้อ " + fmt(t.order) + " · กดปุ่ม " + fmt(t.clicks) + " ครั้ง")); ul.append(li);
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
  const su = s.signups;
  k.append(kpi("สมัคร MOVE KIDS", su.connected && !su.error ? fmt(su.count) : "–", su.connected && !su.error ? "รวมทั้งหมด " + fmt(su.allTime) + " คน" : (su.connected ? su.error : "ยังไม่ได้ต่อฐานข้อมูลงานวิ่ง"), "ระบบสมัครของ NORX"));
  const o = s.orders;
  const before = s.range.days + " วันก่อนหน้า: ";
  k.append(kpi("ออเดอร์เสื้อ", fmt(o.orders), fmt(o.pieces) + " ตัว", "ระบบออเดอร์ของ NORX", before + fmt(o.previousOrders) + " ออเดอร์"));
  k.append(kpi("ยอดขายเสื้อ", baht(o.baht), "รับเงินแล้ว " + baht(o.paidBaht) + " · ยังไม่ได้รับ " + baht(o.unpaidBaht), "ระบบออเดอร์ของ NORX", before + baht(o.previousBaht)));
  rows("channels", Object.entries(o.channels || {}).sort((a, b) => b[1] - a[1]).map(([c, n]) => [CH[c] ?? c, n]), "ยังไม่มีออเดอร์ในช่วงนี้");
  rows("top", (o.top || []).map((t) => [t.product + " · " + (SLEEVE[t.sleeve] ?? t.sleeve) + " · " + t.size, t.qty]), "ยังไม่มีออเดอร์ในช่วงนี้");
  if (webOk) {
    rows("days", w.daily.slice().reverse().map((d) => [thDayW(d.day), d.visits]), "ยังไม่มีข้อมูล"); // phone-friendly: one row per day, newest first, number beside the bar
    rows("pages", w.pages.map((p) => [PAGE[p.path] ?? p.path, p.views]), "ยังไม่มีข้อมูล");
    rows("refs", merge(w.referrers, "host", REF), "ยังไม่มีข้อมูล");
    rows("devices", merge(w.devices, "type", DEV), "ยังไม่มีข้อมูล");
    const views = (paths) => w.pages.filter((p) => paths.includes(p.path)).reduce((a, p) => a + p.views, 0);
    const kidsViews = views(["/events/move-kids-2026/"]), shirtViews = views(["/home-terrain/", "/woven-stride/"]), webOrders = (o.channels || {}).web || 0;
    const conv = [];
    if (su.connected && !su.error) conv.push(["หน้าสมัคร MOVE KIDS", su.count, "คนสมัคร", kidsViews]);
    conv.push(["หน้าเสื้อ (สั่งผ่านเว็บ)", webOrders, "ออเดอร์", shirtViews]);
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
    tagRows(c.tags || [], "ยังไม่มีคนเข้าจากลิงก์ติดป้ายในช่วงนี้");
  }
  $("live").textContent = thDay(s.range.from) + " – " + thDay(s.range.to) + (webOk ? " · ยอดเข้าชมอัปเดตทุก 10 นาที" : "");
}
// Link builder: page + short tag -> https://norxcraftingmovement.com/page?src=tag (the site counter reads ?src=)
const tagClean = (v) => v.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32);
$("make").addEventListener("submit", (e) => {
  e.preventDefault(); const tag = tagClean($("make-tag").value); if (!tag) return;
  $("made-link").textContent = "https://norxcraftingmovement.com" + $("make-page").value + "?src=" + tag;
  $("made").hidden = false; $("made-status").textContent = "";
});
$("made-copy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("made-link").textContent); $("made-status").textContent = "คัดลอกแล้ว"; }
  catch { $("made-status").textContent = "แตะค้างที่ลิงก์เพื่อคัดลอก"; }
});
let current = 7;
async function load(days) {
  current = days;
  for (const b of document.querySelectorAll(".stats-range button")) b.setAttribute("aria-pressed", String(+b.dataset.days === days));
  $("live").textContent = "กำลังโหลด…";
  try { const s = await api("/api/admin/stats?days=" + days); if (days === current) { notice($("notice"), ""); render(s); } }
  catch (e) { notice($("notice"), errText(e), true); $("live").textContent = ""; }
}
for (const b of document.querySelectorAll(".stats-range button")) b.addEventListener("click", () => load(+b.dataset.days));
load(7);
