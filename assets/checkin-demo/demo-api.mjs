// TEST PAGE ONLY (website preview): made-up names, no real server, nothing leaves this phone.
// Stands in for /api/admin/checkin. Before every answer it makes one real request over the network (/robots.txt),
// so with no signal the call fails exactly as it would on the real page.
const KEY = "norx-demo-server-v1", LOGIN = "norx-demo-login-expired";
const NAMES = [["สมมติ ใจดี", "ต้น"], ["ทดลอง รักวิ่ง", "ฝน"], ["ตัวอย่าง ขึ้นดอย", "หมอก"], ["สมมุติ ชอบเทรล", ""], ["ทดสอบ วิ่งเช้า", "แดด"], ["จำลอง ใจสู้", "ภู"], ["Demo Runner", "Sam"], ["สมมติ ปีนเขา", "ดาว"]];
const seed = () => ({ rows: NAMES.map(([name, nick], i) => ({ no: i + 1, ref: "NX-" + "ABCDEFGH"[i].repeat(6), name, nick, at: null, gift: null, self: false, walkin: false })) });
const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && Array.isArray(v.rows)) return v; } catch {} return seed(); };
const save = (v) => localStorage.setItem(KEY, JSON.stringify(v));
const stamp = (t) => new Date(Number.isSafeInteger(t) && t <= Date.now() ? t : Date.now()).toISOString().slice(0, 19).replace("T", " ");
const realFetch = window.fetch.bind(window);
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json" } });
const META = { slug: "demo-run", title: "นัดซ้อมทดลอง (ชื่อสมมติ)", date: "2026-12-20", type: "practice", connected: true, extras: true, gift: null };
function counts(rows) { const on = rows.filter((r) => !r.walkin), w = rows.filter((r) => r.walkin); return { registered: on.length, arrived: on.filter((r) => r.at).length, walkins: w.filter((r) => r.at).length }; }
function showServer() { const s = load(), n = s.rows.filter((r) => r.at).length, e = document.getElementById("demo-server"); if (e) e.textContent = "ระบบทดลองบันทึกแล้ว " + n + " คน"; }
window.fetch = async (input, opts = {}) => {
  const url = new URL(typeof input === "string" ? input : input.url, location.href);
  if (!url.pathname.startsWith("/api/admin/checkin")) return realFetch(input, opts);
  await realFetch("/robots.txt?demo=" + Date.now(), { cache: "no-store", signal: opts.signal }); // throws with no signal
  if (localStorage.getItem(LOGIN) === "1") return new Response("", { status: 401 });
  const s = load(), method = (opts.method || "GET").toUpperCase();
  if (method === "GET" && url.pathname === "/api/admin/checkin") return json({ ok: true, connected: true, extras: true, events: [{ ...META, ...counts(s.rows), past: false }] });
  if (!url.pathname.startsWith("/api/admin/checkin/e/demo-run")) return json({ ok: false, error: "USER_ERROR", message: "ไม่พบกิจกรรมนี้" }, 400);
  if (method === "GET") return json({ ok: true, ...META, rows: s.rows });
  const b = JSON.parse(opts.body || "{}"), sub = url.pathname.slice("/api/admin/checkin/e/demo-run".length);
  let r = s.rows.find((x) => x.ref === b.ref);
  if (sub === "/walkin") { if (!r) { r = { no: s.rows.filter((x) => x.walkin).length + 1, ref: b.ref, name: b.name, nick: b.nick, at: stamp(b.at), gift: null, self: false, walkin: true }; s.rows.push(r); } }
  else if (sub === "/walkin-remove") { s.rows = s.rows.filter((x) => x.ref !== b.ref); save(s); showServer(); return json({ ok: true, ref: b.ref }); }
  else if (!r) return json({ ok: false, error: "NOT_FOUND", message: "ไม่พบรายชื่อนี้" }, 404);
  else if (sub === "") { r.at = b.arrived ? r.at || stamp(b.at) : null; if (!b.arrived) r.gift = null; }
  save(s); showServer();
  return json({ ok: true, ref: r.ref, at: r.at, gift: r.gift });
};
const btn = () => document.getElementById("demo-login");
const paint = () => { if (btn()) btn().textContent = "จำลองล็อกอินหมดอายุ: " + (localStorage.getItem(LOGIN) === "1" ? "เปิด" : "ปิด"); showServer(); };
document.addEventListener("click", (e) => {
  if (e.target.id === "demo-login") { localStorage.getItem(LOGIN) === "1" ? localStorage.removeItem(LOGIN) : localStorage.setItem(LOGIN, "1"); paint(); }
  if (e.target.id === "demo-reset" && confirm("ล้างข้อมูลทดลองทั้งหมดในเครื่องนี้ แล้วเริ่มใหม่?")) {
    for (const k of Object.keys(localStorage)) if (k.startsWith("norx-")) localStorage.removeItem(k);
    caches.delete("norx-checkin-offline-v1").finally(() => navigator.serviceWorker?.getRegistration("/assets/checkin-demo/").then((r) => r && r.unregister()).finally(() => location.reload()));
  }
});
paint();
