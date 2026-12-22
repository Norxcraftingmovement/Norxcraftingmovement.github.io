import "./back-close.mjs";
export const $ = (id) => document.getElementById(id);
// TEST ONLY: every call is answered here in the page. Nothing leaves the browser. Made-up meetups.
const now = () => new Date().toISOString();
const SAMPLE = ["ep2fb-01", "ep2fb-02", "ep2fb-03"].map((n) => "/assets/community/" + n + "-640.jpg");
const files = new Map(); // photo id -> picture address (a sample photo, or the picture picked on this phone)
const hex = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
const shownPhotos = SAMPLE.map((u, i) => { const id = hex(); files.set(id, u); return { id, key: "demo", alt: "รูปตัวอย่าง " + (i + 1), w: 640, h: 427 }; });
const db = [
  { id: 1, slug: "demo-upcoming", status: "published", registrationOpen: true, capacity: null, hasPoster: false, hasCover: false, registrations: 3, startsAt: "2027-02-07T06:30:00+07:00", updatedAt: now(),
    content: { type: "practice", kind: "trail", title: "นัดสมมติ ยังไม่ถึงวัน", date: "2027-02-07", meetTime: "06:00", startTime: "06:30", distanceKm: 10, area: "เชียงราย", schedule: [], bringItems: [], nearby: [] } },
  { id: 2, slug: "demo-past-empty", status: "published", registrationOpen: true, capacity: null, hasPoster: false, hasCover: false, registrations: 7, startsAt: "2026-12-20T06:30:00+07:00", updatedAt: now(),
    content: { type: "practice", kind: "trail", title: "นัดสมมติ จบแล้ว ยังไม่ใส่รูป 12K", date: "2026-12-20", meetTime: "06:00", startTime: "06:30", distanceKm: 12, area: "เมืองเชียงราย", schedule: [], bringItems: [], nearby: [] } },
  { id: 3, slug: "demo-past-shown", status: "published", registrationOpen: false, capacity: 60, hasPoster: false, hasCover: false, registrations: 40, startsAt: "2026-11-01T06:00:00+07:00", updatedAt: now(),
    content: { type: "event", kind: "trail", title: "อีเวนต์สมมติ การ์ดขึ้นแล้ว 17K", date: "2026-11-01", startTime: "06:00", distanceKm: 17, area: "เชียงราย", fee: 0, partner: "ผู้ร่วมจัดสมมติ", schedule: [], bringItems: [], nearby: [],
      after: { story: "ข้อความตัวอย่าง ไม่ใช่เรื่องจริง", tags: ["17K", "Trail", "ผู้ร่วมจัดสมมติ"], fbUrl: "https://www.facebook.com/profile.php?id=61587303667289", credit: "ช่างภาพตัวอย่าง", photos: shownPhotos, shown: true } } },
];
globalThis.demoPhoto = (eventId, pid) => files.get(pid) || "";
const err = (message) => { const e = new Error("INVALID"); e.code = "INVALID"; e.userMessage = message; throw e; };
const startOf = (c) => Date.parse(c.date + "T" + (c.startTime || c.meetTime || "06:00") + ":00+07:00");
// The photo upload in the editor uses fetch directly: answer it here too.
const realFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (url, opt = {}) => {
  const m = String(url).match(/\/api\/admin\/event-manager\/(\d+)\/after\/photos\?w=(\d+)&h=(\d+)$/);
  if (!m) { if (String(url).startsWith("/api/")) return Response.json({ ok: false, error: "INVALID", message: "หน้าทดลองไม่มีส่วนนี้" }, { status: 400 }); return realFetch(url, opt); }
  await new Promise((r) => setTimeout(r, 400));
  const ev = db.find((e) => e.id === +m[1]); const a = ev.content.after || (ev.content.after = { story: "", tags: [], fbUrl: "", credit: "", photos: [], shown: false });
  if (a.photos.length >= 10) return Response.json({ ok: false, error: "INVALID", message: "ใส่รูปได้ไม่เกิน 10 รูป ลบรูปเก่าก่อน" }, { status: 400 });
  const id = hex(); files.set(id, URL.createObjectURL(opt.body)); a.photos.push({ id, key: "demo", alt: "", w: +m[2], h: +m[3] }); ev.updatedAt = now();
  return Response.json({ ok: true, event: structuredClone(ev) });
};
export async function api(path, { method = "GET", body } = {}) {
  await new Promise((r) => setTimeout(r, 250));
  if (/\/api\/admin\/event-manager\/move-kids$/.test(path) && method === "POST") {
    let ev = db.find((e) => e.slug === "move-kids-2026");
    if (!ev) { ev = { id: Math.max(0, ...db.map((e) => e.id)) + 1, slug: "move-kids-2026", status: "published", registrationOpen: false, capacity: null, hasPoster: false, hasCover: false,
      content: { type: "event", title: "MOVE KIDS", subtitle: "NORX × SUPERSPORTS", kind: "trail", date: "2026-12-13", meetTime: "06:00", startTime: "06:30", distanceKm: 14, elevationM: 450,
        route: "วงรอบประมาณ 14 กม.", fee: 0, feeNote: "", fit: "", place: "จุดจอดรถใกล้ปางช้างกะเหรี่ยงรวมมิตร", area: "เชียงราย", mapUrl: "https://maps.app.goo.gl/3nNr9nwVGJoPyDb89",
        chatUrl: "", description: "", bring: "", bringItems: [], partner: "SUPERSPORTS", gift: "", hashtag: "", cutoff: "", schedule: [], meetPoint: null, nearbyNote: "", nearby: [] },
      startsAt: "2026-12-13T06:30:00+07:00", updatedAt: now(), registrations: 0 }; db.push(ev); }
    return { ok: true, event: structuredClone(ev) };
  }
  const m = path.match(/\/api\/admin\/event-manager(?:\/(\d+))?(?:\/(\w+))?$/); if (!m) err("หน้าทดลองไม่มีส่วนนี้");
  const id = m[1] ? +m[1] : null, sub = m[2];
  if (!id && method === "GET") return { ok: true, events: structuredClone(db), posterReady: true };
  if (!id) err("หน้าทดลอง: สร้างกิจกรรมใหม่ไม่ได้ ลองเปิดนัดที่มีอยู่");
  const ev = db.find((e) => e.id === id); if (!ev) err("ไม่พบกิจกรรมนี้");
  if (sub === "registrations") return { ok: true, registrations: [] };
  if (sub === "status") { if (body.status) ev.status = body.status; if (typeof body.registrationOpen === "boolean") ev.registrationOpen = body.registrationOpen; ev.updatedAt = now(); return { ok: true, event: structuredClone(ev) }; }
  if (sub === "after" && method === "PUT") {
    const cur = ev.content.after || { photos: [] }, byId = new Map(cur.photos.map((p) => [p.id, p]));
    const photos = body.photos.map((w) => ({ ...byId.get(w.id), alt: String(w.alt || "").trim() }));
    const tags = String(body.tags || "").split(",").map((t) => t.trim()).filter(Boolean);
    if (tags.length > 6) err("ป้ายบนการ์ดใส่ได้ไม่เกิน 6 ป้าย");
    if (body.fbUrl && !/^https:\/\//.test(body.fbUrl)) err("ลิงก์อัลบั้ม Facebook ต้องขึ้นต้นด้วย https://");
    if (body.shown) { if (startOf(ev.content) > Date.now()) err("ขึ้นหน้า Community ได้ตั้งแต่วันนัด"); if (!photos.length) err("ใส่รูปอย่างน้อย 1 รูป ก่อนขึ้นหน้า Community"); if (!String(body.story).trim()) err("เขียนเรื่องเล่าก่อน ขึ้นหน้า Community"); }
    ev.content.after = { story: String(body.story).trim(), tags, fbUrl: body.fbUrl, credit: String(body.credit).trim(), photos, shown: !!body.shown };
    ev.updatedAt = now(); return { ok: true, event: structuredClone(ev) };
  }
  if (!sub && method === "PUT") { const after = ev.content.after; ev.content = { ...body.content, ...(after ? { after } : {}) }; ev.slug = body.slug || ev.slug; ev.capacity = body.capacity; ev.updatedAt = now(); return { ok: true, event: structuredClone(ev) }; }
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
