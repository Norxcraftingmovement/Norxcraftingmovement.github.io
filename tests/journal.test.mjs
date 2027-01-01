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
export const cold = (o = {}) => ({ kind: "article", id: "running-cold-wind-wet-weather", title: "ตอนวิ่งไม่หนาว แต่พอหยุดแล้วทำไมหนาวสั่น",
  teaser: "เตรียมเสื้อผ้าสำหรับวิ่งเช้ามืดและขึ้นดอย โดยคิดถึงลม เหงื่อ และช่วงที่ต้องหยุดพักด้วย",
  summary: "เสื้อที่พอดีตอนกำลังวิ่ง อาจไม่พอเมื่อเราหยุดรอเพื่อนหรืออยู่ที่จุดพัก",
  category: "problems", contentType: "safety",
  sections: [["อย่าดูแค่อุณหภูมิ", "ลมและเสื้อผ้าที่เปียกทำให้ร่างกายสูญเสียความร้อนได้มากขึ้น&#x20;\n\n[image](https://www.google.com/s2/favicons?domain=https://www.cdc.gov&sz=32)\n\nCDC+1"],
    ["แต่งตัวให้ปรับได้ระหว่างทาง", "**Base Layer** เสื้อชั้นในที่ช่วยระบายเหงื่อ"], ["คิดเผื่อช่วงเดินและหยุดพัก", "พกเสื้อแห้งในถุงกันน้ำ"], ["เมื่อไหร่ควรหยุด", "หากหนาวสั่นต่อเนื่อง ให้หยุดและหาที่กำบัง"]],
  takeaways: ["ดูทั้งอุณหภูมิ ลม และฝน", "เลือกเสื้อที่เพิ่มหรือลดชั้นได้", "เตรียมเสื้อแห้งสำหรับช่วงหยุดพัก", "ไม่ฝืนวิ่งเมื่อมีสัญญาณผิดปกติ"],
  sources: [{ name: "CDC — Cold Weather and Travel", url: "https://wwwnc.cdc.gov/travel/page/travel-to-cold-climates?utm_source=chatgpt.com" },
    { name: "NYRR — Cold-Weather Running Tips", url: "https://prod.nyrr.org/guidelines-and-procedures-cold-weather-running?utm_source=chatgpt.com&x=1" }],
  checkedAt: "2026-12-31", reviewTrigger: "เมื่อแนวทางของ CDC เปลี่ยน", norxNote: "ก่อนออกวิ่งเช้ามืด ลองถามตัวเองว่า ถ้าต้องหยุดรอเพื่อนกลางลม เสื้อที่พกไปจะยังพอไหม",
  scope: "บทความความรู้", rightsStatus: "ข้อความเขียนใหม่", publishStatus: "draft", publishedAt: null,
  imageBrief: { cover: { purpose: "ปก", visual: "นักวิ่งสวมเสื้อกันลม", alt: "นักวิ่งสวมเสื้อกันลมระหว่างวิ่งกลางแจ้ง", sourceType: "external", referenceUrl: null, rights: "pending", rightsNote: "รอตรวจ" }, supporting: [] },
  ...o });
const batch = (items, id = "w-0001") => ({ schema: "norx-intake-v1", batchId: id, generatedAt: "2026-12-31T00:00:00Z", items });
const fresh = () => { const s = eventsDb(); return { s, db: d1(s) }; };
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
  assert.deepEqual(bad({ takeaways: ["a", "b"] }), ["สรุปสั้น 3 ถึง 5 ข้อ"]);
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
  await assert.rejects(j.decide(db, "o", "running-cold-wind-wet-weather", "return", "  "), /บอกนักเขียน/);
  await j.decide(db, "o", "running-cold-wind-wet-weather", "return", "ตัดข้อ 2 ให้สั้นลง", NOW);
  assert.equal(one(s).status, "returned");
  assert.equal((await intake.runIntake(db, batch([cold()], "w-2"), { now: NOW })).journal[0].feedback, "ตัดข้อ 2 ให้สั้นลง", "writer sees the note");
  assert.equal((await j.inboxArticles(db)).length, 0, "a returned article is not in the inbox");
  const fix = await intake.runIntake(db, batch([cold({ takeaways: ["ดูทั้งอุณหภูมิ ลม และฝน", "ปรับเสื้อได้", "ไม่ฝืนวิ่ง"] })], "w-3"), { now: NOW + 1000 });
  assert.equal(fix.results[0].status, "changed"); assert.equal(fix.results[0].revision, true);
  assert.equal(one(s).status, "draft"); assert.equal((await j.inboxArticles(db))[0].feedback, "ตัดข้อ 2 ให้สั้นลง");
  await j.decide(db, "o", "running-cold-wind-wet-weather", "publish", null, NOW + 2000);
  const pub = one(s); assert.equal(pub.status, "published"); assert.ok(pub.published_at);
  const live = await intake.runIntake(db, batch([cold({ title: "ชื่อใหม่" })], "w-4"), { now: NOW + 3000 });
  assert.equal(live.results[0].status, "held"); assert.equal(live.results[0].reason, "LIVE"); assert.equal(one(s).a.title, "ตอนวิ่งไม่หนาว แต่พอหยุดแล้วทำไมหนาวสั่น");
  await assert.rejects(j.decide(db, "o", "running-cold-wind-wet-weather", "publish"), /อยู่บนเว็บแล้ว/);
  await j.decide(db, "o", "running-cold-wind-wet-weather", "hide", null, NOW + 4000); assert.equal(one(s).status, "hidden");
  await j.decide(db, "o", "running-cold-wind-wet-weather", "show", null, NOW + 5000);
  assert.equal(one(s).status, "published"); assert.equal(one(s).published_at, pub.published_at, "first publish date kept");
  await intake.runIntake(db, batch([cold({ id: "not-used" })], "w-5"), { now: NOW });
  await j.decide(db, "o", "not-used", "reject", null, NOW);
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
const commons = ({ license = "CC BY-SA 4.0", url = "https://creativecommons.org/licenses/by-sa/4.0/", restrict = "", author = "Sample Photographer", fileType = "image/jpeg" } = {}) => async (u) => {
  if (u.startsWith("https://commons.wikimedia.org/w/api.php")) return new Response(JSON.stringify({ query: { pages: [{ title: "File:Runner.jpg", imageinfo: [{
    mediatype: "BITMAP", mime: "image/jpeg", thumbmime: "image/jpeg", thumburl: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Runner.jpg/1200px-Runner.jpg",
    descriptionurl: "https://commons.wikimedia.org/wiki/File:Runner.jpg",
    extmetadata: { LicenseShortName: { value: license }, LicenseUrl: { value: url }, Artist: { value: "<a href='x'>" + author + "</a>" }, Restrictions: { value: restrict } } }] }] } }), { headers: { "content-type": "application/json" } });
  if (u.startsWith("https://upload.wikimedia.org/")) return new Response(JPEG, { headers: { "content-type": fileType } });
  return new Response("no", { status: 404 });
};
const bucket = () => { const m = new Map(); return { m, put: async (k, v, o) => m.set(k, { v, o }), get: async (k) => (m.has(k) ? { body: m.get(k).v, httpMetadata: m.get(k).o.httpMetadata } : null) }; };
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
  const pub = await call(worker, env, E.ctx, "/api/admin/journal/running-cold-wind-wet-weather/publish", { method: "POST", body: {} });
  assert.equal(pub.status, 200, await pub.clone().text()); assert.equal((await pub.json()).status, "published");
  const list = await (await call(worker, env, E.ctx, "/api/admin/journal")).json();
  assert.equal(list.articles[0].status, "published");
  const none = await call(worker, env, E.ctx, "/api/admin/journal/running-cold-wind-wet-weather/cover");
  assert.equal(none.status, 404);
  const ret = await call(worker, env, E.ctx, "/api/admin/journal/running-cold-wind-wet-weather/return", { method: "POST", body: { note: "x" } });
  assert.equal(ret.status, 400, "a published article cannot be sent back");
});
