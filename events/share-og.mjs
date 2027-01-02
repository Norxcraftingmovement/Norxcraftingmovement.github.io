// [Claude] Link picture of a meetup page, 1200x630 (แมน, 25 Dec 2026: "ระบบทำรูปให้เอง", on the mockup
// "ลิงก์หน้านัด NORX ตอนแชร์และตอนค้นเจอ"). When a link is pasted in a chat or on Facebook, the app shows a landscape
// picture. The poster is portrait, so it was cut and its title lost. This draws a picture with the title, day and place
// on the left and the whole poster on the right (after the run: the first photo from that day; no poster: the distance
// in big type), from the facts already in the page (#og-card-data).
//
// Only the owner's browser saves it: the save address is behind the admin sign-in, so for anyone else the check below
// stops at once and nothing is drawn or sent. Free: the picture is drawn here, no server work, no paid service.
import { fitLines, titleLead } from "./share-card.mjs";

export const OG = [1200, 630];
export const LAYOUT = "og-2"; // change when the drawing or what is saved with it changes, so saved pictures are drawn again (og-2: photo source kept)
const INK = "#161512", PAPER = "#EEEAE1", MUTED = "#CFC9BC", PANEL = "#2a2925";
const HEAD = '"NORX Arimo", "NORX Thai", sans-serif', THAI = '"NORX Thai", "NORX Arimo", sans-serif';
const PIC_W = 504; // 4:5 poster or photo, full height

/** Draw the link picture. pic = a loaded image or null. Returns the canvas. */
export function drawLinkCard(d, pic, cv = document.createElement("canvas")) {
  const [W, H] = OG;
  cv.width = W; cv.height = H;
  const x = cv.getContext("2d");
  x.fillStyle = INK; x.fillRect(0, 0, W, H);
  // Right: the poster or photo, cover-fitted into 504x630
  const L = W - PIC_W;
  if (pic) {
    const s = Math.max(PIC_W / pic.width, H / pic.height), w = pic.width * s, h = pic.height * s;
    x.save(); x.beginPath(); x.rect(L, 0, PIC_W, H); x.clip();
    x.fillStyle = PANEL; x.fillRect(L, 0, PIC_W, H);
    x.drawImage(pic, L + (PIC_W - w) / 2, (H - h) / 2, w, h); x.restore();
    if (d.past) {
      x.font = `700 26px ${HEAD}`; const t = "PAST RUN", tw = x.measureText(t).width;
      x.fillStyle = PAPER; x.fillRect(L + 32, H - 32 - 52, tw + 36, 52);
      x.fillStyle = INK; x.textBaseline = "middle"; x.fillText(t, L + 50, H - 32 - 26);
    }
  } else {
    x.fillStyle = PAPER; x.fillRect(L, 0, PIC_W, H);
    x.fillStyle = INK; x.textBaseline = "alphabetic";
    const big = d.km ? d.km + "K" : d.kind.toUpperCase();
    const size = fitLines(big, PIC_W - 96, [200, 170, 140, 110], 1, (t, sz) => { x.font = `700 ${sz}px ${HEAD}`; return x.measureText(t).width; }).size;
    x.font = `700 ${size}px ${HEAD}`; x.fillText(big, L + 48, H / 2 + size * 0.3);
    x.font = `700 30px ${HEAD}`;
    x.fillText([d.km ? d.kind.toUpperCase() : "", d.elev ? "+" + d.elev + " M" : ""].filter(Boolean).join(" · "), L + 52, H / 2 + size * 0.3 + 56);
  }
  // Left: label, title, day, place, name
  const PAD = 56, TW = L - PAD * 2;
  x.textBaseline = "alphabetic"; x.fillStyle = MUTED;
  x.font = `700 26px ${HEAD}`; x.fillText(String(d.label).toUpperCase(), PAD, PAD + 22, TW);
  const title = String(d.title || "").toUpperCase(), foot = H - PAD, top = PAD + 22 + 36, room = foot - 92 - 36 - 34;
  // Biggest title size whose lines end above the day line, with clear space between them.
  const measure = (t, sz) => { x.font = `700 ${sz}px ${HEAD}`; return x.measureText(t).width; };
  let fit = null;
  for (const size of [76, 68, 62, 56, 50, 44, 40]) {
    const f = fitLines(title, TW, [size], 4, measure);
    fit = f; if (f.lines.length <= 4 && top + size + (f.lines.length - 1) * size * titleLead(title) + size * 0.22 <= room) break;
  }
  const lead = fit.size * titleLead(title);
  x.fillStyle = PAPER; x.font = `700 ${fit.size}px ${HEAD}`;
  fit.lines.slice(0, 4).forEach((ln, i) => x.fillText(ln, PAD, top + fit.size + i * lead, TW));
  x.font = `700 24px ${HEAD}`; x.fillStyle = MUTED; x.fillText("NORX : CRAFTING MOVEMENT", PAD, foot, TW);
  x.fillStyle = PAPER; x.font = `700 36px ${THAI}`; x.fillText(d.past && d.photos ? "รูปจากวันนั้น " + d.photos + " รูป" : d.date, PAD, foot - 92, TW);
  x.font = `400 28px ${THAI}`; x.fillText(d.past && d.photos ? d.date + (d.line ? " · " + d.line : "") : d.line, PAD, foot - 50, TW);
  return cv;
}

async function sha256(text) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(b), (n) => n.toString(16).padStart(2, "0")).join("");
}
/** Which facts a picture was drawn from. The poster's own address does not change, so d.pic says which file it is. */
export const shareVersion = (d) => sha256(JSON.stringify([LAYOUT, d.title, d.label, d.date, d.line, d.past, d.photos, d.km, d.elev, d.kind, d.picture, d.pic]));

function loadImage(src) {
  return new Promise((ok) => { if (!src) return ok(null); const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src; });
}
async function loadFonts() {
  const faces = [["NORX Thai", "/assets/fonts/NotoSansThai-Regular.woff2", "400"], ["NORX Thai", "/assets/fonts/NotoSansThai-Bold.woff2", "700"], ["NORX Arimo", "/assets/fonts/Arimo-Bold-latin.woff2", "700"]];
  await Promise.all(faces.map(async ([fam, url, weight]) => {
    try { const f = new FontFace(fam, `url(${url})`, { weight }); await f.load(); document.fonts.add(f); } catch { /* the phone's own font */ }
  }));
}

/** Check and, for the owner only, draw and save. Returns what happened, for tests. */
export async function refresh(d, { draft = false, f = fetch } = {}) {
  const v = await shareVersion(d);
  if (!draft) {
    // Anyone: is the saved picture already this one? (small request, cached for a few minutes)
    const h = await f("/media/events/e/" + d.slug + "/share", { method: "HEAD" }).catch(() => null);
    if (h && h.ok && h.headers.get("X-Share-V") === v) return "fresh";
  }
  // Owner only: anyone else is sent to the sign-in page, which this request does not follow.
  const a = await f("/admin/events/share-image/" + d.slug, { credentials: "same-origin", redirect: "manual", cache: "no-store" }).catch(() => null);
  if (!a || !a.ok || a.type === "opaqueredirect") return "not-owner";
  // The server gives the saved picture's v only while it still belongs to the run's current facts (rev), else null.
  let cur = null; try { cur = (await a.json()).v; } catch { return "not-owner"; }
  if (cur === v) return "fresh";
  // The draft preview only fills in a missing picture. Once a picture exists, the public page keeps it current,
  // so previewing a run that is over never swaps its photo for the poster (Codex review on #111).
  if (draft && cur) return "kept";
  const [, pic] = await Promise.all([loadFonts(), loadImage(d.picture)]);
  if (d.picture && !pic) return "picture-failed"; // try again on the next visit, rather than save a picture without it
  const blob = await new Promise((ok) => drawLinkCard(d, pic).toBlob(ok, "image/jpeg", 0.86));
  if (!blob) return "draw-failed";
  const r = await f("/admin/events/share-image/" + d.slug, { method: "PUT", credentials: "same-origin", redirect: "manual",
    headers: { "Content-Type": "image/jpeg", "X-Share-V": v, "X-Share-Rev": d.rev || "", "X-Share-Photo": d.photo || "" }, body: blob }).catch(() => null);
  return r && r.ok ? "saved" : "save-failed";
}

function init() {
  const raw = document.getElementById("og-card-data");
  if (!raw || !window.crypto?.subtle || !document.createElement("canvas").getContext) return;
  let d; try { d = JSON.parse(raw.textContent); } catch { return; }
  if (!d.slug) return;
  const draft = location.pathname.startsWith("/admin/events/preview/");
  const go = () => refresh(d, { draft }).catch(() => {});
  // After the page has settled, so it never slows the page down.
  const later = () => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 4000 }) : setTimeout(go, 1500));
  if (document.readyState === "complete") later(); else addEventListener("load", later, { once: true });
}
if (typeof document !== "undefined") init();
