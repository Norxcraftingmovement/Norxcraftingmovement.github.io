// Self check-in at the table (QR). Shows only the nicknames signed up with the phone number typed in.
const API = "/api/events/move-kids-2026/self-checkin";
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
let phone = "", people = [], chosen = new Set(), busy = false;

const step = (name) => { for (const s of ["sc-step1", "sc-step2", "sc-done"]) $(s).hidden = s !== name; };
const say = (text) => { $("sc-msg").hidden = !text; $("sc-msg").textContent = text || ""; };
const errors = { RATE_LIMIT: "ลองหลายครั้งเกินไป รอสักครู่แล้วลองใหม่ หรือไปที่โต๊ะลงทะเบียน", CLOSED: "หน้านี้เปิดเฉพาะวันงาน ไปที่โต๊ะลงทะเบียนได้เลย", INVALID: "ตรวจเบอร์อีกครั้ง ใส่เป็นตัวเลข 10 หลัก" };

async function call(body) {
  const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
  let data = {}; try { data = await r.json(); } catch {}
  if (!r.ok || !data.ok) throw new Error(errors[data.error] || "ตอนนี้บันทึกไม่ได้ ไปที่โต๊ะลงทะเบียนได้เลย");
  return data;
}
const name = (p) => p.nick || p.initial + "…";

function list() {
  $("sc-people").replaceChildren(...people.map((p) => {
    const li = el("li"), b = el("button"), on = !!p.at || chosen.has(p.ref);
    b.type = "button"; b.disabled = !!p.at; b.setAttribute("aria-pressed", on ? "true" : "false");
    const box = el("span", "sc-box", on ? "✓" : ""), t = el("span", "", name(p));
    t.append(el("span", "sc-sub", p.at ? "เช็กอินแล้ว" : "ชื่อขึ้นต้นด้วย " + p.initial));
    b.append(box, t);
    b.onclick = () => { chosen.has(p.ref) ? chosen.delete(p.ref) : chosen.add(p.ref); list(); };
    li.append(b); return li;
  }));
  const n = chosen.size;
  $("sc-go").disabled = !n || busy; $("sc-go").textContent = n ? "เช็กอิน " + n + " คน" : "เลือกอย่างน้อย 1 คน";
}

$("sc-find").onclick = async () => {
  if (busy) return;
  const v = $("sc-phone").value.trim();
  if (v.replace(/\D/g, "").length < 9) { say(errors.INVALID); $("sc-phone").focus(); return; }
  busy = true; say(""); $("sc-find").disabled = true;
  try {
    const d = await call({ phone: v });
    if (d.tooMany) { say("เบอร์นี้มีผู้สมัครหลายคน ไปเช็กอินที่โต๊ะลงทะเบียนได้เลย"); return; }
    if (!d.people.length) { say("ไม่พบผู้สมัครด้วยเบอร์นี้ ลองเบอร์อื่นที่อาจใช้ตอนสมัคร หรือไปที่โต๊ะลงทะเบียน"); return; }
    phone = v; people = d.people; chosen = new Set(people.filter((p) => !p.at).map((p) => p.ref));
    if (!chosen.size) { done(people, true); return; }
    step("sc-step2"); list();
  } catch (e) { say(e.message); } finally { busy = false; $("sc-find").disabled = false; }
};
$("sc-phone").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("sc-find").click(); } });

$("sc-go").onclick = async () => {
  if (busy || !chosen.size) return;
  busy = true; say(""); list();
  try { const d = await call({ phone, refs: [...chosen] }); done(d.people.filter((p) => chosen.has(p.ref))); }
  catch (e) { say(e.message); } finally { busy = false; if (!$("sc-step2").hidden) list(); }
};
function done(list, already = false) {
  step("sc-done");
  $("sc-done-text").textContent = (already ? "เช็กอินไว้แล้ว: " : "เช็กอินแล้ว: ") + list.map(name).join(", ");
}
const reset = () => { phone = ""; people = []; chosen = new Set(); $("sc-phone").value = ""; say(""); step("sc-step1"); $("sc-phone").focus(); };
$("sc-back").onclick = reset; $("sc-again").onclick = reset;

fetch(API, { cache: "no-store" }).then((r) => r.json()).then((d) => {
  if (!d.open) { $("sc-closed").hidden = false; $("sc-step1").hidden = true; }
}).catch(() => {});
