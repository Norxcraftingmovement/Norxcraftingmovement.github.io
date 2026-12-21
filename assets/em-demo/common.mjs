import "./back-close.mjs";
export const $ = (id) => document.getElementById(id);
// TEST ONLY: every call is answered here in the page. Nothing leaves the browser.
const now = () => new Date().toISOString();
const db = [
  { id: 1, slug: "group-2027-01-10", status: "published", registrationOpen: false, capacity: null, hasPoster: false, hasCover: false, registrations: 0, startsAt: "2027-01-10T06:30:00+07:00", updatedAt: now(),
    content: { type: "other", kind: "", title: "DOITUNG 5K MORNING RUN", organizer: "Good2Runn", sourceUrl: "https://www.facebook.com/search/top?q=Good2Runn", organizerUrl: "", date: "2027-01-10", startTime: "06:30", endTime: "08:15", distanceKm: 5, fee: null, place: "สวนแม่ฟ้าหลวง ดอยตุง", area: "", joinHow: "ลงทะเบียนผ่าน QR ในโปสเตอร์ของผู้จัด รับ 30 คน", note: "", checked: "2026-12-21" } },
  { id: 2, slug: "trail-2027-02-07", status: "draft", registrationOpen: false, capacity: 40, hasPoster: false, hasCover: false, registrations: 0, startsAt: "2027-02-07T06:30:00+07:00", updatedAt: now(),
    content: { type: "practice", kind: "trail", title: "นัดซ้อมสมมติ", date: "2027-02-07", meetTime: "06:00", startTime: "06:30", schedule: [], bringItems: [], nearby: [] } },
];
let next = 3;
const err = (message) => { const e = new Error("INVALID"); e.code = "INVALID"; e.userMessage = message; throw e; };
export async function api(path, { method = "GET", body } = {}) {
  await new Promise((r) => setTimeout(r, 250));
  const m = path.match(/\/api\/admin\/event-manager(?:\/(\d+))?(?:\/(\w+))?$/); if (!m) err("หน้าทดลองไม่มีส่วนนี้");
  const id = m[1] ? +m[1] : null, sub = m[2];
  if (!id && method === "GET") return { ok: true, events: structuredClone(db), posterReady: false };
  if (!id && method === "POST") { const c = body.content; if (c.type === "other" && !/^https:\/\//.test(c.sourceUrl || "")) err("ลิงก์โพสต์ประกาศ ต้องขึ้นต้นด้วย https://");
    const ev = { id: next++, slug: body.slug || "x-" + next, status: "draft", registrationOpen: false, capacity: body.capacity, hasPoster: false, hasCover: false, registrations: 0, startsAt: c.date, updatedAt: now(), content: { ...c, checked: c.type === "other" ? new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10) : undefined } };
    db.unshift(ev); return { ok: true, event: ev }; }
  const ev = db.find((e) => e.id === id); if (!ev) err("ไม่พบกิจกรรมนี้");
  if (sub === "registrations") return { ok: true, registrations: [] };
  if (sub === "status") { if (body.status) ev.status = body.status; if (typeof body.registrationOpen === "boolean") ev.registrationOpen = ev.content.type === "other" ? false : body.registrationOpen; ev.updatedAt = now(); return { ok: true, event: ev }; }
  if (method === "PUT") { const c = body.content; if (c.type === "other" && !/^https:\/\//.test(c.sourceUrl || "")) err("ลิงก์โพสต์ประกาศ ต้องขึ้นต้นด้วย https://");
    ev.content = { ...c, checked: c.type === "other" ? new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10) : undefined }; ev.slug = body.slug || ev.slug; ev.capacity = body.capacity; ev.updatedAt = now(); return { ok: true, event: ev }; }
  err("หน้าทดลองไม่มีส่วนนี้");
}
export function notice(el, text, isErr = false) { el.hidden = !text; el.textContent = text || ""; el.classList.toggle("err", isErr); }
export const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
export const ERR = {
  INVALID_SENDER: "ข้อมูลผู้ส่งไม่ถูกต้อง ตรวจชื่อแบรนด์ ชื่อผู้ส่ง ที่อยู่ (อย่างน้อย 10 ตัวอักษร) และเบอร์โทร",
  INVALID_ADDRESS: "ที่อยู่ไม่ถูกต้อง ต้องมีชื่อ เบอร์ 9–10 หลักขึ้นต้น 0 และที่อยู่พร้อมรหัสไปรษณีย์ 5 หลัก",
  INVALID_SHIPMENT: "ข้อมูลการจัดส่งไม่ถูกต้อง (เลขพัสดุใช้ A-Z 0-9 และ - เท่านั้น, วันที่รูปแบบ YYYY-MM-DD)",
  ACCESS_REQUIRED: "ไม่มีสิทธิ์เข้าถึง กรุณาเข้าสู่ระบบผ่าน Cloudflare Access",
};
export const errText = (e) => ERR[e.code] ?? "เกิดข้อผิดพลาด (" + (e.code || e.message) + ")";
