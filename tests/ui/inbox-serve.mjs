// Local harness for the review inbox: the real Admin Worker on synthetic in-memory D1, owner signed in. Made-up data only.
import http from "node:http";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
const R = process.argv[2], PORT = +process.argv[3] || 8791;
const worker = (await import(R + "/src/orders-admin-worker.mjs")).default;
const { setup, d1, markStagingEvents } = await import(R + "/tests/helpers/orders-env.mjs");
const cat = await import(R + "/src/event-catalog.mjs");
const intake = await import(R + "/src/event-intake.mjs");
const { env, ctx } = await setup();
const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
for (const f of readdirSync(R + "/migrations/events/").filter((f) => f.endsWith(".sql")).sort()) { if (!f.startsWith("0007")) s.exec(readFileSync(R + "/migrations/events/" + f, "utf8")); }
markStagingEvents(s);
env.EVENTS_DB = d1(s);
const mem = new Map(); env.EVENT_MEDIA = { put: async (k, v, o) => { mem.set(k, { v: new Uint8Array(await new Response(v).arrayBuffer()), o }); }, get: async (k) => mem.has(k) ? { body: mem.get(k).v, httpMetadata: mem.get(k).o?.httpMetadata } : null, delete: async (k) => { mem.delete(k); } };
const ORIGIN = "http://127.0.0.1:" + PORT; env.ORDERS_ALLOWED_ORIGIN = ORIGIN;
const NOW = Date.now(), iso = (d) => new Date(NOW - d * 864e5).toISOString();
const ev = (url, t = "official-registration", d = 1) => [{ url, sourceType: t, checkedAt: iso(d) }];
const race = (o) => ({ kind: "race", title: "x", organizer: null, raceType: "road", date: "2027-02-20", endDate: null, startTime: null, venue: null, district: null, province: "เชียงราย",
  distances: [21.1, 10.5], distanceBasis: "exact", registrationStatus: "unknown", registrationDeadline: null, priceNote: null, eventStatus: "scheduled", previousDate: null,
  checkedAt: iso(1), evidenceStatus: "SUPPORTED", ...o });
const club = (o) => ({ kind: "club_run", title: "x", group: "คลับตัวอย่าง", type: "social_run", date: "2027-01-10", startTime: null, meetTime: "05:30", venue: "สวนตัวอย่าง",
  district: "เมืองเชียงราย", distances: [5], price: null, eventStatus: "scheduled", previousDate: null, checkedAt: iso(1), evidenceStatus: "SUPPORTED", ...o });
const batch = (items, id) => ({ schema: "norx-intake-v1", batchId: id, generatedAt: new Date(NOW).toISOString(), items });
await intake.runIntake(env.EVENTS_DB, batch([
  race({ id: "race-new-a", title: "มาราธอนตัวอย่าง ชื่อยาวมากเพื่อดูการตัดบรรทัดบนจอมือถือ 2027", date: "2027-01-31", venue: "ลานตัวอย่าง", district: "เมืองเชียงราย", distances: [42.195, 21.1, 10.5, 5], registrationUrl: "https://example.com/race-a", evidence: ev("https://example.com/race-a") }),
  race({ id: "race-stale", title: "เทรลตัวอย่าง เช็กนานแล้ว", raceType: "trail", date: "2027-03-14", registrationUrl: "https://example.com/race-s", checkedAt: iso(20), evidence: ev("https://example.com/race-s", "official-registration", 20), startTime: "05:00", priceNote: "900 บาท", registrationDeadline: "2027-02-28", registrationStatus: "open" }),
  race({ id: "race-live", title: "ฮาล์ฟตัวอย่าง บนเว็บแล้ว", date: "2027-02-07", registrationUrl: "https://example.com/race-l", evidence: ev("https://example.com/race-l"), venue: "สนามตัวอย่าง" }),
  club({ id: "club-new", title: "วิ่งเช้าคลับตัวอย่าง B", date: "2027-01-17", group: "คลับตัวอย่าง B", evidence: ev("https://www.instagram.com/p/EXnew/", "primary") }),
  club({ id: "club-live", title: "วิ่งเย็นคลับตัวอย่าง C", date: "2027-01-12", group: "คลับตัวอย่าง C", evidence: ev("https://www.instagram.com/p/EXlive/", "primary") }),
], "seed-1"), { now: NOW });
const id = (slugPart) => s.prepare("SELECT id,content FROM events").all().find((r) => JSON.parse(r.content).scout?.id === slugPart || JSON.parse(r.content).scout?.candidateId === slugPart || r.content.includes('"' + slugPart + '"'))?.id;
for (const k of ["race-live", "club-live"]) s.prepare("UPDATE events SET status='published' WHERE id=?").run(id(k));
// the owner fixed the venue by hand on the live race; then news comes for start time, price and venue
const lr = id("race-live"); { const c = JSON.parse(s.prepare("SELECT content FROM events WHERE id=?").get(lr).content); c.place = "สนามตัวอย่าง ประตู 2"; s.prepare("UPDATE events SET content=? WHERE id=?").run(JSON.stringify(c), lr); }
await intake.runIntake(env.EVENTS_DB, batch([
  race({ id: "race-live", title: "ฮาล์ฟตัวอย่าง บนเว็บแล้ว", date: "2027-02-07", registrationUrl: "https://example.com/race-l", evidence: ev("https://example.com/race-l"), venue: "สนามใหม่", startTime: "05:30", priceNote: "650 บาท" }),
  club({ id: "club-live", title: "วิ่งเย็นคลับตัวอย่าง C", date: "2027-01-12", group: "คลับตัวอย่าง C", evidence: ev("https://www.instagram.com/p/EXlive/", "primary"), eventStatus: "cancelled" }),
], "seed-2"), { now: NOW });
// a run sent in from the public form
const f = await cat.adminCreate(env.EVENTS_DB, "public", { slug: "group-2027-01-20", content: { type: "other", source: "post", kind: "", title: "วิ่งริมน้ำจากฟอร์ม", date: "2027-01-20", startTime: "17:30", organizer: "คลับจากฟอร์ม", sourceUrl: "https://www.facebook.com/groups/x/posts/1" } });
{ const c = JSON.parse(s.prepare("SELECT content FROM events WHERE id=?").get(f.id).content); c.submission = { contact: "line: test", at: new Date(NOW).toISOString() }; s.prepare("UPDATE events SET content=? WHERE id=?").run(JSON.stringify(c), f.id); }
// HELD=1: also one race held because its two pages disagree (review P2), shown look-only in the inbox.
if (process.env.HELD === "1") await intake.runIntake(env.EVENTS_DB, batch([race({ id: "race-held", title: "งานแข่งตัวอย่างที่หน้าไม่ตรงกัน", date: "2027-02-14", evidenceStatus: "CONFLICT",
  conflictNote: "หน้าสมัครบอก 14 ก.พ. เพจบอก 15 ก.พ.", registrationUrl: "https://example.com/race-h",
  evidence: [...ev("https://example.com/race-h"), { url: "https://www.facebook.com/example.race/", sourceType: "organizer-page", checkedAt: iso(1), note: "โพสต์บอก 15 ก.พ." }] })], "seed-3"), { now: NOW });
// ART=1: three articles. A new one with no cover, a second draft after the owner asked for a fix, and one already on the website.
if (process.env.ART === "1") {
  const journal = await import(R + "/src/journal.mjs");
  const { cold } = await import(R + "/tests/helpers/journal-sample.mjs");
  const put = (items, id) => intake.runIntake(env.EVENTS_DB, batch(items, id), { now: NOW, media: env.EVENT_MEDIA, fetchImpl: async () => new Response("no", { status: 404 }) });
  await put([cold(), cold({ id: "flask-vs-bladder", title: "ขวดน้ำด้านหน้าหรือถุงน้ำด้านหลัง", category: "gear", contentType: "guide" }),
    cold({ id: "doi-pang-khon-12k", title: "ดอยปางขอน 12K เส้นทางที่เราวิ่งกันเมื่อ 20 ธ.ค.", category: "routes", contentType: "guide", meetPoint: "19.9405, 99.6478" })], "art-1");
  await journal.decide(env.EVENTS_DB, "owner", "flask-vs-bladder", "return", "เพิ่มเรื่องการล้างถุงน้ำ", NOW, s.prepare("SELECT updated_at FROM journal_articles WHERE id=?").get("flask-vs-bladder").updated_at);
  await journal.decide(env.EVENTS_DB, "owner", "doi-pang-khon-12k", "publish", null, NOW, s.prepare("SELECT updated_at FROM journal_articles WHERE id=?").get("doi-pang-khon-12k").updated_at);
  await put([cold({ id: "flask-vs-bladder", title: "ขวดน้ำด้านหน้าหรือถุงน้ำด้านหลัง", category: "gear", contentType: "guide", summary: "ฉบับแก้: เพิ่มวิธีล้างถุงน้ำ" })], "art-2");
}
http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const hd = { ...req.headers }; if (!hd.origin && hd["sec-fetch-site"] === "same-origin") hd.origin = ORIGIN;
  const r = await worker.fetch(new Request(ORIGIN + req.url, { method: req.method, headers: hd, body: req.method === "GET" || req.method === "HEAD" ? undefined : body }), env, ctx);
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, () => console.log("up " + ORIGIN));
