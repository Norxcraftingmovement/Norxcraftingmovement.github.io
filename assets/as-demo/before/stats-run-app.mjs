import { $, api, notice, errText, el } from "./common.mjs";
import { tagName } from "./stats-names.mjs";
const fmt = (n) => Number(n || 0).toLocaleString("th-TH");
const thDate = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const pct = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "");
function funnel(steps) {
  const ul = $("funnel"); ul.replaceChildren();
  const top = Math.max(...steps.map((s) => s[1] ?? 0), 1);
  for (const [label, n, extra] of steps) {
    const li = el("li"); li.append(el("span", null, label), el("strong", null, n == null ? "–" : fmt(n) + (extra ? " (" + extra + ")" : "")));
    const bar = el("i"), fill = el("b"); fill.style.width = ((n ?? 0) / top * 100) + "%"; bar.append(fill); li.append(bar); ul.append(li);
  }
}
function sources(list, why) {
  const ul = $("src"); ul.replaceChildren();
  if (!list) { ul.append(el("li", "muted", why)); return; }
  if (!list.length) { ul.append(el("li", "muted", "ยังไม่มีคนกดลงชื่อในช่วงนี้")); return; }
  const max = Math.max(...list.map((x) => x.n), 1);
  for (const s of list) { const li = el("li"); li.append(el("span", null, tagName(s.tag)), el("span", "n", fmt(s.n) + " ครั้ง")); const bar = el("i"), b = el("b"); b.style.width = (s.n / max * 100) + "%"; bar.append(b); li.append(bar); ul.append(li); }
}
async function load() {
  const id = new URLSearchParams(location.search).get("id");
  try {
    const s = await api("/api/admin/stats/run?id=" + encodeURIComponent(id || ""));
    if (!s.connected) { notice($("notice"), "ยังไม่ได้ต่อฐานข้อมูลนัด", true); $("sub").textContent = ""; return; }
    if (s.error || s.missing) { notice($("notice"), s.error || "ไม่พบนัดนี้ หรือเป็นนัดของคลับอื่น", true); $("sub").textContent = ""; return; }
    const r = s.run, came = r.checkins + r.walkins;
    $("title").textContent = r.title;
    $("sub").textContent = thDate(r.date) + " · " + (r.type === "practice" ? "Group Run" : "Event");
    document.title = "NORX | " + r.title;
    $("f-note").textContent = s.views == null ? (s.web.connected ? "ดึงยอดเปิดหน้าจาก Cloudflare ไม่ได้" : "ยังไม่ได้ต่อ Cloudflare") : "ยอดเปิดหน้า " + new Date(s.range.from + "T00:00:00Z").toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "UTC" }) + " ถึง " + new Date(s.range.to + "T00:00:00Z").toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "UTC" });
    funnel([["เปิดหน้านัด", s.views], ["ลงชื่อ", r.signups, s.views ? pct(r.signups, s.views) : ""], ["มาวิ่ง (เช็กอิน" + (r.walkins ? " + สมัครหน้างาน " + fmt(r.walkins) : "") + ")", came, r.signups ? (r.checkins >= r.signups ? "ครบทุกคน" : pct(r.checkins, r.signups) + " ของคนลงชื่อ") : ""]]);
    sources(s.sources, s.clicks.connected ? (s.clicks.empty ? "ยังไม่มีข้อมูล" : "ดึงข้อมูลไม่ได้") : "ยังไม่ได้ต่อ Cloudflare");
    $("make").href = "/admin/stats/link/?page=" + encodeURIComponent(s.path);
  } catch (e) { notice($("notice"), errText(e), true); $("sub").textContent = ""; }
}
load();
