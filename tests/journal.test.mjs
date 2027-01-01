// [Claude] 1 Jan 2027. Journal articles: the writer contract, cleaning, intake, the owner's buttons and the cover check.
// The article text follows GPT's 31 Dec 2026 draft (running-cold-wind-wet-weather) as แมน pasted it; links are the
// sources named in that draft. Commons answers below are made up (no network in tests).
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "../src/orders-admin-worker.mjs";
import { setup, d1, call, origin, markStagingEvents } from "./helpers/orders-env.mjs";
import * as j from "../src/journal.mjs";
import * as intake from "../src/event-intake.mjs";

const eventsDb = () => {
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) {
    if (f.startsWith("0007")) continue;
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  }
  markStagingEvents(s);
  return s;
};
const NOW = Date.parse("2027-01-01T08:00:00+07:00");
import { cold } from "./helpers/journal-sample.mjs";
export { cold };
const batch = (items, id = "w-0001") => ({ schema: "norx-intake-v1", batchId: id, generatedAt: "2026-12-31T00:00:00Z", items });
const fresh = () => { const s = eventsDb(); return { s, db: d1(s) }; };
const rev = (s, id = "running-cold-wind-wet-weather") => s.prepare("SELECT updated_at FROM journal_articles WHERE id=?").get(id).updated_at;
const one = (s, id = "running-cold-wind-wet-weather") => { const r = s.prepare("SELECT * FROM journal_articles WHERE id=?").get(id); return r && { ...r, a: JSON.parse(r.article), cover: JSON.parse(r.cover) }; };

test("cleaning: chat leftovers and tracking parameters never reach the article", () => {
  const r = j.readArticle((({ kind, ...a }) => a)(cold()), "2027-01-01");
  assert.ok(r.article, r.problems?.join());
  assert.equal(r.article.sections[0].body, "ลมและเสื้อผ้าที่เปียกทำให้ร่างกายสูญเสียความร้อนได้มากขึ้น");
  assert.equal(r.article.sections[1].body, "Base Layer เสื้อชั้นในที่ช่วยระบายเหงื่อ");
  assert.equal(r.article.sources[0].url, "https://wwwnc.cdc.gov/travel/page/travel-to-cold-climates");
  assert.equal(r.article.sources[1].url, "https://prod.nyrr.org/guidelines-and-procedures-cold-weather-running?x=1");
  assert.equal(r.article.author.name, "NORX");
  assert.equal(j.cleanText("C++ and 5+1 stay\n<b>bold</b> [a](https://x.y/z) &amp;"), "C++ and 5+1 stay\nbold a &");
  assert.equal(j.cleanUrl("http://x.example/"), null);
  assert.equal(j.cleanUrl("https://u:p" + "@" + "x.example/"), null);
});

test("contract: missing parts are named; dates in the future, bad points and published drafts are refused", () => {
  const bad = (o) => j.readArticle((({ kind, ...a }) => a)(cold(o)), "2027-01-01").problems || [];
  assert.deepEqual(bad({ takeaways: ["a", "b"] }), ["สรุปสั้น 3 ถึง 5 ข้อ (หรือไม่ใส่)"]);
  assert.deepEqual(bad({ takeaways: ["a", "", "c"] }), ["สรุปสั้น 3 ถึง 5 ข้อ (หรือไม่ใส่)"]);
  assert.deepEqual(bad({ norxNote: "ก".repeat(2001) }), ["NORX Notes (ยาวเกิน 2000 ตัวอักษร)"]);
  assert.deepEqual(bad({ sources: [{ name: "x", url: "http://x" }] }), ["แหล่งที่มา (ลิงก์ https)"]);
  assert.deepEqual(bad({ checkedAt: "2027-01-02" }), ["วันที่ตรวจแหล่งที่มา"]);
  assert.deepEqual(bad({ category: "fashion" }), ["หมวด"]);
  assert.deepEqual(bad({ meetPoint: "13.75, 100.5" }), ["จุดนัดพบ (ละติจูด, ลองจิจูด)"], "outside Chiang Rai");
  assert.deepEqual(bad({ publishedAt: "2027-01-01" }), ["ต้องเป็นร่าง ยังไม่มีรูปหรือวันเผยแพร่"]);
  const ok = j.readArticle((({ kind, ...a }) => a)(cold({ author: { name: "แมน" }, category: "routes", meetPoint: "19.899, 99.621", eventSlug: "doi-pang-khon-12k" })), "2027-01-01");
  assert.equal(ok.article.author.name, "แมน");
  assert.equal(ok.article.meetPoint, "19.899, 99.621");
  assert.equal(ok.article.eventSlug, "doi-pang-khon-12k");
});

test("intake: a draft waits in the inbox; same again is unchanged; nothing is published", async () => {
  const { s, db } = fresh();
  let out = await intake.runIntake(db, batch([cold()]), { now: NOW });
  assert.equal(out.results[0].status, "created");
  assert.deepEqual(out.journal, [{ id: "running-cold-wind-wet-weather", title: "ตอนวิ่งไม่หนาว แต่พอหยุดแล้วทำไมหนาวสั่น", status: "draft" }]);
  const r = one(s);
  assert.equal(r.status, "draft"); assert.equal(r.slug, "running-cold-wind-wet-weather"); assert.equal(r.published_at, null);
  assert.equal(r.cover.state, "pending"); assert.equal(r.cover.why, "นักเขียนยังไม่ได้เลือกรูป");
  out = await intake.runIntake(db, batch([cold()], "w-0002"), { now: NOW });
  assert.equal(out.results[0].status, "unchanged");
  const inbox = await j.inboxArticles(db);
  assert.equal(inbox.length, 1); assert.equal(inbox[0].type, "article"); assert.equal(inbox[0].cover.ok, false);
  const dry = await intake.runIntake(db, batch([cold({ id: "another-article" })], "w-0003"), { now: NOW, dryRun: true });
  assert.equal(dry.results[0].status, "created"); assert.equal(s.prepare("SELECT COUNT(*) n FROM journal_articles").get().n, 1, "dry run writes nothing");
});

test("owner: return with a note, writer's fix comes back as a draft, publish, hide, show; rejected stays out", async () => {
  const { s, db } = fresh();
  await intake.runIntake(db, batch([cold()]), { now: NOW });
  await assert.rejects(j.decide(db, "o", "running-cold-wind-wet-weather", "return", "  ", NOW, rev(s)), /บอกนักเขียน/);
  await j.decide(db, "o", "running-cold-wind-wet-weather", "return", "ตัดข้อ 2 ให้สั้นลง", NOW, rev(s));
  assert.equal(one(s).status, "returned");
  assert.equal((await intake.runIntake(db, batch([cold()], "w-2"), { now: NOW })).journal[0].feedback, "ตัดข้อ 2 ให้สั้นลง", "writer sees the note");
  assert.equal((await j.inboxArticles(db)).length, 0, "a returned article is not in the inbox");
  const fix = await intake.runIntake(db, batch([cold({ takeaways: ["ดูทั้งอุณหภูมิ ลม และฝน", "ปรับเสื้อได้", "ไม่ฝืนวิ่ง"] })], "w-3"), { now: NOW + 1000 });
  assert.equal(fix.results[0].status, "changed"); assert.equal(fix.results[0].revision, true);
  assert.equal(one(s).status, "draft"); assert.equal((await j.inboxArticles(db))[0].feedback, "ตัดข้อ 2 ให้สั้นลง");
  await j.decide(db, "o", "running-cold-wind-wet-weather", "publish", null, NOW + 2000, rev(s));
  const pub = one(s); assert.equal(pub.status, "published"); assert.ok(pub.published_at);
  const live = await intake.runIntake(db, batch([cold({ title: "ชื่อใหม่" })], "w-4"), { now: NOW + 3000 });
  assert.equal(live.results[0].status, "held"); assert.equal(live.results[0].reason, "LIVE"); assert.equal(one(s).a.title, "ตอนวิ่งไม่หนาว แต่พอหยุดแล้วทำไมหนาวสั่น");
  await assert.rejects(j.decide(db, "o", "running-cold-wind-wet-weather", "publish", null, NOW, rev(s)), /อยู่บนเว็บแล้ว/);
  await j.decide(db, "o", "running-cold-wind-wet-weather", "hide", null, NOW + 4000, rev(s)); assert.equal(one(s).status, "hidden");
  await j.decide(db, "o", "running-cold-wind-wet-weather", "show", null, NOW + 5000, rev(s));
  assert.equal(one(s).status, "published"); assert.equal(one(s).published_at, pub.published_at, "first publish date kept");
  await intake.runIntake(db, batch([cold({ id: "not-used" })], "w-5"), { now: NOW });
  await j.decide(db, "o", "not-used", "reject", null, NOW, rev(s, "not-used"));
  const again = await intake.runIntake(db, batch([cold({ id: "not-used", title: "ส่งมาอีก" })], "w-6"), { now: NOW });
  assert.equal(again.results[0].status, "unchanged"); assert.equal(again.results[0].reason, "REJECTED"); assert.equal(one(s, "not-used").status, "rejected");
  assert.deepEqual((await j.managedArticles(db)).map((x) => x.status), ["published"]);
});

test("intake: queue holds at 20 drafts; an incomplete article is rejected with what is missing", async () => {
  const { s, db } = fresh();
  await intake.runIntake(db, batch(Array.from({ length: 21 }, (_, i) => cold({ id: "a-" + i }))), { now: NOW });
  assert.equal(s.prepare("SELECT COUNT(*) n FROM journal_articles").get().n, 20);
  const out = await intake.runIntake(db, batch([cold({ id: "bad", sections: [] })], "w-2"), { now: NOW });
  assert.equal(out.results[0].status, "rejected"); assert.match(out.results[0].message, /เนื้อหาบทความ/);
});

// ---- cover from Wikimedia Commons (answers made up) ----
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const commons = ({ license = "CC BY-SA 4.0", url = "https://creativecommons.org/licenses/by-sa/4.0/", restrict = "", author = "Sample Photographer", fileType = "image/jpeg",
  thumb = "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Runner.jpg/1200px-Runner.jpg", asked = [] } = {}) => async (u) => {
  asked.push(u);
  if (u.startsWith("https://commons.wikimedia.org/w/api.php")) return new Response(JSON.stringify({ query: { pages: [{ title: "File:Runner.jpg", imageinfo: [{
    mediatype: "BITMAP", mime: "image/jpeg", thumbmime: "image/jpeg", thumburl: thumb,
    descriptionurl: "https://commons.wikimedia.org/wiki/File:Runner.jpg",
    extmetadata: { LicenseShortName: { value: license }, LicenseUrl: { value: url }, Artist: { value: "<a href='x'>" + author + "</a>" }, Restrictions: { value: restrict } } }] }] } }), { headers: { "content-type": "application/json" } });
  if (/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(u)) return new Response(JPEG, { headers: { "content-type": fileType } });
  return new Response("no", { status: 404 });
};
const bucket = () => { const m = new Map(); return { m, delete: async (k) => m.delete(k), put: async (k, v, o) => m.set(k, { v, o }), get: async (k) => (m.has(k) ? { body: m.get(k).v, httpMetadata: m.get(k).o.httpMetadata } : null) }; };
const withCover = (o = {}) => cold({ imageBrief: { cover: { purpose: "ปก", visual: "นักวิ่ง", alt: "นักวิ่งบนดอย", sourceType: "external", referenceUrl: null, externalFile: { title: "File:Runner.jpg" }, rights: "pending", rightsNote: "รอตรวจ" }, supporting: [] }, ...o });

test("cover: a Commons file is checked by Commons' own answer, copied once, credited", async () => {
  const { s, db } = fresh(), media = bucket();
  await intake.runIntake(db, batch([withCover()]), { now: NOW, media, fetchImpl: commons() });
  const c = one(s).cover;
  assert.equal(c.state, "ok"); assert.equal(c.author, "Sample Photographer"); assert.equal(c.license, "CC BY-SA 4.0");
  assert.equal(c.pageUrl, "https://commons.wikimedia.org/wiki/File:Runner.jpg"); assert.match(c.key, /^journal\/running-cold-wind-wet-weather\/cover-[0-9a-f]{16}\.jpg$/);
  assert.equal(media.m.size, 1);
  assert.equal(await j.coverKey(db, "running-cold-wind-wet-weather"), c.key);
});

test("cover: Commons' newer image host with tracking parameters works; the parameters are never sent; other hosts stay refused", async () => {
  const path = "/wikipedia/commons/thumb/a/ab/Runner.jpg/1280px-Runner.jpg", asked = [];
  const { s, db } = fresh(), media = bucket();
  await intake.runIntake(db, batch([withCover()]), { now: NOW, media, fetchImpl: commons({ asked, thumb: "https://thumb.wikimedia.org" + path + "?utm_source=commons&utm_campaign=api&utm_content=thumb" }) });
  assert.equal(one(s).cover.state, "ok", one(s).cover.why);
  assert.equal(asked.at(-1), "https://thumb.wikimedia.org" + path);
  for (const bad of ["https://thumb.wikimedia.org.evil.example" + path, "https://evil.example" + path, "http://thumb.wikimedia.org" + path, Object.assign(new URL("https://thumb.wikimedia.org" + path), { username: "u" }).href,
    "https://thumb.wikimedia.org:8443" + path, "https://thumb.wikimedia.org/wikipedia/en/thumb/a/ab/Runner.jpg", "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/X.svg/1200px-X.svg.png"]) {
    const f = fresh(), seen = [], m = bucket();
    await intake.runIntake(f.db, batch([withCover()]), { now: NOW, media: m, fetchImpl: commons({ thumb: bad, asked: seen }) });
    assert.equal(one(f.s).cover.state, "pending", bad); assert.equal(m.m.size, 0, bad); assert.equal(seen.length, 1, "file never asked for: " + bad);
  }
});

test("cover: a draft whose photo could not be opened gets it when the same file is sent again", async () => {
  const { s, db } = fresh(), media = bucket();
  await intake.runIntake(db, batch([withCover()]), { now: NOW, media, fetchImpl: commons({ fileType: "text/html" }) });
  assert.equal(one(s).cover.why, "เปิดไฟล์รูปไม่ได้");
  await intake.runIntake(db, batch([withCover()], "w-again"), { now: NOW + 1000, media, fetchImpl: commons() });
  assert.equal(one(s).cover.state, "ok"); assert.equal(one(s).status, "draft");
});

test("cover: restricted, unknown licence, wrong file type or no media all leave the cover pending", async () => {
  for (const [name, f] of [["restricted", commons({ restrict: "trademarked" })], ["licence", commons({ license: "All rights reserved", url: "" })],
    ["type", commons({ fileType: "text/html" })], ["url mismatch", commons({ url: "https://creativecommons.org/licenses/by/4.0/" })]]) {
    const { s, db } = fresh();
    await intake.runIntake(db, batch([withCover()]), { now: NOW, media: bucket(), fetchImpl: f });
    assert.equal(one(s).cover.state, "pending", name);
  }
  const { s, db } = fresh();
  await intake.runIntake(db, batch([withCover()]), { now: NOW, media: null, fetchImpl: commons() });
  assert.equal(one(s).cover.why, "ยังไม่ได้เชื่อมที่เก็บรูป");
});

test("admin routes: owner buttons through the worker, with the staging guard and same-origin write", async () => {
  const E = await setup(); const s = eventsDb(); E.env.EVENTS_DB = d1(s); const env = E.env;
  await intake.runIntake(env.EVENTS_DB, batch([cold()]), { now: NOW });
  const inbox = await call(worker, env, E.ctx, "/api/admin/event-manager/inbox");
  const items = (await inbox.json()).items;
  assert.equal(items.filter((x) => x.type === "article").length, 1);
  const cross = await call(worker, env, E.ctx, "/api/admin/journal/running-cold-wind-wet-weather/publish", { method: "POST", headers: { Origin: "https://evil.example" } });
  assert.equal(cross.status, 403);
  assert.equal(one(s).status, "draft");
  const pub = await call(worker, env, E.ctx, "/api/admin/journal/running-cold-wind-wet-weather/publish", { method: "POST", body: { revision: rev(s) } });
  assert.equal(pub.status, 200, await pub.clone().text()); assert.equal((await pub.json()).status, "published");
  const list = await (await call(worker, env, E.ctx, "/api/admin/journal")).json();
  assert.equal(list.articles[0].status, "published");
  const none = await call(worker, env, E.ctx, "/api/admin/journal/running-cold-wind-wet-weather/cover");
  assert.equal(none.status, 404);
  const ret = await call(worker, env, E.ctx, "/api/admin/journal/running-cold-wind-wet-weather/return", { method: "POST", body: { note: "x", revision: rev(s) } });
  assert.equal(ret.status, 400, "a published article cannot be sent back");
});

test("GPT review 1 Jan P1: the owner decides on the version he read; a newer draft or no revision is refused", async () => {
  const { s, db } = fresh();
  await intake.runIntake(db, batch([cold()]), { now: NOW });
  const seen = (await j.inboxArticles(db))[0].revision;
  assert.equal(seen, rev(s));
  await intake.runIntake(db, batch([cold({ title: "ฉบับใหม่ที่ยังไม่ได้อ่าน" })], "w-2"), { now: NOW + 1000 });
  await assert.rejects(j.decide(db, "o", "running-cold-wind-wet-weather", "publish", null, NOW + 2000, seen), /ฉบับใหม่/);
  await assert.rejects(j.decide(db, "o", "running-cold-wind-wet-weather", "publish", null, NOW + 2000), /ฉบับใหม่/);
  assert.equal(one(s).status, "draft");
  await j.decide(db, "o", "running-cold-wind-wet-weather", "publish", null, NOW + 3000, rev(s));
  assert.equal(one(s).a.title, "ฉบับใหม่ที่ยังไม่ได้อ่าน"); assert.equal(one(s).status, "published");
});

test("GPT review 1 Jan P2: an impossible date is rejected for that item only; the rest of the batch goes in", async () => {
  const { s, db } = fresh();
  const out = await intake.runIntake(db, batch([cold({ id: "bad-date", checkedAt: "2026-13-01" }), cold({ id: "feb-30", checkedAt: "2026-02-30" }), cold()]), { now: NOW });
  assert.deepEqual(out.results.map((x) => x.status), ["rejected", "rejected", "created"]);
  assert.match(out.results[0].message, /วันที่ตรวจแหล่งที่มา/);
  assert.equal(s.prepare("SELECT COUNT(*) n FROM journal_articles").get().n, 1);
});

test("GPT review 1 Jan P2: a cover that waited on Commons not answering is tried again when the same draft comes back", async () => {
  const { s, db } = fresh();
  const stored = new Map(), media = { put: async (k, v) => { stored.set(k, v); } };
  const art = cold({ imageBrief: { cover: { sourceType: "external", externalFile: { title: "File:Runner.jpg" }, alt: "นักวิ่ง" } } });
  await intake.runIntake(db, batch([art]), { now: NOW, media, fetchImpl: async () => new Response("down", { status: 503 }) });
  assert.equal(one(s).cover.state, "pending"); assert.equal(one(s).cover.retry, true);
  const again = await intake.runIntake(db, batch([art], "w-2"), { now: NOW + 1000, media, fetchImpl: commons() });
  assert.equal(again.results[0].status, "changed"); assert.equal(again.results[0].cover, "ok");
  assert.equal(one(s).cover.state, "ok"); assert.equal(one(s).status, "draft"); assert.equal(stored.size, 1);
  // a failed rights check is not tried again
  const { s: s2, db: db2 } = fresh();
  await intake.runIntake(db2, batch([art]), { now: NOW, media, fetchImpl: commons({ restrict: "personality" }) });
  assert.equal(one(s2).cover.retry, undefined);
  assert.equal((await intake.runIntake(db2, batch([art], "w-2"), { now: NOW, media, fetchImpl: commons() })).results[0].status, "unchanged");
  assert.equal(one(s2).cover.state, "pending");
  // published articles are never touched
  const { s: s3, db: db3 } = fresh();
  await intake.runIntake(db3, batch([art]), { now: NOW, media, fetchImpl: async () => new Response("down", { status: 503 }) });
  await j.decide(db3, "o", "running-cold-wind-wet-weather", "publish", null, NOW, rev(s3));
  assert.equal((await intake.runIntake(db3, batch([art], "w-2"), { now: NOW, media, fetchImpl: commons() })).results[0].status, "unchanged");
  assert.equal(one(s3).cover.state, "pending");
});

// ---- ideas the owner types in /admin (1 Jan 2027, mockup "ผ่าน" 09:53) ----
test("ideas: owner types an idea; the writer sees it until an article names it; its state follows that article", async () => {
  const { s, db } = fresh();
  await assert.rejects(j.addIdea(db, "owner", { title: "a" }, NOW), /พิมพ์หัวข้อ/);
  await assert.rejects(j.addIdea(db, "owner", { title: "เส้นทางดอย", link: "http://x.example/" }, NOW), /https/);
  await assert.rejects(j.addIdea(db, "owner", { title: "เส้นทางดอย", kind: "nope" }, NOW), /หมวด/);
  const { id } = await j.addIdea(db, "owner", { title: "  เส้นทางเทรลที่ผมชอบ\n", note: "ขึ้นชันช่วงกิโล 3-5\n\n\n\nจอดรถที่วัด", link: "https://www.facebook.com/x/posts/1?utm_source=fb", kind: "routes", author: "แมน" }, NOW);
  assert.match(id, j.IDEA_ID);
  let [x] = await j.listIdeas(db);
  assert.deepEqual([x.title, x.note, x.link, x.kind, x.kindName, x.author, x.state], ["เส้นทางเทรลที่ผมชอบ", "ขึ้นชันช่วงกิโล 3-5\n\nจอดรถที่วัด", "https://www.facebook.com/x/posts/1", "routes", "เส้นทาง", "แมน", "waiting"]);
  assert.deepEqual((await j.writerIdeas(db)).map((i) => i.id), [id]);
  const fed = await intake.runIntake(db, batch([{ ...cold(), id: "trail-i-like", ideaId: id }]), { now: NOW });
  assert.equal(fed.results[0].status, "created");
  assert.deepEqual(fed.ideas, [], "written: no longer waiting");
  [x] = await j.listIdeas(db);
  assert.equal(x.state, "review"); assert.equal(x.articleId, "trail-i-like");
  await assert.rejects(j.editIdea(db, id, { title: "ใหม่", revision: x.revision }), /เขียนเรื่องนี้แล้ว/);
  await assert.rejects(j.removeIdea(db, id, x.revision), /เขียนเรื่องนี้แล้ว/);
  await j.decide(db, "owner", "trail-i-like", "return", "เพิ่มเรื่องจุดน้ำ", NOW, rev(s, "trail-i-like"));
  [x] = await j.listIdeas(db); assert.equal(x.state, "returned"); assert.equal(x.feedback, "เพิ่มเรื่องจุดน้ำ");
  await intake.runIntake(db, batch([{ ...cold(), id: "trail-i-like", ideaId: id, summary: "แก้แล้ว" }], "w-2"), { now: NOW + 1000 });
  await j.decide(db, "owner", "trail-i-like", "publish", null, NOW + 2000, rev(s, "trail-i-like"));
  [x] = await j.listIdeas(db); assert.equal(x.state, "live"); assert.equal(x.slug, one(s, "trail-i-like").slug);
  assert.equal(s.prepare("SELECT COUNT(*) n FROM events").get().n, 0, "ideas never make a run");
});

test("ideas: edit and remove only the version the owner sees, only while waiting; writer gets them oldest first", async () => {
  const { db } = fresh();
  const a = await j.addIdea(db, "owner", { title: "เรื่องแรก" }, NOW), b = await j.addIdea(db, "owner", { title: "เรื่องสอง", author: "ใครก็ได้" }, NOW + 1);
  assert.deepEqual((await j.writerIdeas(db)).map((i) => i.title), ["เรื่องแรก", "เรื่องสอง"]);
  assert.equal((await j.writerIdeas(db))[1].author, "NORX", "only NORX or แมน as byline");
  const [, first] = await j.listIdeas(db);
  await assert.rejects(j.editIdea(db, a.id, { title: "แก้", revision: "old" }), /เพิ่งถูกแก้/);
  await j.editIdea(db, a.id, { title: "เรื่องแรก (แก้)", revision: first.revision }, NOW + 5);
  await assert.rejects(j.removeIdea(db, a.id, first.revision), /เพิ่งถูกแก้/, "the old revision no longer matches");
  const now1 = (await j.listIdeas(db)).find((x) => x.id === a.id);
  assert.equal(now1.title, "เรื่องแรก (แก้)");
  await j.removeIdea(db, a.id, now1.revision);
  assert.deepEqual((await j.listIdeas(db)).map((x) => x.id), [b.id]);
  await assert.rejects(j.removeIdea(db, "idea-nope", "x"), /ไม่พบ/);
  const r = j.readArticle({ ...(({ kind, ...x }) => x)(cold()), ideaId: "not an id" }, "2027-01-01");
  assert.equal(r.article.ideaId, undefined, "a bad idea id is dropped, not stored");
});

test("ideas: an old waiting idea stays in the feed and the owner list past 200 newer ones (Codex #124 P2)", async () => {
  const { db, s } = fresh();
  const old = await j.addIdea(db, "owner", { title: "ไอเดียเก่าที่ยังรอ" }, NOW);
  for (let n = 1; n <= 205; n++) {
    const x = await j.addIdea(db, "owner", { title: "ไอเดียใหม่ " + n }, NOW + n * 1000);
    // written straight in: the intake holds new drafts past 20 waiting, which is not what this test is about
    s.prepare("INSERT INTO journal_articles (id,slug,status,article,received_at,updated_at) VALUES (?,?,?,?,?,?)").run("art-" + n, "art-" + n, "published", JSON.stringify({ title: "t" + n, ideaId: x.id }), "2027-01-01T01:00:00Z", "2027-01-01T01:00:00Z");
  }
  assert.deepEqual((await j.writerIdeas(db)).map((i) => i.id), [old.id], "the writer still gets it");
  assert.ok((await j.listIdeas(db)).some((i) => i.id === old.id && i.state === "waiting"), "the owner still sees it");
});

test("ideas: edit and remove refuse when an article names the idea between the check and the write (Codex #124 P2)", async () => {
  const { db, s } = fresh();
  const a = await j.addIdea(db, "owner", { title: "เรื่องที่จะถูกเขียน" }, NOW);
  const rev = (await j.listIdeas(db))[0].revision;
  // an article arrives right after the check: simulate by slipping it in when the UPDATE / DELETE is prepared
  const slip = (db0, id) => ({ prepare: (sql) => { if (/^\s*(UPDATE|DELETE FROM) journal_ideas/i.test(sql)) s.prepare("INSERT INTO journal_articles (id,slug,status,article,received_at,updated_at) VALUES (?,?,?,?,?,?)").run("x-" + sql.slice(0, 6), "x-" + sql.slice(0, 6), "draft", JSON.stringify({ title: "t", ideaId: id }), "2027-01-01T01:00:00Z", "2027-01-01T01:00:00Z"); return db0.prepare(sql); }, batch: (l) => db0.batch(l) });
  await assert.rejects(j.editIdea(slip(db, a.id), a.id, { title: "แก้ทีหลัง", revision: rev }), /เขียนเรื่องนี้แล้ว/);
  assert.equal((await j.listIdeas(db))[0].title, "เรื่องที่จะถูกเขียน", "not changed");
  const b = await j.addIdea(db, "owner", { title: "อีกเรื่อง" }, NOW + 10);
  const revB = (await j.listIdeas(db)).find((i) => i.id === b.id).revision;
  await assert.rejects(j.removeIdea(slip(db, b.id), b.id, revB), /เขียนเรื่องนี้แล้ว/);
  assert.ok((await j.listIdeas(db)).some((i) => i.id === b.id), "not removed");
});

test("ideas routes: owner only through the worker, same-origin writes, the page is served", async () => {
  const E = await setup(); const s = eventsDb(); E.env.EVENTS_DB = d1(s); const env = E.env;
  const add = await call(worker, env, E.ctx, "/api/admin/journal/ideas", { method: "POST", body: { title: "เส้นทางดอยช้างมูบ", kind: "routes", author: "แมน" } });
  assert.equal(add.status, 200, await add.clone().text());
  const { id } = await add.json();
  const cross = await call(worker, env, E.ctx, "/api/admin/journal/ideas", { method: "POST", headers: { Origin: "https://evil.example" }, body: { title: "x x x" } });
  assert.equal(cross.status, 403);
  const list = (await (await call(worker, env, E.ctx, "/api/admin/journal/ideas")).json()).ideas;
  assert.equal(list.length, 1); assert.equal(list[0].state, "waiting");
  const bad = await call(worker, env, E.ctx, "/api/admin/journal/ideas", { method: "POST", body: { title: "x" } });
  assert.equal(bad.status, 400);
  const ed = await call(worker, env, E.ctx, "/api/admin/journal/ideas/" + id, { method: "POST", body: { title: "เส้นทางดอยช้างมูบ หน้าหนาว", revision: list[0].revision } });
  assert.equal(ed.status, 200, await ed.clone().text());
  const rev2 = (await (await call(worker, env, E.ctx, "/api/admin/journal/ideas")).json()).ideas[0].revision;
  const rm = await call(worker, env, E.ctx, "/api/admin/journal/ideas/" + id + "/remove", { method: "POST", body: { revision: rev2 } });
  assert.equal(rm.status, 200);
  const page = await call(worker, env, E.ctx, "/admin/inbox/ideas/");
  assert.equal(page.status, 200); const html = await page.text();
  assert.match(html, /ไอเดียบทความ/); assert.doesNotMatch(html, /จัด/);
});

// ---- the owner's cover editor (1 Jan 2027, mockup "ผ่าน" 11:09) ----
const ID = "running-cold-wind-wet-weather";
const PHOTO = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 8, 7, 0xff, 0xd9]);
const drafted = async (o = {}) => { const f = fresh(), media = bucket(); await intake.runIntake(f.db, batch([withCover()]), { now: NOW, media, fetchImpl: commons() }); return { ...f, media, ...o }; };

test("cover editor: a Commons page link gives the File: name; other sites and non-photo files are refused", () => {
  assert.equal(j.commonsFromLink("https://commons.wikimedia.org/wiki/File:Early_morning_run_in_the_fog,_Edinburgh_Gardens_-_Flickr_-_neonluxe.jpg"),
    "File:Early morning run in the fog, Edinburgh Gardens - Flickr - neonluxe.jpg");
  assert.equal(j.commonsFromLink("https://commons.m.wikimedia.org/wiki/File:%E0%B8%94%E0%B8%AD%E0%B8%A2.jpg?uselang=th#x"), "File:ดอย.jpg");
  assert.equal(j.commonsFromLink("File:Runner.jpg"), "File:Runner.jpg");
  for (const bad of ["https://commons.wikimedia.org.evil.example/wiki/File:Runner.jpg", "http://commons.wikimedia.org/wiki/File:Runner.jpg",
    "https://commons.wikimedia.org:8443/wiki/File:Runner.jpg", "https://commons.wikimedia.org/wiki/Category:Running", "https://commons.wikimedia.org/wiki/File:Logo.svg",
    "https://en.wikipedia.org/wiki/File:Runner.jpg", "", null, "x".repeat(700)]) assert.equal(j.commonsFromLink(bad), null, String(bad).slice(0, 60));
});

test("cover editor: checking a Commons link saves nothing and shows the credit and the photo", async () => {
  const { s, db, media } = await drafted(), before = rev(s), files = media.m.size;
  const r = await j.checkCover(db, ID, "https://commons.wikimedia.org/wiki/File:Runner.jpg", { fetchImpl: commons({ author: "ptlimlink", license: "CC BY 3.0", url: "https://creativecommons.org/licenses/by/3.0/" }) });
  assert.equal(r.author, "ptlimlink"); assert.equal(r.license, "CC BY 3.0"); assert.match(r.preview, /^data:image\/jpeg;base64,/);
  assert.equal(rev(s), before); assert.equal(media.m.size, files);
  await assert.rejects(j.checkCover(db, ID, "https://commons.wikimedia.org/wiki/File:Runner.jpg", { fetchImpl: commons({ restrict: "trademarked" }) }), /สงวนสิทธิ์/);
  await assert.rejects(j.checkCover(db, ID, "https://example.com/a.jpg", { fetchImpl: commons() }), /commons\.wikimedia\.org/);
  await assert.rejects(j.checkCover(db, "no-such-article", "File:Runner.jpg", { fetchImpl: commons() }), /ไม่พบ/);
});

test("cover editor: a Commons choice replaces the writer's photo, keeps its position, and only on the version the owner saw", async () => {
  const { s, db, media } = await drafted(), oldKey = one(s).cover.key;
  await assert.rejects(j.setCover(db, ID, { source: "commons", link: "File:Other.jpg", revision: "stale" }, { media, fetchImpl: commons() }), /เพิ่งถูกแก้/);
  const other = commons({ author: "neonluxe" }), swapped = async (u, o) => (u.startsWith("https://commons") ? other(u, o) : new Response(PHOTO, { headers: { "content-type": "image/jpeg" } }));
  const r = await j.setCover(db, ID, { source: "commons", link: "https://commons.wikimedia.org/wiki/File:Runner.jpg", alt: "นักวิ่งในหมอก", focus: "top", revision: rev(s) }, { media, fetchImpl: swapped, now: NOW + 5000 });
  const c = one(s).cover;
  assert.equal(c.by, "owner"); assert.equal(c.source, "commons"); assert.equal(c.focus, "top"); assert.equal(c.alt, "นักวิ่งในหมอก"); assert.equal(c.author, "neonluxe");
  assert.notEqual(c.key, oldKey); assert.equal(media.m.has(oldKey), false, "the writer's file is removed"); assert.equal(media.m.has(c.key), true);
  assert.equal(r.revision, rev(s)); assert.equal(r.cover.focus, "top"); assert.equal(one(s).status, "draft");
  await assert.rejects(j.setCover(db, ID, { source: "commons", link: "File:Runner.jpg", revision: rev(s) }, { media, fetchImpl: commons({ license: "All rights reserved", url: "" }) }), /สงวนสิทธิ์/);
  assert.equal(one(s).cover.key, c.key, "a refused photo changes nothing");
});

test("cover editor: NORX's own photo needs the permission tick; credit defaults to NORX; position and description change without a new file", async () => {
  const { s, db, media } = await drafted();
  await assert.rejects(j.setCover(db, ID, { source: "norx", bytes: PHOTO, mime: "image/jpeg", revision: rev(s) }, { media }), /ติ๊ก/);
  await j.setCover(db, ID, { source: "norx", bytes: PHOTO, mime: "image/jpeg", ok: true, credit: "  ", revision: rev(s) }, { media, now: NOW + 1000 });
  let c = one(s).cover;
  assert.equal(c.source, "norx"); assert.equal(c.credit, "NORX : Crafting Movement"); assert.equal(c.alt, one(s).a.title); assert.equal(c.focus, "center");
  assert.equal(media.m.size, 1, "only NORX's photo is kept");
  await j.setCover(db, ID, { source: "keep", focus: "bottom", alt: "ทางเดินบนดอย", credit: "เพื่อน NORX", revision: rev(s) }, { media, now: NOW + 2000 });
  c = one(s).cover; assert.equal(c.focus, "bottom"); assert.equal(c.alt, "ทางเดินบนดอย"); assert.equal(c.credit, "เพื่อน NORX"); assert.equal(media.m.size, 1);
  const card = (await j.inboxArticles(db))[0].cover;
  assert.deepEqual([card.ok, card.source, card.focus, card.credit], [true, "norx", "bottom", "เพื่อน NORX"]);
});

test("cover editor: taking the cover off, and the writer's next draft keeps the owner's choice", async () => {
  const { s, db, media } = await drafted();
  await j.setCover(db, ID, { source: "remove", revision: rev(s) }, { media, now: NOW + 1000 });
  assert.equal(one(s).cover.state, "pending"); assert.equal(one(s).cover.by, "owner"); assert.equal(media.m.size, 0);
  assert.equal(await j.coverKey(db, ID), null);
  const revised = withCover({ title: "ตอนวิ่งไม่หนาว แต่พอหยุดแล้วหนาวสั่น (ฉบับแก้)" });
  revised.imageBrief.cover.externalFile.title = "File:Other.jpg";
  await intake.runIntake(db, batch([revised], "w-fix"), { now: NOW + 2000, media, fetchImpl: commons() });
  assert.equal(one(s).a.title, "ตอนวิ่งไม่หนาว แต่พอหยุดแล้วหนาวสั่น (ฉบับแก้)"); assert.equal(one(s).cover.state, "pending", "owner took it off; the writer's new photo does not come back");
});

test("cover editor: an article on the website changes its cover at once and stays on the website", async () => {
  const { s, db, media } = await drafted();
  await j.decide(db, "owner", ID, "publish", null, NOW + 1000, rev(s));
  await j.setCover(db, ID, { source: "norx", bytes: PHOTO, mime: "image/jpeg", ok: true, focus: "top", revision: rev(s) }, { media, now: NOW + 2000 });
  assert.equal(one(s).status, "published"); assert.equal(one(s).cover.source, "norx");
  assert.equal(await j.coverKey(db, ID), one(s).cover.key);
});

test("import preview: the same draft whose cover waits on a passing fault can be imported again (the button is not grey)", async () => {
  const { s, db } = fresh(), media = bucket();
  await intake.runIntake(db, batch([withCover()]), { now: NOW, media, fetchImpl: commons({ fileType: "text/html" }) });
  const dry = await intake.runIntake(db, batch([withCover()], "w-dry"), { now: NOW + 1000, media, fetchImpl: commons(), dryRun: true });
  const r = dry.results.find((x) => x.id === ID);
  assert.equal(r.status, "changed"); assert.equal(r.message, "ลองดึงภาพปกอีกครั้ง"); assert.equal(one(s).cover.state, "pending", "preview writes nothing");
  const f2 = fresh(); await intake.runIntake(f2.db, batch([withCover()]), { now: NOW, media: bucket(), fetchImpl: commons() });
  const same = await intake.runIntake(f2.db, batch([withCover()], "w-dry"), { now: NOW + 1000, media: bucket(), fetchImpl: commons(), dryRun: true });
  assert.equal(same.results.find((x) => x.id === ID).status, "unchanged", "a draft with its cover is still unchanged");
});

test("cover editor routes: same-origin only; upload a NORX photo; check a Commons link; the card shows the new cover", async () => {
  const E = await setup(); const s = eventsDb(); E.env.EVENTS_DB = d1(s); const env = E.env, media = bucket(); env.EVENT_MEDIA = media;
  await intake.runIntake(env.EVENTS_DB, batch([cold()]), { now: NOW });
  const path = "/api/admin/journal/" + ID + "/cover";
  const cross = await call(worker, env, E.ctx, path, { method: "POST", headers: { Origin: "https://evil.example" }, body: { source: "remove", revision: rev(s) } });
  assert.equal(cross.status, 403);
  const send = (u) => worker.fetch(new Request(origin + u, { method: "POST", headers: { "Content-Type": "image/jpeg", Origin: origin }, body: PHOTO }), env, E.ctx);
  const q = new URLSearchParams({ ok: "1", credit: "แมน", alt: "ทางขึ้นดอย", focus: "bottom", revision: rev(s) });
  const up = await send(path + "/photo?" + q);
  assert.equal(up.status, 200, await up.clone().text());
  assert.equal(one(s).cover.credit, "แมน"); assert.equal(one(s).cover.focus, "bottom");
  const img = await call(worker, env, E.ctx, path); assert.equal(img.status, 200);
  const noTick = await send(path + "/photo?" + new URLSearchParams({ revision: rev(s) }));
  assert.equal(noTick.status, 400);
  const real = globalThis.fetch; globalThis.fetch = commons();
  try {
    const chk = await call(worker, env, E.ctx, path + "/check", { method: "POST", body: { link: "https://commons.wikimedia.org/wiki/File:Runner.jpg" } });
    assert.equal(chk.status, 200, await chk.clone().text()); assert.equal((await chk.json()).author, "Sample Photographer");
    const set = await call(worker, env, E.ctx, path, { method: "POST", body: { source: "commons", link: "https://commons.wikimedia.org/wiki/File:Runner.jpg", focus: "center", revision: rev(s) } });
    assert.equal(set.status, 200, await set.clone().text());
  } finally { globalThis.fetch = real; }
  const items = (await (await call(worker, env, E.ctx, "/api/admin/event-manager/inbox")).json()).items.filter((x) => x.type === "article");
  assert.equal(items[0].cover.source, "commons"); assert.equal(media.m.size, 1, "NORX's upload replaced by the Commons photo");
});

test("cover editor: two saves of the same photo on one version: one wins, and the losing save never removes the winner's file (Codex #125 P2)", async () => {
  const { s, db, media } = await drafted(), r = rev(s);
  const go = () => j.setCover(db, ID, { source: "norx", bytes: PHOTO, mime: "image/jpeg", ok: true, revision: r }, { media, now: NOW + 1000 });
  const out = await Promise.allSettled([go(), go()]);
  assert.equal(out.filter((x) => x.status === "fulfilled").length, 1); assert.match(String(out.find((x) => x.status === "rejected").reason), /เพิ่งถูกแก้/);
  const key = one(s).cover.key;
  assert.ok(media.m.has(key), "the saved photo's file is still there"); assert.equal(media.m.size, 1, "no leftover file");
});

// ---- [Claude] 1 Jan 2027 17:43: drag-and-zoom crop and the 1200x630 share picture (แมน "ทำมาเลยไม่ต้องทำภาพจำลอง") ----
const fakeJpeg = (w, h, pad = 64) => new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, ...new Array(pad).fill(0), 0xff, 0xd9]);

test("crop: old top/centre/bottom read as crops; numbers are cleaned; focus follows the crop for older pages", () => {
  assert.deepEqual(j.cropOf(null, "top"), { x: 0.5, y: 0, z: 1 }); assert.deepEqual(j.cropOf(undefined, "bottom"), { x: 0.5, y: 1, z: 1 });
  assert.deepEqual(j.cropOf({ x: 2, y: -1, z: 9 }), { x: 1, y: 0, z: 3 }); assert.deepEqual(j.cropOf({ x: "0.2", y: NaN, z: 0.5 }), { x: 0.5, y: 0.5, z: 1 });
  assert.deepEqual(j.cropOf({ x: 0.12345, y: 0.6789, z: 1.23456 }), { x: 0.123, y: 0.679, z: 1.23 });
  assert.deepEqual(["top", "center", "bottom"], [0.1, 0.5, 0.9].map((y) => j.focusFromCrop({ y })));
  assert.deepEqual(j.cropFromText("0.25,0.7,1.5"), { x: 0.25, y: 0.7, z: 1.5 }); assert.equal(j.cropFromText("a,b,c"), null); assert.equal(j.cropFromText(""), null);
  assert.deepEqual(j.jpegSize(fakeJpeg(1200, 630)), { w: 1200, h: 630 }); assert.equal(j.jpegSize(new Uint8Array([1, 2, 3])), null);
});

test("crop: saved with the cover, shown on the card, and an old cover without crop reads from its focus", async () => {
  const { s, db, media } = await drafted();
  await j.setCover(db, ID, { source: "norx", bytes: PHOTO, mime: "image/jpeg", ok: true, crop: { x: 0.2, y: 0.85, z: 1.6 }, revision: rev(s) }, { media, now: NOW + 1000 });
  let c = one(s).cover; assert.deepEqual(c.crop, { x: 0.2, y: 0.85, z: 1.6 }); assert.equal(c.focus, "bottom", "older pages get the nearest of top/centre/bottom");
  await j.setCover(db, ID, { source: "keep", crop: { x: 0.5, y: 0.1, z: 1 }, revision: rev(s) }, { media, now: NOW + 2000 });
  c = one(s).cover; assert.deepEqual(c.crop, { x: 0.5, y: 0.1, z: 1 }); assert.equal(c.focus, "top");
  const card = (await j.inboxArticles(db))[0].cover; assert.deepEqual(card.crop, { x: 0.5, y: 0.1, z: 1 }); assert.equal(card.share, false);
  // A cover saved before crops existed (focus only) shows the same way.
  s.prepare("UPDATE journal_articles SET cover=? WHERE id=?").run(JSON.stringify({ ...c, crop: undefined, focus: "bottom" }), ID);
  assert.deepEqual((await j.inboxArticles(db))[0].cover.crop, { x: 0.5, y: 1, z: 1 });
});

test("share picture: 1200x630 JPEG only, on the version the owner saw; a new crop or photo drops the old one", async () => {
  const { s, db, media } = await drafted();
  await assert.rejects(j.setCoverShare(db, ID, { bytes: fakeJpeg(1200, 630), revision: "stale" }, { media }), /เพิ่งถูกแก้/);
  await assert.rejects(j.setCoverShare(db, ID, { bytes: fakeJpeg(1280, 720), revision: rev(s) }, { media }), /แชร์ไม่ถูกต้อง/);
  await assert.rejects(j.setCoverShare(db, ID, { bytes: PHOTO, revision: rev(s) }, { media }), /แชร์ไม่ถูกต้อง/);
  const files = media.m.size;
  const r = await j.setCoverShare(db, ID, { bytes: fakeJpeg(1200, 630), revision: rev(s) }, { media, now: NOW + 1000 });
  const k1 = one(s).cover.shareKey; assert.match(k1, /^journal\/[a-z0-9-]+\/share-[0-9a-f]{16}-[0-9a-f]{8}\.jpg$/); assert.ok(media.m.has(k1)); assert.equal(media.m.size, files + 1);
  assert.equal(r.cover.share, true); assert.equal(r.revision, rev(s));
  await j.setCoverShare(db, ID, { bytes: fakeJpeg(1200, 630, 80), revision: rev(s) }, { media, now: NOW + 2000 });
  const k2 = one(s).cover.shareKey; assert.notEqual(k2, k1); assert.equal(media.m.has(k1), false, "the older share picture is removed");
  await j.setCover(db, ID, { source: "keep", crop: { x: 0.3, y: 0.3, z: 1.2 }, revision: rev(s) }, { media, now: NOW + 3000 });
  assert.equal(one(s).cover.shareKey, undefined, "a new crop makes the old share picture wrong"); assert.equal(media.m.has(k2), false);
  await j.setCover(db, ID, { source: "remove", revision: rev(s) }, { media, now: NOW + 4000 });
  await assert.rejects(j.setCoverShare(db, ID, { bytes: fakeJpeg(1200, 630), revision: rev(s) }, { media }), /ยังไม่มีภาพปก/);
});

test("share route: same-origin JPEG through the worker; the NORX upload takes its crop from the link", async () => {
  const E = await setup(); const s = eventsDb(); E.env.EVENTS_DB = d1(s); const env = E.env, media = bucket(); env.EVENT_MEDIA = media;
  await intake.runIntake(env.EVENTS_DB, batch([cold()]), { now: NOW });
  const path = "/api/admin/journal/" + ID + "/cover";
  const send = (u, body, type = "image/jpeg", o = origin) => worker.fetch(new Request(origin + u, { method: "POST", headers: { "Content-Type": type, Origin: o }, body }), env, E.ctx);
  const up = await send(path + "/photo?" + new URLSearchParams({ ok: "1", crop: "0.1,0.9,2", revision: rev(s) }), PHOTO);
  assert.equal(up.status, 200, await up.clone().text()); assert.deepEqual(one(s).cover.crop, { x: 0.1, y: 0.9, z: 2 });
  const rv = (await up.json()).revision;
  assert.equal((await send(path + "/share?revision=" + rv, fakeJpeg(1200, 630), "image/jpeg", "https://evil.example")).status, 403);
  assert.equal((await send(path + "/share?revision=" + rv, fakeJpeg(1200, 630), "image/png")).status, 400);
  const ok = await send(path + "/share?revision=" + rv, fakeJpeg(1200, 630));
  assert.equal(ok.status, 200, await ok.clone().text()); assert.ok(one(s).cover.shareKey);
  const items = (await (await call(worker, env, E.ctx, "/api/admin/event-manager/inbox")).json()).items.filter((x) => x.type === "article");
  assert.equal(items[0].cover.share, true);
});

// ---- [Claude] 1 Jan 2027: the owner edits the article text himself (แมน "เริ่มทำ" 16:58) ----
const fieldsOf = (a, o = {}) => ({ title: a.title, teaser: a.teaser, summary: a.summary || "", sections: a.sections, takeaways: a.takeaways, norxNote: a.norxNote, sources: a.sources, ...o });

test("edit: the owner's words go in, the writer's text waits beside them; giving a field back clears it", async () => {
  const { s, db } = fresh();
  await intake.runIntake(db, batch([cold()]), { now: NOW });
  const a0 = one(s).a;
  const r = await j.editArticle(db, "running-cold-wind-wet-weather", { revision: rev(s), fields: fieldsOf(a0, { title: "  หยุดวิ่งแล้วหนาวสั่น  ", norxNote: "พกเสื้อแห้งไว้ **เสมอ**" }) }, { now: NOW + 1000, actor: "o" });
  const a1 = one(s).a;
  assert.equal(a1.title, "หยุดวิ่งแล้วหนาวสั่น"); assert.equal(a1.norxNote, "พกเสื้อแห้งไว้ เสมอ", "cleaned like the writer's text");
  assert.deepEqual(Object.keys(a1.writerVersion).sort(), ["norxNote", "title"]);
  assert.equal(a1.writerVersion.title, a0.title); assert.equal(one(s).status, "draft", "still a draft");
  assert.equal(r.card.article.title, "หยุดวิ่งแล้วหนาวสั่น"); assert.equal(r.revision, rev(s));
  assert.equal(j.writerView(a1).title, a0.title); assert.equal(j.writerView(a1).writerVersion, undefined);
  // same writer draft again: unchanged, the owner's words stay
  assert.equal((await intake.runIntake(db, batch([cold()], "w-2"), { now: NOW + 2000 })).results[0].status, "unchanged");
  assert.equal(one(s).a.title, "หยุดวิ่งแล้วหนาวสั่น");
  // give the title back: it leaves writerVersion
  await j.editArticle(db, "running-cold-wind-wet-weather", { revision: rev(s), fields: fieldsOf(one(s).a, { title: a0.title }) }, { now: NOW + 3000 });
  assert.deepEqual(Object.keys(one(s).a.writerVersion), ["norxNote"]);
  // nothing changed: nothing written
  const before = rev(s);
  const same = await j.editArticle(db, "running-cold-wind-wet-weather", { revision: before, fields: fieldsOf(one(s).a) }, { now: NOW + 4000 });
  assert.equal(same.unchanged, true); assert.equal(rev(s), before);
});

test("edit: a newer writer draft keeps the owner's fields, updates the rest, and says which of his fields the writer changed", async () => {
  const { s, db } = fresh();
  await intake.runIntake(db, batch([cold()]), { now: NOW });
  await j.editArticle(db, "running-cold-wind-wet-weather", { revision: rev(s), fields: fieldsOf(one(s).a, { title: "ชื่อของแมน", teaser: "โปรยของแมน" }) }, { now: NOW + 1000 });
  await j.decide(db, "o", "running-cold-wind-wet-weather", "return", "เพิ่มเรื่องถุงมือ", NOW + 2000, rev(s));
  const out = await intake.runIntake(db, batch([cold({ title: "ชื่อใหม่ของนักเขียน", summary: "ย่อหน้าใหม่", teaser: "โปรยของแมน" })], "w-2"), { now: NOW + 3000 });
  assert.equal(out.results[0].status, "changed");
  const a = one(s).a;
  assert.equal(a.title, "ชื่อของแมน", "owner title kept"); assert.equal(a.summary, "ย่อหน้าใหม่", "writer's other changes go in");
  assert.equal(a.writerVersion.title, "ชื่อใหม่ของนักเขียน"); assert.equal(a.writerVersion.teaser, undefined, "writer now says what the owner wrote");
  assert.deepEqual(a.writerChangedOwned, ["title"]); assert.equal(one(s).status, "draft");
  // the owner takes the writer's title: writerVersion empties, the banner list clears
  await j.editArticle(db, "running-cold-wind-wet-weather", { revision: rev(s), fields: fieldsOf(a, { title: "ชื่อใหม่ของนักเขียน" }) }, { now: NOW + 4000 });
  const b = one(s).a; assert.equal(b.writerVersion, undefined); assert.equal(b.writerChangedOwned, undefined); assert.equal(b.ownerEditedAt, undefined);
});

test("edit: a published article changes on the website at once; a later writer draft is still held; checks match the writer's rules", async () => {
  const { s, db } = fresh();
  await intake.runIntake(db, batch([cold()]), { now: NOW });
  await j.decide(db, "o", "running-cold-wind-wet-weather", "publish", null, NOW + 1000, rev(s));
  const a0 = one(s).a;
  const r = await j.editArticle(db, "running-cold-wind-wet-weather", { revision: rev(s), fields: fieldsOf(a0, { sections: [...a0.sections.slice(1), a0.sections[0]] }) }, { now: NOW + 2000 });
  assert.equal(r.live, true); assert.equal(one(s).status, "published"); assert.equal(one(s).a.sections[3].heading, a0.sections[0].heading);
  assert.equal(one(s).published_at, new Date(NOW + 1000).toISOString(), "first publish date kept");
  assert.equal((await intake.runIntake(db, batch([cold()], "w-2"), { now: NOW + 3000 })).results[0].status, "unchanged", "the writer's same text is not news");
  assert.equal((await intake.runIntake(db, batch([cold({ norxNote: "ใหม่" })], "w-3"), { now: NOW + 3000 })).results[0].status, "held");
  const bad = [
    [{ title: "  " }, /หัวเรื่อง/], [{ takeaways: ["a", "b"] }, /สรุปสั้น/], [{ sections: [{ heading: "h", body: "" }] }, /หัวข้อในบทความ/],
    [{ sources: [{ name: "x", url: "http://example.com" }] }, /แหล่งที่มา/], [{ norxNote: "ก".repeat(2001) }, /NORX Notes/], [{ summary: "ก".repeat(1201) }, /ย่อหน้าเปิด/]];
  for (const [o, re] of bad) await assert.rejects(j.editArticle(db, "running-cold-wind-wet-weather", { revision: rev(s), fields: fieldsOf(one(s).a, o) }), re);
  await assert.rejects(j.editArticle(db, "running-cold-wind-wet-weather", { revision: "old", fields: fieldsOf(one(s).a) }), /เพิ่งถูกแก้/);
  await assert.rejects(j.editArticle(db, "no-such", { revision: "x", fields: {} }), /ไม่พบ/);
  // an empty opening paragraph is allowed; tracking parameters leave the links
  await j.editArticle(db, "running-cold-wind-wet-weather", { revision: rev(s), fields: fieldsOf(one(s).a, { summary: "   ", sources: [{ name: "CDC", url: "https://example.org/a?utm_source=x&y=1" }] }) }, { now: NOW + 5000 });
  assert.equal(one(s).a.summary, null); assert.equal(one(s).a.sources[0].url, "https://example.org/a?y=1");
  await j.decide(db, "o", "running-cold-wind-wet-weather", "hide", null, NOW + 6000, rev(s));
  await j.editArticle(db, "running-cold-wind-wet-weather", { revision: rev(s), fields: fieldsOf(one(s).a, { title: "แก้ตอนซ่อน" }) }, { now: NOW + 7000 });
  assert.equal(one(s).status, "hidden"); assert.equal(one(s).a.title, "แก้ตอนซ่อน");
  await intake.runIntake(db, batch([cold({ id: "gone" })], "w-9"), { now: NOW });
  await j.decide(db, "o", "gone", "reject", null, NOW, rev(s, "gone"));
  await assert.rejects(j.editArticle(db, "gone", { revision: rev(s, "gone"), fields: fieldsOf(one(s, "gone").a) }), /ไม่พบ/, "a rejected article is not edited");
});

test("edit route: owner only, same-origin, through the worker", async () => {
  const E = await setup(); const s = eventsDb(); E.env.EVENTS_DB = d1(s); const env = E.env;
  await intake.runIntake(env.EVENTS_DB, batch([cold()]), { now: NOW });
  const body = { revision: rev(s), fields: fieldsOf(one(s).a, { title: "ผ่านเส้นทางจริง" }) };
  const cross = await call(worker, env, E.ctx, "/api/admin/journal/running-cold-wind-wet-weather/edit", { method: "POST", headers: { Origin: "https://evil.example" }, body });
  assert.equal(cross.status, 403); assert.notEqual(one(s).a.title, "ผ่านเส้นทางจริง");
  const ok = await call(worker, env, E.ctx, "/api/admin/journal/running-cold-wind-wet-weather/edit", { method: "POST", body });
  assert.equal(ok.status, 200, await ok.clone().text()); const j1 = await ok.json();
  assert.equal(j1.card.article.title, "ผ่านเส้นทางจริง"); assert.equal(one(s).a.title, "ผ่านเส้นทางจริง");
  const bad = await call(worker, env, E.ctx, "/api/admin/journal/running-cold-wind-wet-weather/edit", { method: "POST", body: { revision: rev(s), fields: { title: "" } } });
  assert.equal(bad.status, 400);
});

// ---- [Claude] 1 Jan 2027: แมน's own articles have no สรุปสั้น and no NORX Notes; both may be left out ----
test("optional: an article without สรุปสั้น or NORX Notes comes in, and the owner can save one", async () => {
  const bare = (({ kind, takeaways, norxNote, ...a }) => a)(cold());
  const r = j.readArticle(bare, "2027-01-01");
  assert.ok(r.article, "accepted: " + JSON.stringify(r.problems));
  assert.deepEqual(r.article.takeaways, []); assert.equal(r.article.norxNote, "");
  assert.ok(j.readMinutes(r.article) >= 1);
  assert.deepEqual(j.readArticle({ ...bare, takeaways: [], norxNote: "   " }, "2027-01-01").article.takeaways, []);
  const { s, db } = fresh();
  await intake.runIntake(db, batch([cold()]), { now: NOW });
  await j.editArticle(db, "running-cold-wind-wet-weather", { revision: rev(s), fields: fieldsOf(one(s).a, { takeaways: [], norxNote: "  " }) }, { now: NOW + 1000 });
  const a = one(s).a;
  assert.deepEqual(a.takeaways, []); assert.equal(a.norxNote, "");
  assert.deepEqual(Object.keys(a.writerVersion).sort(), ["norxNote", "takeaways"], "the writer's lines wait beside them");
  // an article already stored with none of them (as the owner's own 11) saves again without a change to either
  await j.editArticle(db, "running-cold-wind-wet-weather", { revision: rev(s), fields: fieldsOf(one(s).a, { title: "หยุดวิ่งแล้วหนาวสั่น" }) }, { now: NOW + 2000 });
  assert.deepEqual(one(s).a.takeaways, []); assert.equal(one(s).a.norxNote, "");
  assert.equal(j.readArticle({ ...bare, category: "knowledge" }, "2027-01-01").article.category, "knowledge", "ความรู้เรื่องวิ่ง");
});
