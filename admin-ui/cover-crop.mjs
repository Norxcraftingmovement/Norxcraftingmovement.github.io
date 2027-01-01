// [Claude] 1 Jan 2027 (แมน "ทำมาเลยไม่ต้องทำภาพจำลอง" 17:43). The owner drags and zooms a cover inside the 16:9 frame the website
// uses, like setting a profile picture. The file itself is never cut: only crop { x, y, z } is kept.
// x and y (0 to 1) work like CSS object-position; z (1 to 3) zooms in around that same point. Because both use the same point,
// the image never leaves the frame and one crop fits every frame shape: 16:9 on the website, 1.91:1 when the link is shared.
import { el } from "./common.mjs";

export const DEFAULT_CROP = Object.freeze({ x: 0.5, y: 0.5, z: 1 });
export const Z_MAX = 3;
const FOCUS_Y = { top: 0, center: 0.5, bottom: 1 };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, fb) => (typeof v === "number" && Number.isFinite(v) ? v : fb);
/** A clean crop from a card's cover (crop, or the old top/center/bottom). */
export function cropFromCover(c) {
  const y0 = Object.hasOwn(FOCUS_Y, c?.focus) ? FOCUS_Y[c.focus] : 0.5, v = c?.crop || {};
  return { x: clamp(num(v.x, 0.5), 0, 1), y: clamp(num(v.y, y0), 0, 1), z: clamp(num(v.z, 1), 1, Z_MAX) };
}
export const sameCrop = (a, b) => Math.abs(a.x - b.x) < 0.0005 && Math.abs(a.y - b.y) < 0.0005 && Math.abs(a.z - b.z) < 0.005;
const pct = (v) => Math.round(v * 1000) / 10 + "%";
/** Shows an <img> (object-fit: cover, filling its frame) cut the way the website cuts it. */
export function applyCrop(img, crop) {
  const c = cropFromCover({ crop }), at = pct(c.x) + " " + pct(c.y);
  img.style.objectPosition = at; img.style.transformOrigin = at; img.style.transform = c.z === 1 ? "" : "scale(" + c.z + ")";
}
/** Where the image sits in a frame of fw x fh: left/top (px, 0 or less) and its drawn size. Same result as applyCrop. */
export function place(w, h, fw, fh, crop) {
  const s = Math.max(fw / w, fh / h) * crop.z, ws = w * s, hs = h * s;
  return { s, ws, hs, left: crop.x * (fw - ws), top: crop.y * (fh - hs) };
}
const load = (src) => new Promise((ok, no) => { const i = new Image(); i.decoding = "async"; i.onload = () => ok(i); i.onerror = () => no(new Error("IMAGE")); i.src = src; });
/** The 1200x630 picture Facebook and LINE show, cut from src by crop. src must be same-origin, data: or blob: (no tainted canvas). */
export async function shareJpeg(src, crop, W = 1200, H = 630) {
  const img = await load(src), c = cropFromCover({ crop }), p = place(img.naturalWidth, img.naturalHeight, W, H, c);
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d"); g.fillStyle = "#20211f"; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = "high";
  g.drawImage(img, p.left, p.top, p.ws, p.hs);
  const blob = await new Promise((ok) => cv.toBlob(ok, "image/jpeg", 0.86));
  if (!blob) throw new Error("SHARE");
  return blob;
}

let seq = 0;
/**
 * The drag-and-zoom frame. onChange(crop) runs on every move. Phone: drag with one finger, pinch with two. Computer: drag with the
 * mouse, the zoom bar or its − and + buttons, or the arrow keys on the frame. Plain mouse-wheel scrolls the page as usual; a trackpad
 * pinch (wheel with ctrlKey) zooms.
 */
export function cropper({ onChange = () => {} } = {}) {
  const n = ++seq, root = el("div", "cc");
  const frame = el("div", "cc-frame"), img = el("img"), grid = el("div", "cc-grid");
  img.alt = ""; img.draggable = false; grid.setAttribute("aria-hidden", "true");
  grid.append(el("i"), el("i"), el("i"), el("i"));
  frame.append(img, grid); frame.tabIndex = 0; frame.setAttribute("role", "group");
  frame.setAttribute("aria-label", "ภาพปกในกรอบ ลากเพื่อเลื่อนภาพ ปุ่มลูกศรเลื่อนภาพ ปุ่มบวกลบซูม");
  const hint = el("p", "ib-hint cc-hint", "ลากภาพเพื่อเลื่อน ใช้สองนิ้วหรือแถบซูมเพื่อขยาย"); hint.id = "cc-hint-" + n;
  frame.setAttribute("aria-describedby", hint.id);
  const tools = el("div", "cc-tools"), zl = el("label", "cc-zl", "ซูม"), zoom = el("input");
  zoom.type = "range"; zoom.min = "1"; zoom.max = String(Z_MAX); zoom.step = "0.01"; zoom.id = "cc-zoom-" + n; zl.htmlFor = zoom.id;
  const out = el("button", "cc-step", "−"), inn = el("button", "cc-step", "+"), reset = el("button", "cc-reset secondary", "รีเซ็ต");
  out.type = inn.type = reset.type = "button"; out.setAttribute("aria-label", "ซูมออก"); inn.setAttribute("aria-label", "ซูมเข้า");
  reset.setAttribute("aria-label", "รีเซ็ตกลับกลางภาพ ไม่ซูม");
  tools.append(zl, out, zoom, inn, reset);
  const soft = el("p", "ib-hint cc-soft", "ซูมมากแล้ว ภาพตอนแชร์อาจไม่คม"); soft.hidden = true;
  root.append(frame, tools, hint, soft);
  let crop = { ...DEFAULT_CROP }, nat = null, src = "";
  const emit = () => { draw(); onChange({ ...crop }); };
  const box = () => { const r = frame.getBoundingClientRect(); return { fw: r.width || 1, fh: r.height || 1, r }; };
  function draw() {
    applyCrop(img, crop);
    zoom.value = String(crop.z); zoom.setAttribute("aria-valuetext", Math.round(crop.z * 100) + "%");
    out.disabled = crop.z <= 1.001 || !nat; inn.disabled = crop.z >= Z_MAX - 0.001 || !nat; zoom.disabled = !nat;
    reset.disabled = !nat || (Math.abs(crop.x - 0.5) < 0.0005 && Math.abs(crop.y - 0.5) < 0.0005 && crop.z === 1);
    // 1200px-wide share picture: below ~700 source pixels across it starts to look soft.
    soft.hidden = !nat || 1200 / (Math.max(1200 / nat.w, 630 / nat.h) * crop.z) >= 700;
  }
  function pan(dx, dy) {
    if (!nat) return;
    const { fw, fh } = box(), p = place(nat.w, nat.h, fw, fh, crop), ox = fw - p.ws, oy = fh - p.hs;
    if (ox < -0.5) crop.x = clamp((p.left + dx) / ox, 0, 1);
    if (oy < -0.5) crop.y = clamp((p.top + dy) / oy, 0, 1);
  }
  // Zoom keeping the photo point under (px, py) where it is.
  function zoomAt(z, px, py) {
    if (!nat) return;
    const { fw, fh } = box(), a = place(nat.w, nat.h, fw, fh, crop), z2 = clamp(z, 1, Z_MAX);
    const ix = (px - a.left) / a.s, iy = (py - a.top) / a.s;
    const next = { ...crop, z: z2 }, b = place(nat.w, nat.h, fw, fh, next), ox = fw - b.ws, oy = fh - b.hs;
    const left = px - ix * b.s, top = py - iy * b.s;
    next.x = ox < -0.5 ? clamp(left / ox, 0, 1) : crop.x; next.y = oy < -0.5 ? clamp(top / oy, 0, 1) : crop.y;
    crop = next;
  }
  const mid = () => { const { fw, fh } = box(); return [fw / 2, fh / 2]; };
  const pts = new Map(); let last = null, pinch = null;
  frame.addEventListener("pointerdown", (e) => {
    if (!nat || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault(); frame.setPointerCapture?.(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    frame.classList.add("is-moving");
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: crop.z }; }
    last = { x: e.clientX, y: e.clientY };
  });
  frame.addEventListener("pointermove", (e) => {
    if (!pts.has(e.pointerId)) return;
    e.preventDefault(); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size >= 2 && pinch) {
      const [a, b] = [...pts.values()], { r } = box();
      zoomAt(pinch.z * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d), (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
    } else if (pts.size === 1 && last) { pan(e.clientX - last.x, e.clientY - last.y); last = { x: e.clientX, y: e.clientY }; }
    emit();
  });
  const up = (e) => {
    if (!pts.delete(e.pointerId)) return;
    if (pts.size < 2) pinch = null;
    // A finger left a pinch: carry on dragging from where the other finger is, without a jump.
    last = pts.size === 1 ? { ...[...pts.values()][0] } : null;
    if (!pts.size) frame.classList.remove("is-moving");
  };
  // Touches on the frame never become page gestures: without this, a quick flick counts as a fling, and Chrome then drops
  // the next tap (on รีเซ็ต or บันทึก) to stop a fling that moves nothing.
  const still = (e) => { if (e.cancelable) e.preventDefault(); };
  frame.addEventListener("touchstart", still, { passive: false }); frame.addEventListener("touchmove", still, { passive: false });
  frame.addEventListener("pointerup", up); frame.addEventListener("pointercancel", up); frame.addEventListener("lostpointercapture", up);
  frame.addEventListener("wheel", (e) => {
    if (!nat || !e.ctrlKey) return; // plain wheel scrolls the page
    e.preventDefault(); const { r } = box();
    zoomAt(crop.z * Math.exp(-e.deltaY / 200), e.clientX - r.left, e.clientY - r.top); emit();
  }, { passive: false });
  frame.addEventListener("keydown", (e) => {
    if (!nat) return;
    const step = e.shiftKey ? 40 : 12, k = e.key;
    if (k === "ArrowLeft") pan(step, 0); else if (k === "ArrowRight") pan(-step, 0);
    else if (k === "ArrowUp") pan(0, step); else if (k === "ArrowDown") pan(0, -step);
    else if (k === "+" || k === "=") zoomAt(crop.z + 0.1, ...mid()); else if (k === "-" || k === "_") zoomAt(crop.z - 0.1, ...mid());
    else if (k === "0") crop = { ...DEFAULT_CROP };
    else return;
    e.preventDefault(); emit();
  });
  zoom.addEventListener("input", () => { zoomAt(Number(zoom.value), ...mid()); emit(); });
  out.addEventListener("click", () => { zoomAt(Math.round((crop.z - 0.25) * 4) / 4, ...mid()); emit(); });
  inn.addEventListener("click", () => { zoomAt(Math.round((crop.z + 0.25) * 4) / 4, ...mid()); emit(); });
  reset.addEventListener("click", () => { crop = { ...DEFAULT_CROP }; emit(); frame.focus(); });
  img.addEventListener("load", () => { nat = { w: img.naturalWidth || 1, h: img.naturalHeight || 1 }; root.classList.remove("is-empty"); draw(); });
  img.addEventListener("error", () => { nat = null; draw(); });
  root.classList.add("is-empty"); draw();
  return {
    el: root, frame,
    get: () => ({ x: Math.round(crop.x * 1000) / 1000, y: Math.round(crop.y * 1000) / 1000, z: Math.round(crop.z * 100) / 100 }),
    /** New photo or none. keep = the crop to start from (a photo already saved); a new photo starts centred. */
    set(nextSrc, keep) {
      crop = keep ? cropFromCover({ crop: keep }) : { ...DEFAULT_CROP };
      if (nextSrc !== src) { src = nextSrc || ""; nat = null; root.classList.toggle("is-empty", !src); if (src) img.src = src; else img.removeAttribute("src"); }
      draw();
    },
  };
}
