// [Claude] 1 Jan 2027 (SEO task, แมน "ส่ง + ใช้ 2027"): the Race Calendar cards as one HTML string, used by the Worker
// (first HTML that Google reads) and by races-live.mjs in the browser (filters redraw), so both draw the same cards.
// Same markup as the 30 Dec 2026 card() that built them with DOM calls. Pure: no document, no window.
export const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const DAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const KIND = { road: "Road", trail: "Trail" };
const SOURCE = { "organizer-page": "เพจของงาน" }; // anything else came from the race's registration page

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const ymd = (s) => { const [y, m, d] = String(s).slice(0, 10).split("-").map(Number); return { y, m, d, wd: new Date(Date.UTC(y, m - 1, d)).getUTCDay() }; };
const day = (s) => { const t = ymd(s); return t.d + " " + MON[t.m - 1] + " " + t.y; };
const km = (d) => (Number.isInteger(d) ? d : Math.round(d * 10) / 10) + "K";
const checked = (s) => { if (!s) return ""; const t = /^\d{4}-\d{2}-\d{2}T/.test(s) ? new Date(s) : null;
  if (!t || Number.isNaN(t.getTime())) return t ? "" : day(s); const th = new Date(t.getTime() + 7 * 3600e3).toISOString().slice(0, 10); return day(th); };
export const httpsOnly = (u) => { try { const x = new URL(u); return x.protocol === "https:" ? x.href : null; } catch { return null; } };

/** Only races the page can draw: a title and a YYYY-MM-DD date; distances kept to numbers. */
export const cleanRaces = (list) => (Array.isArray(list) ? list : []).filter((x) => x && x.title && /^\d{4}-\d{2}-\d{2}$/.test(x.date))
  .map((x) => ({ ...x, distances: Array.isArray(x.distances) ? x.distances.filter((d) => typeof d === "number") : [] }));

// Codex audit 1 Jan 2027 #08: a race whose sign-up is closed, or whose stated last day has passed, doesn't read as open.
// "lapsed" = the deadline we were told has passed but nobody has marked it closed: maybe extended, so the card says to check.
const todayTH = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
export function regState(r, today = todayTH()) {
  if (r.registrationStatus === "closed") return "closed";
  if (r.registrationDeadline && String(r.registrationDeadline).slice(0, 10) < today) return "lapsed";
  return "open";
}
function info(r, reg) {
  const bits = [];
  if (r.startTime) bits.push("ปล่อยตัว " + r.startTime);
  if (reg === "closed") bits.push("ปิดรับสมัครแล้ว");
  else if (reg === "lapsed") bits.push("เลยวันปิดรับที่แจ้งไว้ (" + day(r.registrationDeadline) + ") เช็กกับเจ้าของงานอีกครั้ง");
  else if (r.registrationDeadline) bits.push("รับสมัครถึง " + day(r.registrationDeadline));
  else if (r.registrationStatus === "open") bits.push("เปิดรับสมัคร");
  if (r.priceNote) bits.push("ค่าสมัคร " + r.priceNote);
  if (!r.startTime && !r.priceNote && !r.registrationDeadline) bits.push(reg === "closed" ? "รายละเอียดอื่นดูที่หน้าสมัคร" : "เวลาปล่อยตัว ค่าสมัคร และวันปิดรับสมัคร ดูที่หน้าสมัคร");
  return bits.join(" · ");
}

/** One card. i = the race's place in the list being drawn (the poster button carries it for the full-size view). */
export function raceCardHtml(r, withPh, i, today) {
  const off = r.eventStatus === "cancelled", poster = !off && r.poster, reg = regState(r, today), open = reg === "open";
  let h = '<article class="rc-card' + (off ? " is-off" : "") + (poster ? " has-ph" : "") + '">';
  if (poster) {
    h += '<div class="rc-phw"><button type="button" class="rc-ph" data-i="' + i + '" aria-label="' + esc("ดูโปสเตอร์ " + r.title + " เต็มขนาด") + '">'
      + '<img src="' + esc(r.poster) + '" alt="' + esc("โปสเตอร์ " + r.title) + '" loading="lazy" decoding="async"></button>'
      + '<p class="rc-cred">' + esc("ภาพ: " + (r.posterCredit || r.organizer || "เจ้าของงาน")) + "</p></div>";
  } else if (withPh) h += '<div class="rc-slot"></div>';
  const t = ymd(r.date);
  h += '<div class="rc-head"><div class="rc-date"><strong>' + t.d + '</strong><span class="rc-mon">' + MON[t.m - 1] + '</span><span class="rc-wd">' + DAYS[t.wd] + "</span>";
  if (r.endDate && r.endDate !== r.date) h += '<span class="rc-wd">' + esc("ถึง " + ymd(r.endDate).d + " " + MON[ymd(r.endDate).m - 1]) + "</span>";
  h += '</div><div class="rc-id">';
  if (r.eventStatus === "postponed") h += '<p class="rc-flag"><span class="rc-tag">เลื่อนวัน</span>' + (r.previousDate ? "<span>" + esc("จากเดิม " + day(r.previousDate)) + "</span>" : "") + "</p>";
  if (off) h += '<p class="rc-flag"><span class="rc-tag off">ยกเลิก</span><span>งานประกาศยกเลิกแล้ว</span></p>';
  const kind = [KIND[r.raceType], r.province].filter(Boolean).join(" · ");
  if (kind && !off) h += '<span class="rc-kind">' + esc(kind) + "</span>";
  h += "<h3>" + esc(r.title) + "</h3>";
  const where = [r.place, r.area].filter(Boolean).join(" · ");
  if (where && !off) h += '<p class="rc-where">' + esc(where) + "</p>";
  h += '</div></div><div class="rc-rest">';
  if (!off && r.distances.length) h += '<ul class="rc-dists" aria-label="ระยะวิ่ง">' + r.distances.map((d) => "<li>" + esc(km(d)) + "</li>").join("") + "</ul>";
  if (!off) h += '<p class="rc-info">' + esc(info(r, reg)) + "</p>";
  const when = checked(r.checkedAt);
  h += '<p class="rc-src">' + esc("ที่มา: " + (SOURCE[r.source] || "หน้าสมัครของงาน") + (when ? " · เช็กล่าสุด " + when : "")) + "</p></div>";
  const url = httpsOnly(off ? r.sourceUrl || r.registrationUrl : r.registrationUrl);
  if (url) h += '<a class="rc-btn' + (off ? " ghost" : "") + '" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" aria-label="'
    + esc((off ? "ดูประกาศของ " : open ? "ดูหน้าสมัคร " : "ดูรายละเอียดงาน ") + r.title + " (เปิดหน้าใหม่)") + '">' + (off ? "ดูประกาศ" : open ? "ดูหน้าสมัคร" : "ดูรายละเอียดงาน") + "</a>";
  return h + "</article>";
}

/** The list grouped by month, as drawn inside #rc-list. withPh: leave a poster slot on cards without one. */
export function raceListHtml(shown, today) {
  const withPh = shown.some((r) => r.poster && r.eventStatus !== "cancelled");
  const months = new Map();
  shown.forEach((r, i) => { const k = r.date.slice(0, 7); if (!months.has(k)) months.set(k, []); months.get(k).push([r, i]); });
  let h = "";
  for (const [k, rs] of months) {
    const [y, m] = k.split("-").map(Number);
    h += '<section class="rc-month" aria-labelledby="rc-m-' + k + '"><div class="rc-mhead"><h2 id="rc-m-' + k + '">' + MONTHS[m - 1] + " " + y
      + '</h2><span class="rc-count">' + rs.length + " งาน</span></div>" + rs.map(([r, i]) => raceCardHtml(r, withPh, i, today)).join("") + "</section>";
  }
  return { html: h, withPh };
}

/** schema.org SportsEvent for each race, built only from what the calendar already shows (no made-up fields). */
export function racesLd(shown, origin) {
  const STATUS = { cancelled: "https://schema.org/EventCancelled", postponed: "https://schema.org/EventRescheduled" };
  return shown.map((r) => {
    const url = httpsOnly(r.registrationUrl), region = r.province || "เชียงราย";
    const place = [r.place, r.area].filter(Boolean).join(" ") || r.area || region;
    const o = { "@context": "https://schema.org", "@type": "SportsEvent", name: r.title, startDate: r.date, endDate: r.endDate || r.date,
      eventStatus: STATUS[r.eventStatus] || "https://schema.org/EventScheduled", eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      sport: r.raceType === "trail" ? "Trail running" : "Running", inLanguage: "th",
      location: { "@type": "Place", name: place, address: { "@type": "PostalAddress", ...(r.area ? { addressLocality: r.area } : {}), addressRegion: region, addressCountry: "TH" } } };
    if (r.eventStatus === "postponed" && r.previousDate) o.previousStartDate = r.previousDate;
    if (url) o.url = url;
    if (r.organizer) o.organizer = { "@type": "Organization", name: r.organizer };
    if (r.poster && r.eventStatus !== "cancelled") o.image = [origin + r.poster];
    return o;
  });
}
