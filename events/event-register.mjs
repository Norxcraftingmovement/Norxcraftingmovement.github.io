// Sign-up form for events from the central events table (pages /events/<slug>/ made by the worker).
// Same behaviour as the MOVE KIDS form: safe retry (same key = same reference), input kept on errors.
const box = document.querySelector("#register[data-slug]");
const slug = box.dataset.slug;
const route = "/api/events/e/" + encodeURIComponent(slug) + "/registration";
const form = box.querySelector(".registration-form");
const status = box.querySelector(".registration-status");
const closed = box.querySelector("#registration-closed");
const closedText = box.querySelector("#closed-text");
const success = box.querySelector("#registration-success");
const feedback = box.querySelector("#form-feedback");
const submit = form.querySelector("button[type=submit]");
const sections = [...form.querySelectorAll("fieldset")];
// Two forms (แมน, 18 Dec 2026): a full event form, or a short practice-run form. Send only the boxes this page has.
const practice = box.dataset.type === "practice";
const W = practice ? { submit: "ลงชื่อ", test: "ทดสอบลงชื่อ", open: "เปิดลงชื่อ", closedNow: "ตอนนี้ปิดลงชื่อ", closed: "ปิดลงชื่อแล้ว", word: "ลงชื่อ" }
  : { submit: "ส่งใบสมัคร", test: "ทดสอบส่งใบสมัคร", open: "เปิดรับสมัคร", closedNow: "ตอนนี้ปิดรับสมัคร", closed: "ปิดรับสมัครแล้ว", word: "รับสมัคร" };
const fields = ["fullName", "nickname", "age", "phone", "emergencyName", "emergencyPhone", "emergencyRelationship", "experience", "termsAccepted", "safetyAccepted", "mediaConsent"]
  .filter((f) => form.elements.namedItem(f));
const required = ["fullName", "emergencyName"];
let open = false, submitting = false, test = false, identity;
// Phones: a "สมัครเลย" button sits at the bottom of the screen while registration is open and the form is out of view.
const jump = document.getElementById("jump-register");
let formInView = false;
const syncJump = () => { if (jump) jump.hidden = !open || formInView || !success.hidden; };
if (jump && "IntersectionObserver" in window) new IntersectionObserver((es) => { formInView = es.some((e) => e.isIntersecting); syncJump(); }, { rootMargin: "0px 0px -30% 0px" }).observe(box);

const busy = (v) => { submitting = v; for (const s of sections) s.disabled = v || !open; submit.disabled = v || !open; submit.textContent = v ? "กำลังส่งข้อมูล…" : test ? W.test : W.submit; };
const notice = (m) => { feedback.textContent = m; feedback.hidden = false; feedback.focus(); };
function showClosed(message, detail) {
  open = false; status.classList.remove("is-open"); status.textContent = message;
  if (detail) closedText.textContent = detail;
  closed.hidden = false; if (!submitting) form.hidden = true;
  syncJump();
}
function showOpen(s) {
  open = true; test = s.test === true;
  status.classList.add("is-open");
  status.textContent = test ? "โหมดทดสอบ ใช้ข้อมูลสมมติเท่านั้น" : W.open + (s.spotsLeft !== null && s.spotsLeft !== undefined ? " · เหลือ " + s.spotsLeft + " ที่" : "");
  closed.hidden = true; form.hidden = false; busy(false);
  syncJump();
}
// The page was made before the meetup's day ended (Thai time) and is read after it: say it is over and point to the
// next meetup, like a page made after the day ends. The sign-up count goes, since names written down are not people who came.
function showPast() {
  showClosed("นัดนี้ผ่านไปแล้ว", "ดูนัดวิ่งครั้งถัดไปได้ที่หน้า Events");
  const link = closed.querySelector("a");
  if (link) { link.href = "/events/#upcoming"; link.removeAttribute("target"); link.removeAttribute("rel"); link.textContent = "ดูนัดถัดไป"; }
  const head = document.querySelector(".detail-head");
  head?.querySelector(".reg-count")?.remove();
  const state = head?.querySelector(".reg-state"), see = head?.querySelector('a.button[href="#register"]');
  if (head) {
    const line = state || document.createElement("p"), go = document.createElement("a");
    line.className = "reg-state past"; line.textContent = "นัดนี้ผ่านไปแล้ว";
    go.className = "button"; go.href = "/events/#upcoming"; go.textContent = "ดูนัดถัดไป";
    if (!state) (see || head.querySelector(".share-open"))?.before(line);
    line.after(go);
    see?.remove();
  }
  const title = box.querySelector("#register-title");
  if (title) title.textContent = "นัดนี้ผ่านไปแล้ว";
  for (const row of document.querySelectorAll(".detail .facts > div")) {
    const dt = row.querySelector("dt");
    if (dt && dt.textContent === (practice ? "ลงชื่อ" : "รับสมัคร")) { dt.textContent = "สถานะ"; row.querySelector("dd").textContent = "นัดนี้ผ่านไปแล้ว"; }
  }
}
const validPhone = (v) => /^\+?[0-9]{7,15}$/.test(v.replace(/[\s().-]/g, ""));
for (const n of ["phone", "emergencyPhone", ...required]) form.elements.namedItem(n).addEventListener("input", (e) => e.target.setCustomValidity(""));
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!open || submitting) return;
  feedback.hidden = true;
  for (const n of required) { const c = form.elements.namedItem(n); if (!c.value.trim()) { c.setCustomValidity("กรุณากรอกข้อมูลในช่องนี้"); c.reportValidity(); return; } }
  for (const n of ["phone", "emergencyPhone"]) { const c = form.elements.namedItem(n); if (!validPhone(c.value)) { c.setCustomValidity("กรุณาตรวจสอบหมายเลขโทรศัพท์"); c.reportValidity(); return; } }
  if (!form.reportValidity()) return;
  const values = {};
  for (const f of fields) { const c = form.elements.namedItem(f); values[f] = c.type === "checkbox" ? c.checked : c.type === "number" ? c.valueAsNumber : (c.value || "").trim(); }
  const payload = JSON.stringify(values);
  if (identity?.payload !== payload) identity = { key: crypto.randomUUID(), payload };
  busy(true);
  try {
    const r = await fetch(route, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...values, key: identity.key }) });
    const res = await r.json().catch(() => ({}));
    if (r.ok && typeof res.reference === "string") {
      form.reset(); identity = undefined; form.hidden = true; status.hidden = true;
      success.querySelector("#success-ref").textContent = res.reference;
      success.hidden = false; syncJump();
      const h = success.querySelector("h3"); if (res.test) h.textContent = practice ? "ทดสอบลงชื่อสำเร็จ!" : "ทดสอบลงทะเบียนสำเร็จ!"; h.focus();
      return;
    }
    if (res.error === "FULL") { showClosed("เต็มแล้ว", "ที่นั่งเต็มแล้ว ติดตามนัดถัดไปได้ทางเพจ NORX"); notice("ขออภัย ที่นั่งเต็มพอดี ข้อมูลที่กรอกยังอยู่ แต่ส่งไม่ได้"); }
    else if (res.error === "CLOSED" || res.error === "PREVIEW") { showClosed(W.closed); notice("ตอนนี้" + W.closed + " ข้อมูลที่กรอกยังอยู่ แต่ส่งไม่ได้"); }
    else if (r.status === 429) notice("ส่งถี่เกินไป รอสักหนึ่งนาทีแล้วลองส่งอีกครั้ง");
    else if (r.status === 400) notice(practice ? "กรุณาตรวจข้อมูลที่กรอก และติ๊กช่องก่อนไปซ้อม" : "กรุณาตรวจข้อมูลที่กรอก และทำเครื่องหมายรับทราบทั้ง 2 ข้อ");
    else notice("บันทึกไม่สำเร็จ ข้อมูลยังอยู่ ลองส่งอีกครั้งได้");
  } catch { notice("ติดต่อระบบไม่ได้ ข้อมูลที่กรอกยังอยู่ ลองส่งอีกครั้งได้"); }
  finally { busy(false); }
});
box.querySelector("#register-another")?.addEventListener("click", () => {
  success.hidden = true; status.hidden = false; form.hidden = false; busy(false); syncJump();
  form.elements.namedItem("fullName").focus();
});
try {
  const r = await fetch(route, { cache: "no-store" });
  const s = await r.json();
  if (r.ok && s.open === true) showOpen(s);
  else if (s.reason === "PAST") showPast();
  else if (s.reason === "FULL") showClosed("เต็มแล้ว", "ที่นั่งเต็มแล้ว ติดตามนัดถัดไปได้ทางเพจ NORX");
  else if (s.reason === "PREVIEW") showClosed("หน้าทดลอง ยังไม่" + W.word + "จริง", "หน้านี้เป็นหน้าทดลองของทีมงาน ฟอร์มจริงอยู่บน norxcraftingmovement.com");
  else showClosed(W.closedNow);
} catch { showClosed("ตรวจสอบการ" + W.word + "ไม่ได้ในขณะนี้"); }
