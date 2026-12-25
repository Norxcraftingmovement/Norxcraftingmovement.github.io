// /admin/places/add/: แมน adds a place by pasting its Google Maps link (25 Dec 2026, "โอเคเลยนะ" on the mockup).
// The server reads the pin (and the name when the link has it) from the link itself: free, no Maps API.
import { $, api, notice, errText } from "./common.mjs";
let kind = "food", readOk = false, lastLink = "", timer = 0, seq = 0;

function saveState() {
  const ok = readOk && $("pa-name").value.trim().length > 0;
  $("pa-save").disabled = !ok;
  $("pa-save-hint").textContent = !readOk ? "วางลิงก์ก่อน แล้วปุ่มบันทึกจะกดได้" : !ok ? "ใส่ชื่อร้าน แล้วปุ่มบันทึกจะกดได้" : "ร้านขึ้นในนัดที่อยู่ใกล้ทันที ไม่ต้องรอขึ้นเว็บ";
}
async function readLink() {
  const link = $("pa-link").value.trim();
  if (link === lastLink) return;
  lastLink = link; readOk = false; $("pa-read").hidden = true; notice($("notice"), ""); saveState();
  if (!link) return;
  const my = ++seq;
  $("pa-save-hint").textContent = "กำลังอ่านลิงก์…";
  try {
    const d = await api("/api/admin/places/read", { method: "POST", body: { link } });
    if (my !== seq) return;
    readOk = true;
    if (d.name || !$("pa-name").value.trim()) $("pa-name").value = d.name || "";
    $("pa-name-hint").textContent = d.name ? "ดึงจากลิงก์ ถ้าไม่ตรงแก้ได้" : "ลิงก์นี้ไม่มีชื่อร้าน พิมพ์ชื่อเอง";
    $("pa-near").textContent = d.nearest ? "ใกล้จุดนัด " + d.nearest.title + " " + d.nearest.km + " กม." + (d.nearest.km > 15 ? " (เกิน 15 กม. ร้านจะยังไม่ขึ้นนัดนี้)" : "") : "ยังไม่มีนัดที่มีพิกัดจุดนัดอยู่ใกล้ร้านนี้";
    $("pa-read").hidden = false;
    if (!d.name) $("pa-name").focus();
  } catch (e) { if (my === seq) { lastLink = ""; notice($("notice"), errText(e), true); } }
  saveState();
}
$("pa-link").addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(readLink, 600); });
$("pa-link").addEventListener("change", readLink);
$("pa-name").addEventListener("input", saveState);
for (const b of $("pa-kinds").querySelectorAll("button")) b.onclick = () => {
  kind = b.dataset.kind;
  for (const o of $("pa-kinds").querySelectorAll("button")) o.setAttribute("aria-pressed", String(o === b));
};
$("pa-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  if ($("pa-save").disabled) return;
  $("pa-save").disabled = true; $("pa-save-hint").textContent = "กำลังบันทึก…";
  try {
    const d = await api("/api/admin/places/add", { method: "POST", body: { link: $("pa-link").value.trim(), kind, name: $("pa-name").value.trim(), note: $("pa-note").value.trim(), norx: $("pa-norx").checked } });
    $("pa-form").hidden = true; $("pa-done").hidden = false;
    $("pa-done-text").textContent = "เพิ่ม " + d.place.name + " เข้าคลังแล้ว ขึ้นในนัดที่อยู่ไม่เกิน 15 กม.";
    notice($("notice"), "");
  } catch (e) { notice($("notice"), errText(e), true); saveState(); }
});
$("pa-again").onclick = () => {
  $("pa-form").reset(); $("pa-form").hidden = false; $("pa-done").hidden = true; $("pa-read").hidden = true;
  readOk = false; lastLink = ""; kind = "food";
  for (const o of $("pa-kinds").querySelectorAll("button")) o.setAttribute("aria-pressed", String(o.dataset.kind === "food"));
  saveState(); $("pa-link").focus();
};
saveState();
