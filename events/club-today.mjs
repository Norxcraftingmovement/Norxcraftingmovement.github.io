// [Claude] 2 Jan 2027 (แมน asked for a mockup, "ทำภาพจำลอง"): "วิ่งประจำวันนี้" in Local Run Clubs on the Events page.
// Built from the regular runs the owner typed for each club in /admin (the same list as /events/clubs/), so nobody adds
// them one date at a time. Shows today's runs that have not started yet; when none are left, tomorrow's. Hidden when a
// day has no regular runs or the list cannot be read. Dated Community Runs stay as cards above it.
import { cleanClubs, mapLink, safeUrl } from "./clubs/club-card.mjs";
const KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
// Chiang Rai clock (UTC+7), whatever the phone's own time zone.
const local = (ms) => { const d = new Date(ms + 7 * 3600e3); return { wd: d.getUTCDay(), day: d.getUTCDate(), mon: d.getUTCMonth(), hm: d.toISOString().slice(11, 16) }; };

/** The rows for one weekday, earliest first: { time, club, place, map }. Rows with no time come last. */
export function runsOn(clubs, wd) {
  const key = KEYS[wd], out = [];
  for (const c of clubs) for (const s of c.schedule) if (s.days.includes(key)) out.push({ time: s.time || "", club: c.name, place: s.place || "", map: mapLink(s.point), contact: c.facebook || c.instagram || "" });
  return out.sort((a, b) => (a.time || "99") < (b.time || "99") ? -1 : (a.time || "99") > (b.time || "99") ? 1 : a.club.localeCompare(b.club, "th"));
}
/** Today's runs not started yet (a run with no time counts as not started); else tomorrow's. */
export function pickDay(clubs, now = Date.now()) {
  const t = local(now), today = runsOn(clubs, t.wd).filter((r) => !r.time || r.time >= t.hm);
  if (today.length) return { when: "วันนี้", date: t, rows: today };
  const m = local(now + 864e5);
  return { when: "พรุ่งนี้", date: m, rows: runsOn(clubs, m.wd) };
}

export async function clubToday(box, now = Date.now()) {
  if (!box) return;
  try {
    const requested = new URLSearchParams(location.search).get("demo");
    const uxPreview = requested === "ux" && (location.hostname.endsWith(".workers.dev") || ["localhost","127.0.0.1"].includes(location.hostname));
    const demo = requested === "clubs" || uxPreview ? "?demo=clubs" : ""; // preview sample only
    const r = await fetch("/api/events/clubs" + demo, { headers: { Accept: "application/json" } });
    if (!r.ok) return;
    const { when, date, rows } = pickDay(cleanClubs((await r.json()).clubs), now);
    if (!rows.length) { box.hidden = true; return; }
    const head = el("div", "ct-head");
    head.append(el("h3", "ct-h", "วิ่งประจำ" + when), el("p", "ct-date", DAYS[date.wd] + " " + date.day + " " + MON[date.mon]));
    const list = el("ul", "ct-list");
    for (const x of rows) {
      const li = el("li"), tx = el("div", "ct-tx");
      li.append(el("span", "ct-time", x.time || "ยังไม่ระบุ"));
      tx.append(el("strong", "ct-club", x.club));
      if (x.place) tx.append(el("span", "ct-place", x.place));
      const contact = !x.time && x.contact && safeUrl(x.contact, location.origin);
      if (contact) { const a = el("a", "ct-contact", "เช็กเวลากับคลับ"); a.href = contact; a.target = "_blank"; a.rel = "noopener noreferrer"; tx.append(a); }
      li.append(tx);
      if (x.map) { const a = el("a", "ct-map", "เปิดแผนที่"); a.href = x.map; a.target = "_blank"; a.rel = "noopener noreferrer"; a.setAttribute("aria-label", "แผนที่จุดเจอ " + x.club + (x.place ? " " + x.place : "") + " (เปิดหน้าใหม่)"); li.append(a); }
      list.append(li);
    }
    const all = el("a", "ct-all", "ดูตารางวิ่งทุกคลับ"); all.href = "/events/clubs/";
    const note = el("p", "ct-note", "ตารางนี้มาจากวันวิ่งประจำที่คลับแจ้งไว้ ก่อนไปเช็กกับเพจของคลับอีกครั้ง");
    box.replaceChildren(head, list, note, all); box.hidden = false;

  } catch { box.hidden = true; }
}
if (typeof document !== "undefined") clubToday(document.getElementById("club-today"));
