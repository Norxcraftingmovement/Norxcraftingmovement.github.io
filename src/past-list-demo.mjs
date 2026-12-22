// [Claude] TEST ONLY, never merge, never on norxcraftingmovement.com. Sample meetups for the preview site (it has no event
// database), so แมน can see "กิจกรรมที่ผ่านมา" on the Events page: /events/?demo=one | eight | none.
// Every row is made up and its title says ตัวอย่าง; pictures are existing site photos standing in for posters.
import * as cat from "./event-catalog.mjs";
const PROD = "https://norxcraftingmovement.com";
const c = (o) => cat.cleanContent({ type: "practice", kind: "trail", meetTime: "06:00", startTime: "06:30", distanceKm: 12, area: "เมืองเชียงราย",
  place: "จุดนัดสมมติ", description: "นัดตัวอย่างบนเว็บทดลองเท่านั้น", ...o });
const PIC = { a: "/assets/community/coffee-03-640.jpg", b: "/assets/community/ep2fb-05-640.jpg", c: "/assets/community/ep4-02-640.jpg", d: "/assets/community/maemonfb-02-640.jpg" };
let n = 0;
const row = (slug, content, pic) => ({ id: ++n, slug, status: "published", registration_open: 0, capacity: null, poster_key: pic ? "demo:" + pic : null, cover_key: null,
  content: JSON.stringify(content), starts_at: cat.startsAt(content), registrations: 9, created_at: "2026-11-01T00:00:00Z", updated_at: "2026-11-01T00:00:00Z" });
const ALL = [
  row("demo-pl-1", c({ title: "ตัวอย่าง RUNNING TOGETHER 12K", date: "2026-12-20" }), "a"),
  row("demo-pl-2", c({ type: "event", title: "ตัวอย่าง อีเวนต์ถนน 7K ไม่มีโปสเตอร์", kind: "road", distanceKm: 7, date: "2026-12-13", fee: 100, area: "อำเภอเทิง" }), null),
  row("demo-pl-3", c({ title: "ตัวอย่าง ชื่อนัดยาวมากเพื่อดูว่าตัดบรรทัดสวยไหม SUNDAY LONG TRAIL RUN DOI MAE MON 21K", date: "2026-12-06", distanceKm: 21 }), "b"),
  row("demo-pl-4", c({ title: "ตัวอย่าง นัดซ้อมไม่ระบุระยะ", date: "2026-11-29", distanceKm: null, area: "" }), null),
  row("demo-pl-5", c({ title: "ตัวอย่าง COFFEE RUN 5K", kind: "road", distanceKm: 5, date: "2026-11-22" }), "c"),
  row("demo-pl-6", c({ title: "ตัวอย่าง นัดที่ 6", date: "2026-11-15" }), "d"),
  row("demo-pl-7", c({ title: "ตัวอย่าง นัดที่ 7 (ซ่อนจนกดปุ่ม)", date: "2026-11-08" }), "a"),
  row("demo-pl-8", c({ title: "ตัวอย่าง นัดที่ 8 (ซ่อนจนกดปุ่ม)", date: "2026-11-01" }), null),
  row("demo-pl-next", c({ title: "ตัวอย่าง นัดถัดไป (นัดสมมติ)", date: "2027-01-17" }), null),
];
const SETS = { one: ["demo-pl-1"], eight: ALL.map((r) => r.slug), none: [] };
function table(rows) {
  return { prepare(sql) { let a = []; const s = { bind(...b) { a = b; return s; },
    async first() { const r = rows.find((x) => x.slug === a[0]); return r ? { ...r } : null; },
    async all() { return { results: /place_hidden/.test(sql) ? [] : rows.map((r) => ({ ...r })) }; },
    async run() { return { meta: { changes: 0 } }; } }; return s; } };
}
const bucket = (env, origin) => ({ async get(key) {
  const p = PIC[String(key).replace(/^demo:/, "")]; if (!p) return null;
  const r = await env.ASSETS.fetch(new Request(origin + p)); if (!r.ok) return null;
  return { body: r.body, httpMetadata: { contentType: "image/jpeg" } };
} });
/** env with the sample table on a preview demo link, else null (always null on the real site). */
export function pastListDemo(request, env) {
  const url = new URL(request.url);
  if (url.origin === PROD) return null;
  let slugs = null;
  if (url.pathname === "/events/" && url.searchParams.get("demo") in SETS) slugs = SETS[url.searchParams.get("demo")];
  else if (/^\/(events|media\/events\/e|api\/events\/e)\/demo-pl-/.test(url.pathname)) slugs = SETS.eight;
  if (!slugs) return null;
  return { ...env, EVENTS_DB: table(ALL.filter((r) => slugs.includes(r.slug))), MEDIA_BUCKET: bucket(env, url.origin), REGISTRATION_LIMITER: undefined, EVENTS_TEST_MODE: undefined };
}
