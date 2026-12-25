import { $, api, el } from "./common.mjs";
import qrcode from "./qrcode-lib.mjs";
import { SITE, PAGE } from "./stats-names.mjs";
// Tag = channel + today's Bangkok date (MMDD), so two posts on different days count apart. The site counter keeps
// a-z 0-9 _ - only, at most 32 characters (assets/track.js), and these tags fit that.
const today = () => { const d = new Date(Date.now() + 7 * 3600e3); return String(d.getUTCMonth() + 1).padStart(2, "0") + String(d.getUTCDate()).padStart(2, "0"); };
const FIXED = ["/", "/events/", "/community/", "/story/", "/home-terrain/", "/woven-stride/"];
function draw(text) {
  const q = qrcode(0, "M"); q.addData(text); q.make();
  const n = q.getModuleCount(), quiet = 4, c = $("qr"), size = c.width, cell = Math.floor(size / (n + quiet * 2)), off = Math.floor((size - cell * n) / 2);
  const g = c.getContext("2d"); if (!g) return; // no canvas: the link still works without a QR
  g.fillStyle = "#fff"; g.fillRect(0, 0, size, size); g.fillStyle = "#000";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect(off + x * cell, off + y * cell, cell, cell);
  $("save").href = c.toDataURL("image/png");
}
function update() {
  const ch = document.querySelector("input[name=ch]:checked")?.value || "fb-group", tag = ch + "-" + today();
  const url = SITE + $("page").value + "?src=" + tag;
  $("link").textContent = url; $("copied").textContent = "";
  $("save").download = "norx-qr-" + tag + ".png";
  draw(url);
}
async function init() {
  const want = new URLSearchParams(location.search).get("page");
  const sel = $("page"); sel.replaceChildren();
  let runs = [];
  try { const r = await api("/api/admin/stats/runs"); runs = r.runs || []; } catch { /* fixed pages still work */ }
  const todayStr = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  const upcoming = runs.filter((r) => r.date >= todayStr).reverse(), past = runs.filter((r) => r.date < todayStr).slice(0, 3);
  const group = (label, items) => { if (!items.length) return; const og = el("optgroup"); og.label = label; for (const [v, t] of items) { const o = el("option", null, t); o.value = v; og.append(o); } sel.append(og); };
  const runOpt = (r) => ["/events/" + r.slug + "/", r.title + " · " + new Date(r.date + "T00:00:00Z").toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "UTC" })];
  group("นัดที่กำลังจะมา", upcoming.map(runOpt));
  group("หน้าในเว็บ", FIXED.map((p) => [p, PAGE[p] ?? p]));
  group("นัดที่ผ่านมา", past.map(runOpt));
  if (want && [...sel.options].some((o) => o.value === want)) sel.value = want;
  update();
}
$("form").addEventListener("change", update);
$("copy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("link").textContent); $("copied").textContent = "คัดลอกแล้ว"; }
  catch { $("copied").textContent = "แตะค้างที่ลิงก์เพื่อคัดลอก"; }
});
init();
