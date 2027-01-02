// [Claude] 1 Jan 2027 (SEO task): the Run Clubs cards as one HTML string, used by the Worker (first HTML that Google
// reads) and by clubs-live.mjs (filter redraws), so both draw the same cards. Same markup as the 30 Dec 2026 card()
// that built them with DOM calls. Pure: no document, no window. origin: the page's origin, for checking own links.
export const DAY = { mon: "ทุกวันจันทร์", tue: "ทุกวันอังคาร", wed: "ทุกวันพุธ", thu: "ทุกวันพฤหัสฯ", fri: "ทุกวันศุกร์", sat: "ทุกวันเสาร์", sun: "ทุกวันอาทิตย์" };
const ORDER = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const WD = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const day = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); return m ? +m[3] + " " + MON[+m[2] - 1] + " " + m[1] : ""; };
const shortDay = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); if (!m) return ""; const wd = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay(); return WD[wd] + " " + +m[3] + " " + MON[+m[2] - 1]; };
export const safeUrl = (u, origin, internal) => { try { const x = new URL(u, origin); return x.protocol === "https:" || (internal && x.origin === origin) ? x.href : null; } catch { return null; } };
const letter = (c) => esc((c.name.trim()[0] || "?").toUpperCase());
// [Claude] 2 Jan 2027 (แมน: some clubs run every day): one schedule row can hold several days that share a time and
// meet point, and the meet point can carry its pin. How the days read: one day as before ("ทุกวันอังคาร"), all seven
// "ทุกวัน", Mon to Fri "จันทร์ถึงศุกร์", Sat and Sun "เสาร์ อาทิตย์", any other set "ทุกจันทร์ พุธ ศุกร์".
const FULL = { mon: "จันทร์", tue: "อังคาร", wed: "พุธ", thu: "พฤหัสฯ", fri: "ศุกร์", sat: "เสาร์", sun: "อาทิตย์" };
export function daysLabel(days) {
  const k = days.join(",");
  if (days.length === 1) return DAY[days[0]];
  if (days.length === 7) return "ทุกวัน";
  if (k === "mon,tue,wed,thu,fri") return "จันทร์ถึงศุกร์";
  if (k === "sat,sun") return "เสาร์ อาทิตย์";
  return "ทุก" + days.map((d) => FULL[d]).join(" ");
}
const POINT = /^(-?\d{1,2}(?:\.\d+)?), ?(-?\d{1,3}(?:\.\d+)?)$/;
/** Google Maps link for a pin "lat, lng" (free, no Maps API), or null. */
export const mapLink = (p) => { const m = POINT.exec(String(p || "").trim()); return m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180 ? "https://www.google.com/maps/search/?api=1&query=" + m[1] + "," + m[2] : null; };
const rowDays = (s) => { const list = Array.isArray(s.days) ? s.days : s.day ? [s.day] : []; return ORDER.filter((d) => list.includes(d)); };

/** Only clubs the page can draw: a name; kinds and schedule kept to known values. */
export const cleanClubs = (list) => (Array.isArray(list) ? list : []).filter((c) => c && typeof c.name === "string" && c.name.trim())
  .map((c) => ({ ...c, kinds: Array.isArray(c.kinds) ? c.kinds : [],
    schedule: Array.isArray(c.schedule) ? c.schedule.filter((s) => s && typeof s === "object").map((s) => ({ ...s, days: rowDays(s) })).filter((s) => s.days.length) : [] }));

export function clubCardHtml(c, origin) {
  let h = '<article class="cb-card"' + (c.slug && /^[a-z0-9][a-z0-9-]{0,59}$/.test(c.slug) ? ' id="club-' + c.slug + '"' : "") + '><div class="cb-id">';
  // A logo that fails to load is swapped for the first letter by clubs-live.mjs (data-letter).
  h += c.logo && safeUrl(c.logo, origin, true)
    ? '<div class="cb-logo"><img src="' + esc(c.logo) + '" alt="' + esc("โลโก้ " + c.name) + '" loading="lazy" decoding="async" data-letter="' + letter(c) + '"></div>'
    : '<div class="cb-logo" aria-hidden="true">' + letter(c) + "</div>";
  h += "<h2>" + esc(c.name) + "</h2></div>";
  const tags = [];
  if (c.district) tags.push("<li>" + esc("อ." + c.district) + "</li>");
  if (c.kinds.includes("road")) tags.push("<li>ถนน</li>");
  if (c.kinds.includes("trail")) tags.push("<li>เทรล</li>");
  if (c.kinds.includes("xc")) tags.push("<li>ครอสคันทรี่</li>"); // [Claude] 2 Jan 2027, แมน asked for cross country
  if (c.beginners) tags.push('<li class="new">มือใหม่มาได้</li>');
  if (tags.length) h += '<ul class="cb-tags" aria-label="ข้อมูลคลับ">' + tags.join("") + "</ul>";
  h += '<p class="cb-section-label">วิ่งประจำ</p>';
  if (c.schedule.length) {
    h += '<ul class="cb-sched" aria-label="วันวิ่งประจำ">';
    for (const s of [...c.schedule].sort((x, y) => ORDER.indexOf(x.days[0]) - ORDER.indexOf(y.days[0]))) {
      const map = mapLink(s.point);
      h += '<li><span class="cb-day">' + esc(daysLabel(s.days)) + '</span><span class="cb-where">' + (s.time ? '<span class="cb-time">' + esc(s.time) + "</span>" : "")
        + (s.time && s.place ? " · " : "") + (s.place ? esc(s.place) : "")
        + (map ? '<a class="cb-map" href="' + esc(map) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc("แผนที่จุดเจอ" + (s.place ? " " + s.place : "") + " ของ " + c.name + " (เปิดหน้าใหม่)") + '">เปิดแผนที่</a>' : "")
        + "</span></li>";
    }
    h += "</ul>";
  } else h += '<p class="cb-none">ยังไม่มีข้อมูลวันวิ่งประจำที่ยืนยันได้</p>';
  if (c.next && c.next.title) {
    const href = safeUrl(c.next.url, origin, true), tag = href ? "a" : "div";
    h += "<" + tag + ' class="cb-next"' + (href ? ' href="' + esc(href) + '"' : "") + "><span>นัดวิ่งที่กำลังจะถึง</span><strong>"
      + esc([shortDay(c.next.date), c.next.title].filter(Boolean).join(" · ")) + "</strong>" + (href ? '<span class="cb-next-action">ดูรายละเอียด</span>' : "") + "</" + tag + ">";
  }
  const links = [];
  for (const [label, u] of [["Facebook", c.facebook], ["Instagram", c.instagram]]) {
    const href = u && safeUrl(u, origin); if (!href) continue;
    links.push('<a href="' + esc(href) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(label + " ของ " + c.name + " (เปิดหน้าใหม่)") + '">' + label + "</a>");
  }
  h += '<div class="cb-footer">';
  if (c.checkedOn && day(c.checkedOn)) h += '<p class="cb-checked">' + esc("เช็ก " + day(c.checkedOn) + " จากเพจของคลับ") + "</p>";
  if (links.length) h += '<div class="cb-links">' + links.join("") + "</div>";
  h += '</div>';
  return h + "</article>";
}
export const clubListHtml = (shown, origin) => shown.map((c) => clubCardHtml(c, origin)).join("");

/** schema.org SportsOrganization per club, from what the card shows: name, district in Chiang Rai, own pages. */
export function clubsLd(shown, origin) {
  return shown.map((c) => {
    const same = [c.facebook, c.instagram].map((u) => u && safeUrl(u, origin)).filter(Boolean);
    return { "@context": "https://schema.org", "@type": "SportsOrganization", name: c.name, sport: "Running",
      ...(c.district ? { address: { "@type": "PostalAddress", addressLocality: c.district, addressRegion: "เชียงราย", addressCountry: "TH" } } : { areaServed: "เชียงราย" }),
      ...(same.length ? { sameAs: same } : {}) };
  });
}

/** Filtering is independent of layout/results count; unknown district stays discoverable in all clubs. */
export function filterClubs(clubs, {kind = "", district = "", query = ""} = {}) {
  const q = String(query).trim().toLocaleLowerCase("th");
  return clubs.filter(c => (!kind || (kind === "new" ? c.beginners : c.kinds.includes(kind)))
    && (!district || c.district === district)
    && (!q || [c.name, c.district].some(x => String(x || "").toLocaleLowerCase("th").includes(q))));
}
