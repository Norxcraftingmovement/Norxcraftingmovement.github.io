// [Claude] TEST ONLY, never merge, never on norxcraftingmovement.com. Sample meetups for the preview site, which has no
// event database: the real page code renders them from a small in-memory table, at a fixed Thai time per link,
// so แมน can see a meetup before and after midnight. Facts copied from the public Doi Pang Khon page (21 Dec 2026);
// the chat link is a placeholder, nobody's real sign-ups are here (the count is a made-up 12).
import * as cat from "./event-catalog.mjs";
const PROD = "https://norxcraftingmovement.com";
const pangKhon = (o = {}) => cat.cleanContent({ type: "practice", title: "RUNNING TOGETHER – DOI PANG KHON 12K", kind: "trail", date: "2026-12-20",
  subtitle: "อาทิตย์นี้ชวนไปซ้อมเทรลด้วยกันที่ดอยปางขอน ระยะทาง 12KM ELEV +450", meetTime: "06:00", startTime: "06:30", distanceKm: 12, elevationM: 450,
  route: "ทางดินผสมคอนกรีต", fit: "เหมาะกับคนที่ซ้อมเทรลเป็นประจำ", place: "โรงเรียนจีนปางขอนเก่า ลานกางเต้นท์ ห้วยชมภู", area: "เมืองเชียงราย",
  mapUrl: "https://maps.app.goo.gl/i5VZ4Cfwgu5yfUKC7", chatUrl: "https://m.me/j/demo-placeholder",
  description: "ตัวอย่างบนเว็บทดลองเท่านั้น ข้อมูลนัดคัดจากหน้านัดปางขอน ยอดลงชื่อเป็นตัวเลขสมมติ", bringItems: ["water", "electrolyte", "food", "medicine", "firstaid", "powerbank"], ...o });
const row = (id, slug, content, o = {}) => ({ id, slug, status: "published", registration_open: 1, capacity: null, poster_key: null, cover_key: null,
  content: JSON.stringify(content), starts_at: cat.startsAt(content), registrations: 12, ...o });
const NEXT = row(90, "demo-next", pangKhon({ title: "ตัวอย่าง นัดถัดไป (นัดสมมติ)", date: "2027-01-17", subtitle: "นัดสมมติสำหรับดูปุ่ม ดูนัดถัดไป" }), { registrations: 0 });
// slug -> [rows the fake table holds, Thai time for the page, Thai time for the sign-up check (null = real now)]
const AT = { "2359": "2026-12-20T23:59:00+07:00", "0000": "2026-12-21T00:00:00+07:00" };
const DEMOS = {
  "demo-past": { rows: (r) => [r, NEXT] },
  "demo-past-2359": { rows: (r) => [r, NEXT], page: AT["2359"], api: AT["2359"] },
  "demo-past-0000": { rows: (r) => [r, NEXT], page: AT["0000"], api: AT["0000"] },
  "demo-past-none": { rows: (r) => [r] },
  "demo-midnight": { rows: (r) => [r, NEXT], page: AT["2359"] },
  "demo-midnight-open": { rows: (r) => [r, NEXT], page: "2026-12-19T20:00:00+07:00" },
  "demo-full-past": { rows: (r) => [r, NEXT], make: (slug) => row(2, slug, pangKhon({ type: "event", title: "ตัวอย่าง อีเวนต์ที่เต็มแล้วและจบไปแล้ว", fee: 100 }), { capacity: 12 }) },
  "demo-next": { rows: () => [NEXT], make: () => NEXT },
  "demo-open": { rows: (r) => [r], make: (slug) => row(3, slug, pangKhon({ title: "ตัวอย่าง นัดที่ยังไม่ถึงวัน (ฟอร์มเดิม)", date: "2027-01-24" }), { registrations: 3 }) },
};
function table(rows) {
  return { prepare(sql) { let a = []; const s = { bind(...b) { a = b; return s; },
    async first() { const r = rows.find((x) => x.slug === a[0]); return r ? { ...r } : null; },
    async all() { return { results: /place_hidden/.test(sql) ? [] : rows.filter((r) => r.status === "published").sort((x, y) => x.starts_at.localeCompare(y.starts_at)).map((r) => ({ ...r })) }; },
    async run() { return { meta: { changes: 0 } }; } }; return s; } };
}
/** { env, now } for a demo link on a preview, or null (always null on the real site). */
export function pastDemo(url, env) {
  if (url.origin === PROD) return null;
  const m = /^\/(?:events|api\/events\/e)\/(demo-[a-z0-9-]+?)(\/registration)?\/?$/.exec(url.pathname);
  const d = m && DEMOS[m[1]];
  if (!d) return null;
  const me = d.make ? d.make(m[1]) : row(1, m[1], pangKhon());
  const when = m[2] ? d.api : d.page;
  return { env: { ...env, EVENTS_DB: table(d.rows(me)), REGISTRATION_LIMITER: undefined, EVENTS_TEST_MODE: undefined }, now: when ? Date.parse(when) : Date.now() };
}
