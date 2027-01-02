// [Claude] Preview sites only (workers.dev): the send and private-link screens run against this local demo, because
// preview sites never write to the real database. Same answers as /api/events/submit and /api/events/manage
// (src/event-manage.mjs); everything stays in this browser (localStorage) and the page says so on screen.
const STORE = "norx-run-demo-v1";
const read = () => { try { return JSON.parse(localStorage.getItem(STORE) || "null") || { runs: {} }; } catch { return { runs: {} }; } };
const write = (db) => { try { localStorage.setItem(STORE, JSON.stringify(db)); } catch { /* full: the demo forgets */ } };
const rand = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 10);
const stamp = () => new Date().toISOString();
const view = (r) => ({ state: r.state, facts: r.facts, design: r.design, note: ["returned", "rejected"].includes(r.state) ? r.note || "" : "", rev: r.rev, hasPhoto: !!r.photo, hasPoster: !!r.poster,
  posterFrom: r.poster ? r.posterFrom || "studio" : null, posterHidden: !r.poster && !!r.posterHidden,
  publicUrl: r.state === "approved" ? location.origin + "/events/#others" : null, sentAt: r.sentAt });
const KEYS = ["title", "organizer", "date", "startTime", "distanceKm", "kind", "place", "area", "sourceUrl"];
const toUrl = (file) => new Promise((res) => { if (!file) return res(null); const f = new FileReader(); f.onload = () => res(f.result); f.onerror = () => res(null); f.readAsDataURL(file); });
// data: URL to a Blob without fetch (the page's security rules only allow fetch to this site).
function fromDataUrl(u) { const [head, b64] = u.split(","); const bin = atob(b64), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type: /data:([^;]+)/.exec(head)?.[1] || "image/jpeg" }); }
export function reset() { try { localStorage.removeItem(STORE); } catch { /* ok */ } }
export function demoApi(secretOf) {
  const find = (db) => { const s = secretOf(); for (const [id, r] of Object.entries(db.runs)) { if (r.secret === s) return { id, r }; if ((r.old || []).includes(s)) return { revoked: true }; } return null; };
  return {
    open: async () => ({ open: true }),
    send: async (fd) => {
      await new Promise((r) => setTimeout(r, 400));
      const data = JSON.parse(fd.get("data")), db = read();
      if (data.date && Date.parse(data.date + "T23:59:59+07:00") < Date.now()) return { error: "INPUT", message: "วันที่ของนัดผ่านไปแล้ว" };
      const id = rand(), secret = "demo-" + rand(), facts = {}; for (const k of KEYS) facts[k] = data[k] ?? "";
      db.runs[id] = { secret, old: [], state: "pending", facts, design: data.design || null, rev: stamp(), sentAt: stamp(), poster: !!fd.get("poster"), posterFrom: data.posterFrom === "own" ? "own" : "studio", photo: await toUrl(fd.get("photo")), key: data.key };
      write(db);
      return { ok: true, manage: location.origin + "/events/manage/#k=" + secret, poster: fd.get("poster") ? "saved" : "none", photo: fd.get("photo") ? "saved" : "none" };
    },
    call: async (body, files = {}) => {
      await new Promise((r) => setTimeout(r, 250));
      const db = read(), hit = find(db);
      if (!hit) return { error: "LINK", message: "ลิงก์นี้ใช้ไม่ได้ ตรวจว่าคัดลอกลิงก์มาครบ หรือทักเพจ NORX เพื่อขอลิงก์ใหม่" };
      if (hit.revoked) return { error: "REVOKED", message: "ลิงก์นี้ถูกเปลี่ยนแล้ว ใช้ลิงก์ล่าสุดที่ได้จาก NORX" };
      const r = hit.r, done = () => { write(db); return { ok: true, run: view(r) }; };
      if (body.action === "view") return { ok: true, run: view(r) };
      if (body.action === "photo") { if (!r.photo) return { error: "NOT_FOUND" }; return { blob: fromDataUrl(r.photo) }; }
      if (body.action === "cancel") { if (r.state === "closed") return { error: "INPUT", message: "นัดนี้ปิดแล้ว" }; r.state = "cancelled"; r.rev = stamp(); return done(); }
      if (body.rev !== r.rev) return { error: "STALE", message: "ข้อมูลนัดเพิ่งเปลี่ยนจากอีกเครื่อง โหลดหน้าใหม่แล้วลองอีกครั้ง" };
      if (body.action === "design") {
        if (files.photo) r.photo = await toUrl(files.photo);
        r.design = body.design; if (r.design?.photoKind === "upload" && !r.photo) r.design = { ...r.design, photoKind: "none" };
        r.rev = stamp(); return done();
      }
      if (body.action === "edit") {
        if (["cancelled", "closed"].includes(r.state)) return { error: "INPUT", message: "นัดนี้ปิดแล้ว แก้ไม่ได้" };
        const next = {}; for (const k of KEYS) next[k] = body.facts?.[k] ?? "";
        if (KEYS.every((k) => String(next[k] ?? "") === String(r.facts[k] ?? ""))) return { ok: true, run: view(r) };
        const POSTER = KEYS.filter((k) => k !== "sourceUrl");
        if (r.poster && POSTER.some((k) => String(next[k] ?? "") !== String(r.facts[k] ?? ""))) {
          if (files.poster && (r.posterFrom || "studio") === "studio") r.posterHidden = false; else { r.poster = false; r.posterHidden = true; }
        }
        r.facts = next; r.note = "";
        r.state = r.state === "approved" || r.state === "revision" ? "revision" : "pending"; r.rev = stamp(); return done();
      }
      return { error: "BAD_REQUEST", message: "ทำไม่สำเร็จ" };
    },
  };
}
/** Buttons that play NORX's side on the demo: approve, ask for more, reject, back to the queue, issue a new link. */
export function wireSimulation(refresh) {
  const set = (fn) => async () => { const db = read(), s = (location.hash.match(/#k=(.+)$/) || [])[1]; const hit = Object.values(db.runs).find((r) => r.secret === s); if (!hit) return;
    // Same rule as the server: NORX can't put a run its sender called off back in the queue or on the website.
    if (hit.state === "cancelled") return alertBox("คนส่งแจ้งยกเลิกนัดนี้แล้ว เปิดกลับขึ้นเว็บไม่ได้", ""); fn(hit); hit.rev = stamp(); write(db); await refresh(); };
  document.getElementById("sim-approved").onclick = set((r) => { r.state = "approved"; r.note = ""; });
  document.getElementById("sim-returned").onclick = set((r) => { r.state = "returned"; r.note = "ขอพิกัดจุดนัดพบ หรือชื่อสถานที่ที่ค้นใน Google Maps เจอ (ตัวอย่าง)"; });
  document.getElementById("sim-rejected").onclick = set((r) => { r.state = "rejected"; r.note = "ยังไม่ใช่นัดวิ่งในเชียงราย (ตัวอย่าง)"; });
  document.getElementById("sim-pending").onclick = set((r) => { r.state = "pending"; r.note = ""; });
  document.getElementById("sim-revoke").onclick = async () => {
    const db = read(), s = (location.hash.match(/#k=(.+)$/) || [])[1], hit = Object.values(db.runs).find((r) => r.secret === s); if (!hit) return;
    hit.old.push(hit.secret); hit.secret = "demo-" + rand(); write(db);
    alertBox("ออกลิงก์ใหม่แล้ว ลิงก์เดิมใช้ไม่ได้ทันที", location.origin + "/events/manage/#k=" + hit.secret);
    await refresh();
  };
}
function alertBox(text, link) {
  const t = document.getElementById("toast"); t.textContent = link ? text + " · ลิงก์ใหม่: " + link : text; t.hidden = false; setTimeout(() => (t.hidden = true), 9000);
}
