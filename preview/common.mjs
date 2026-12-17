export const $ = (id) => document.getElementById(id);
const __DATA={"/api/admin/dashboard":{"ok":true,"awaitingPayment":{"count":6,"amount":5880,"oldest":[{"id":"NORX-A9B77C0F","name":"ทดสอบ นามสมมติ","total":980,"createdAt":"2026-12-02T17:00:00.000Z","round":"ROUND-001"},{"id":"NORX-DCFA776A","name":"ทดสอบ นามสมมติ","total":980,"createdAt":"2026-12-02T17:00:01.000Z","round":"ROUND-001"},{"id":"NORX-22724C6B","name":"ทดสอบ นามสมมติ","total":980,"createdAt":"2026-12-02T17:00:02.000Z","round":"ROUND-001"},{"id":"NORX-0F407169","name":"ทดสอบ นามสมมติ","total":980,"createdAt":"2026-12-02T17:00:03.000Z","round":"ROUND-001"},{"id":"NORX-AD673403","name":"ทดสอบ นามสมมติ","total":980,"createdAt":"2026-12-02T17:00:04.000Z","round":"ROUND-001"}]},"readyForProduction":{"orders":8,"pieces":24,"rounds":["ROUND-001"]},"awaitingShipment":{"count":0,"orders":[]},"awaitingHandover":{"count":0},"notifications":{"queued":6,"failed":0,"dead":0,"needsAttention":0},"factory":[],"work":{"paymentReview":0,"production":[{"code":"ROUND-001","name":"รอบ 1","pieces":24}],"readyToShip":3,"readyToPickUp":0},"round":{"code":"ROUND-002","name":"รอบ 2","phase":"accepting","opensAt":"2026-12-07T17:00:00.000Z","closesAt":"2026-12-14T16:59:00.000Z","paymentDue":"2026-12-14T17:00:00.000Z","summary":{"roundId":"ROUND-002","orders":0,"paidOrders":0,"pendingOrders":0,"byStatus":{"รอโอน":0,"ชำระแล้ว":0,"ส่งร้านแล้ว":0,"ส่งมอบแล้ว":0,"ยกเลิก":0,"จ่ายหน้างาน":0},"revenue":0,"pendingAmount":0,"laterOrders":0,"laterAmount":0,"supplierShipping":0,"pieces":0,"items":[]}},"integrityViolations":0,"includeTest":false,"events":null},"/api/admin/pulse":{"ok":true,"orders":6,"notifications":{"queued":6,"failed":0,"dead":0},"token":"preview-only-fake-token"},"/api/admin/workflow/counts?includeTest=0":{"ok":true,"receive":0,"pack":3,"ship":3,"pickup":0}};
export async function api(path, opts = {}) { if (path in __DATA && __DATA[path]) return JSON.parse(JSON.stringify(__DATA[path])); throw new Error("ตัวอย่างนี้ไม่ได้เชื่อมระบบจริง"); }
async function __realApi(path, { method = "GET", body } = {}) {
  const r = await fetch(path, { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined, credentials: "same-origin" });
  let data = null; try { data = await r.json(); } catch {}
  if (!r.ok || data?.ok === false) { const e = new Error(data?.error || "HTTP_" + r.status); e.code = data?.error; e.userMessage = data?.message; throw e; }
  return data;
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
