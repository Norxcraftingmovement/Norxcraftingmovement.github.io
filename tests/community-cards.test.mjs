// [Claude] Event system round 3: photos, story and links after a meetup, shown as a card on /community/ like the
// hand-written MAE MON MOVEMENT 17K card (แมน "สร้างตามแบบนี้", 22 Dec 2026). All event data here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import * as cat from "../src/event-catalog.mjs";
import { communityCard, renderCommunity, cardDate, cardTitle } from "../src/event-community.mjs";
import { livePageFetch } from "../src/home-next-run.mjs";
import { eventPublicFetch } from "../src/event-public.mjs";

const COMMUNITY = readFileSync(new URL("../community/index.html", import.meta.url), "utf8");
const MADE = Date.parse("2026-11-01T08:00:00+07:00");
const AFTER_RUN = Date.parse("2026-12-20T10:00:00+07:00");
function d1(s) {
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), first: async () => s.prepare(sql).get(...a) ?? null, all: async () => ({ results: s.prepare(sql).all(...a) }), run: async () => ({ meta: { changes: s.prepare(sql).run(...a).changes } }) });
  return { prepare: (sql) => st(sql) };
}
function db() {
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) {
    if (f.startsWith("0007")) continue;
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  }
  return { raw: s, db: d1(s) };
}
const content = (o = {}) => ({ title: "นัดสมมติ ทดสอบ 12K", kind: "trail", date: "2026-12-20", meetTime: "06:00", startTime: "06:30", distanceKm: 12, area: "เมืองเชียงราย", type: "practice", ...o });
async function make(t, slug, o = {}, status = "published") {
  const ev = await cat.adminCreate(t.db, "tester", { slug, content: content(o) }, MADE);
  if (status !== "draft") await cat.adminSetStatus(t.db, "tester", ev.id, { status }, MADE);
  return ev;
}
const pid = (n) => String(n).padStart(32, "a").slice(-32).replace(/[^a-f0-9]/g, "a");
async function withCard(t, slug, o = {}, n = 2) {
  const ev = await make(t, slug, o);
  for (let i = 1; i <= n; i++) await cat.adminAddAfterPhoto(t.db, "tester", ev.id, { id: pid(i), key: "event-system/" + slug + "/after-" + i + ".jpg", w: 1200, h: 1500 }, AFTER_RUN);
  const r = await cat.adminSetAfter(t.db, "tester", ev.id, { story: "เรื่องเล่าสมมติ", tags: "12K, Trail, Group Run", fbUrl: "https://www.facebook.com/share/p/example/", credit: "ช่างภาพสมมติ",
    photos: Array.from({ length: n }, (_, i) => ({ id: pid(i + 1), alt: "รูปสมมติ " + (i + 1) })), shown: true }, AFTER_RUN);
  return r.event;
}

test("adminSetAfter: saves text, order and captions; card needs a story and a photo, and the meetup to have started", async () => {
  const t = db();
  const ev = await make(t, "run-dec-20");
  await assert.rejects(cat.adminSetAfter(t.db, "a", ev.id, { story: "x", shown: true }, AFTER_RUN), /อย่างน้อย 1 รูป/);
  await cat.adminAddAfterPhoto(t.db, "a", ev.id, { id: pid(1), key: "k1", w: 1200, h: 1500 }, AFTER_RUN);
  await cat.adminAddAfterPhoto(t.db, "a", ev.id, { id: pid(2), key: "k2" }, AFTER_RUN);
  await assert.rejects(cat.adminSetAfter(t.db, "a", ev.id, { story: "", shown: true }, AFTER_RUN), /เรื่องเล่า/);
  await assert.rejects(cat.adminSetAfter(t.db, "a", ev.id, { story: "x", shown: true }, Date.parse("2026-12-20T06:29:00+07:00")), /ตั้งแต่วันนัด/);
  const r = await cat.adminSetAfter(t.db, "a", ev.id, { story: "เล่า\nสองบรรทัด", tags: "12K, Trail,, Group Run ", fbUrl: "https://www.facebook.com/share/p/x/", credit: "ทีมสมมติ",
    photos: [{ id: pid(2), alt: "รูปสอง" }, { id: pid(1), alt: "" }], shown: true }, AFTER_RUN);
  const a = r.event.content.after;
  assert.equal(a.story, "เล่า\nสองบรรทัด");
  assert.deepEqual(a.tags, ["12K", "Trail", "Group Run"]);
  assert.deepEqual(a.photos.map((p) => [p.id, p.alt]), [[pid(2), "รูปสอง"], [pid(1), ""]]);
  assert.equal(a.shown, true);
  assert.deepEqual(r.removed, []);
});

test("adminSetAfter: a photo left out is removed and its file key comes back for deletion; bad ids are refused", async () => {
  const t = db();
  const ev = await make(t, "run-dec-20");
  await cat.adminAddAfterPhoto(t.db, "a", ev.id, { id: pid(1), key: "k1" }, AFTER_RUN);
  await cat.adminAddAfterPhoto(t.db, "a", ev.id, { id: pid(2), key: "k2" }, AFTER_RUN);
  const r = await cat.adminSetAfter(t.db, "a", ev.id, { story: "x", photos: [{ id: pid(2), alt: "" }] }, AFTER_RUN);
  assert.deepEqual(r.removed, ["k1"]);
  assert.equal(r.event.content.after.photos.length, 1);
  await assert.rejects(cat.adminSetAfter(t.db, "a", ev.id, { story: "x", photos: [{ id: pid(9), alt: "" }] }, AFTER_RUN), /ไม่ตรงกับที่บันทึกไว้/);
  await assert.rejects(cat.adminSetAfter(t.db, "a", ev.id, { story: "x", photos: [{ id: pid(2) }, { id: pid(2) }] }, AFTER_RUN), /ไม่ตรงกับที่บันทึกไว้/);
  await assert.rejects(cat.adminSetAfter(t.db, "a", ev.id, { fbUrl: "http://www.facebook.com/x" }, AFTER_RUN), /https/);
  await assert.rejects(cat.adminSetAfter(t.db, "a", ev.id, { tags: "1,2,3,4,5,6,7" }, AFTER_RUN), /6 ป้าย/);
});

test("adminAddAfterPhoto: at most 10 photos; another club's run has no card", async () => {
  const t = db();
  const ev = await make(t, "run-dec-20");
  await assert.rejects(cat.adminAddAfterPhoto(t.db, "a", ev.id, { id: "not-hex", key: "k" }, AFTER_RUN), /รูปไม่ถูกต้อง/);
  for (let i = 1; i <= cat.AFTER_MAX_PHOTOS; i++) await cat.adminAddAfterPhoto(t.db, "a", ev.id, { id: pid(i), key: "k" + i }, AFTER_RUN);
  await assert.rejects(cat.adminAddAfterPhoto(t.db, "a", ev.id, { id: pid(11), key: "k11" }, AFTER_RUN), /ไม่เกิน 10 รูป/);
  t.raw.prepare("UPDATE events SET content=json_set(content,'$.type','other') WHERE id=?").run(ev.id);
  await assert.rejects(cat.adminSetAfter(t.db, "a", ev.id, { story: "x" }, AFTER_RUN), /นัดของคลับ/);
});

test("saving the main form keeps the after-meetup section", async () => {
  const t = db();
  const ev = await withCard(t, "run-dec-20");
  const up = await cat.adminUpdate(t.db, "a", ev.id, { content: content({ title: "ชื่อใหม่" }) }, AFTER_RUN);
  assert.equal(up.content.title, "ชื่อใหม่");
  assert.equal(up.content.after.story, "เรื่องเล่าสมมติ");
  assert.equal(up.content.after.photos.length, 2);
});

test("public event data never carries the after-meetup section (photo file keys stay private)", async () => {
  const t = db();
  await withCard(t, "run-dec-20");
  const one = await cat.publicGet(t.db, "run-dec-20", AFTER_RUN);
  assert.ok(!("after" in one.content));
  const res = await eventPublicFetch(new Request("https://example.workers.dev/api/events/e/run-dec-20"), { EVENTS_DB: t.db }, AFTER_RUN);
  assert.ok(!(await res.text()).includes("event-system/"));
});

test("publicCommunity: only switched-on cards of published NORX meetups, newest first", async () => {
  const t = db();
  const now = Date.parse("2026-12-22T08:00:00+07:00");
  await withCard(t, "run-dec-06", { date: "2026-12-06" });
  await withCard(t, "run-dec-20", { date: "2026-12-20" });
  const off = await withCard(t, "run-dec-13", { date: "2026-12-13" });
  await cat.adminSetAfter(t.db, "a", off.id, { story: "x", shown: false }, now);
  const draft = await withCard(t, "run-dec-10", { date: "2026-12-10" });
  await cat.adminSetStatus(t.db, "a", draft.id, { status: "draft" }, now);
  const cards = await cat.publicCommunity(t.db, now);
  assert.deepEqual(cards.map((c) => c.slug), ["run-dec-20", "run-dec-06"]);
  assert.deepEqual(cards[0].photos[0], { url: "/media/events/e/run-dec-20/p/" + pid(1), alt: "รูปสมมติ 1", w: 1200, h: 1500 });
  assert.ok(!JSON.stringify(cards).includes("event-system/"));
});

test("photo route: serves a photo of a card that is on, 404 once the card is off", async () => {
  const t = db();
  const ev = await withCard(t, "run-dec-20");
  const files = new Map([["event-system/run-dec-20/after-1.jpg", "JPEGDATA"]]);
  const MEDIA_BUCKET = { get: async (k) => (files.has(k) ? { body: files.get(k), httpMetadata: { contentType: "image/jpeg" } } : null) };
  const url = "https://example.workers.dev/media/events/e/run-dec-20/p/" + pid(1);
  let res = await eventPublicFetch(new Request(url), { EVENTS_DB: t.db, MEDIA_BUCKET }, AFTER_RUN);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "JPEGDATA");
  await cat.adminSetAfter(t.db, "a", ev.id, { story: "x", shown: false }, AFTER_RUN);
  res = await eventPublicFetch(new Request(url), { EVENTS_DB: t.db, MEDIA_BUCKET }, AFTER_RUN);
  assert.equal(res.status, 404);
});

test("card markup matches the hand-written cards (MAE MON MOVEMENT 17K) and escapes text", () => {
  const html = communityCard({ slug: "run-x", title: "RUN <X> 12K", date: "2026-12-20", area: "เมืองเชียงราย", story: "เส้นทาง <b>ดี</b>\nสนุก", tags: ["12K", "Trail"],
    fbUrl: "https://www.facebook.com/share/p/x/", credit: "ทีม & เพื่อน", photos: [{ url: "/media/events/e/run-x/p/" + pid(1), alt: "", w: 1200, h: 1500 }, { url: "/p2", alt: "รูปสอง", w: null, h: null }] });
  assert.match(html, /^<article class="run" id="run-run-x" data-from="admin"><div class="run-info"><span class="mono">20 <span class="th0">ธ<\/span>\.<span class="th0">ค<\/span>\. 2026 · <span class="th0">เมืองเชียงราย<\/span><\/span><h3>RUN &lt;X&gt; 12K\.<\/h3>/);
  assert.match(html, /<ul class="run-facts"><li>12K<\/li><li>Trail<\/li><\/ul><p>เส้นทาง &lt;b&gt;ดี&lt;\/b&gt;<br>สนุก<\/p>/);
  assert.match(html, /<a class="run-link" href="https:\/\/www\.facebook\.com\/share\/p\/x\/" target="_blank" rel="noopener noreferrer">ดูภาพทั้งหมดบน Facebook<\/a><p class="run-credit">ภาพ: ทีม &amp; เพื่อน<\/p>/);
  assert.match(html, /<div class="run-gallery n2" tabindex="0" role="group" aria-label="ภาพจากงาน RUN &lt;X&gt; 12K">/);
  assert.match(html, /<figure><a class="zoom" href="\/media\/events\/e\/run-x\/p\/a+1" aria-label="ดูภาพเต็ม: ภาพจาก RUN &lt;X&gt; 12K รูปที่ 1"><img src="[^"]+" sizes="\(max-width:660px\) 78vw, 33vw" width="1200" height="1500"/);
  assert.match(html, /aria-label="ดูภาพเต็ม: รูปสอง"><img src="\/p2" sizes="\(max-width:660px\) 78vw, 33vw" alt="รูปสอง"/);
  for (const w of ["→", "←", "↗"]) assert.ok(!html.includes(w), "no arrows in the UI");
});

test("card: empty parts are left out; a non-https album link is dropped", () => {
  const html = communityCard({ slug: "run-y", title: "นัด", date: "2026-12-20", area: "", place: "ดอยปางขอน", story: "เล่า", tags: [], fbUrl: "javascript:alert(1)", credit: "", photos: [{ url: "/p1", alt: "a" }] });
  assert.ok(!html.includes("run-facts") && !html.includes("run-link") && !html.includes("run-credit"));
  assert.match(html, /<span class="th0">ดอยปางขอน<\/span>/);
  assert.equal(cardDate("2027-01-10"), "10 ม.ค. 2027");
  assert.equal(cardTitle("MAE MON 17K."), "MAE MON 17K.");
});

test("renderCommunity: cards go first in RUNS WE HOSTED, hand-written cards stay; none = page unchanged", () => {
  assert.equal(renderCommunity(COMMUNITY, []), COMMUNITY);
  const card = { slug: "run-z", title: "นัดล่าสุด", date: "2026-12-20", area: "เชียงราย", story: "เล่า", tags: [], fbUrl: "", credit: "", photos: [{ url: "/p1", alt: "a" }] };
  const out = renderCommunity(COMMUNITY, [card]);
  const hosted = out.indexOf('<span id="hosted"'), mine = out.indexOf('id="run-run-z"'), first = out.indexOf('<article class="run" id="mae-mon-17k"');
  assert.ok(hosted > 0 && mine > hosted && first > mine, "new card sits between the hosted marker and the first hand-written card");
  assert.equal(out.match(/<article class="run"/g).length, COMMUNITY.match(/<article class="run"/g).length + 1);
  assert.equal(renderCommunity("<p>no marker</p>", [card]), "<p>no marker</p>");
});

test("livePageFetch /community/: writes the cards in; database error or no database = static page", async () => {
  const t = db();
  await withCard(t, "run-dec-20");
  const ASSETS = { fetch: async () => new Response(COMMUNITY, { headers: { "Content-Type": "text/html; charset=utf-8", ETag: '"x"' } }) };
  let res = await livePageFetch(new Request("https://example.workers.dev/community/"), { ASSETS, EVENTS_DB: t.db }, AFTER_RUN);
  let html = await res.text();
  assert.ok(html.includes('id="run-run-dec-20"'));
  assert.equal(res.headers.get("ETag"), null);
  const broken = { prepare: () => { throw new Error("D1 down"); } };
  res = await livePageFetch(new Request("https://example.workers.dev/community/"), { ASSETS, EVENTS_DB: broken }, AFTER_RUN);
  assert.equal(await res.text(), COMMUNITY);
  res = await livePageFetch(new Request("https://example.workers.dev/community/"), { ASSETS }, AFTER_RUN);
  assert.equal(await res.text(), COMMUNITY);
});

test("wrangler: /community/ runs the Worker first so the cards are in the first HTML", () => {
  const w = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  assert.match(w, /"\/community\/"/);
});

test("desktop grid: leftover photos fill the last row (no empty cell); phones keep the swipe row", () => {
  const shape = (n) => (communityCard({ slug: "x", title: "t", date: "2026-12-20", photos: Array.from({ length: n }, (_, i) => ({ url: "/p" + i })) }).match(/<figure( class="\w+")?/g) || [])
    .map((x) => (x.includes("full") ? "F" : x.includes("half") ? "H" : ".")).join("");
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 10].map(shape), [".", "..", "..F", "....", ".....", ".....F", ".....HH", "........", "........HH"]);
  const css = readFileSync(new URL("../community/community.css", import.meta.url), "utf8");
  assert.match(css, /@media \(min-width:661px\)\{\.run-gallery figure\.half\{[^}]+\}\.run-gallery figure\.full\{[^}]+\}\}/);
});
