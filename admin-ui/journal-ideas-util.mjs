// [Claude] 1 Jan 2027. Words and dates for the ideas page (no page access, so tests can load it).
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const DAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัส", "ศุกร์", "เสาร์"];
const bkk = (t) => new Date(t + 7 * 3600e3); // read with getUTC*: Bangkok has no daylight saving
export const shortDate = (iso) => { const t = Date.parse(iso || ""); if (!Number.isFinite(t)) return ""; const d = bkk(t); return d.getUTCDate() + " " + MONTHS[d.getUTCMonth()]; };
/** The writer runs Mon and Thu at 08:41 Bangkok. The next run after now, as the owner reads it. */
export function nextRun(now = Date.now()) {
  for (let i = 0; i < 8; i++) {
    const d = bkk(now + i * 864e5), wd = d.getUTCDay();
    if (wd !== 1 && wd !== 4) continue;
    const run = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 8, 41) - 7 * 3600e3;
    if (run > now) return "เช้าวัน" + DAYS[wd] + " " + d.getUTCDate() + " " + MONTHS[d.getUTCMonth()];
  }
  return "";
}

export function rowNote(x) {
  if (x.state === "waiting") return "นักเขียนจะหยิบ" + (nextRun() ? nextRun() : "รอบถัดไป");
  if (x.state === "review") return "นักเขียนส่งร่างแล้ว " + shortDate(x.decidedAt);
  if (x.state === "returned") return "ที่ขอให้แก้: " + (x.feedback || "");
  if (x.state === "live") return "ขึ้นเว็บ " + shortDate(x.decidedAt);
  if (x.state === "hidden") return "เอาออกจากเว็บแล้ว ขึ้นใหม่ได้ที่ บทความบนเว็บ";
  return "แมนเลือกไม่ใช้ร่างนี้";
}
