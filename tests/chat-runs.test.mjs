// [Claude] Runs from a group chat, poster thumbnails, the "ส่งนัดวิ่ง" form, and the run page when the database can't be read
// (แมน approved the mockup on 26 Dec 2026, "โอเคเลย"). All event data here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "../src/events-worker.mjs";
import * as cat from "../src/event-catalog.mjs";
import { submitFetch, posterType } from "../src/event-submit.mjs";
import { otherCard, NORX_PAGE } from "../events/event-view.mjs";
import { hs, renderEvents } from "../src/home-next-run.mjs";

const PROD = "https://norxcraftingmovement.com";
const NOW = Date.parse("2027-01-01T08:00:00+07:00");
const EVENTS = readFileSync(new URL("../events/index.html", import.meta.url), "utf8");
function d1(s) {
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), first: async () => s.prepare(sql).get(...a) ?? null, all: async () => ({ results: s.prepare(sql).all(...a) }), run: async () => ({ meta: { changes: s.prepare(sql).run(...a).changes } }) });
  return { prepare: (sql) => st(sql) };
}
function setup(o = {}) {
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) {
    if (f.startsWith("0007")) continue;
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  }
  const put = [];
  const env = { EVENTS_DB: d1(s), REGISTRATION_LIMITER: { limit: async () => ({ success: o.limit !== false }) },
    MEDIA_BUCKET: { put: async (k, b, m) => { put.push({ k, size: b.length, m }); }, get: async () => null },
    ASSETS: { fetch: async () => new Response("not found", { status: 404 }) }, ...o.env };
  return { env, db: env.EVENTS_DB, raw: s, put };
}
const chatRaw = (o = {}) => ({ type: "other", source: "chat", title: "ซ้อมยาวสมมติ", organizer: "กลุ่มวิ่งสมมติ", date: "2027-01-10", startTime: "05:30",
  distanceKm: "16", place: "จุดนัดสมมติ", area: "เทิง", ...o });
const card = (c, poster = null) => ({ slug: "sent-x", url: c.sourceUrl || null, poster, startsAt: "2027-01-10T05:30:00+07:00", showUntil: "2027-01-10T23:59:59+07:00",
  registration: { open: false, full: false, signedUp: 0 }, content: { ...cat.cleanContent(c), checked: "2026-12-26" } });
const JPG = new Uint8Array([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1, 255, 217]);
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...new Array(20).fill(0)]);
const form = (data, poster) => { const f = new FormData(); f.append("data", JSON.stringify(data)); if (poster) f.append("poster", poster); return f; };
const sent = (o = {}) => ({ title: "Sunday Long Run สมมติ", organizer: "กลุ่มวิ่งเช้าสมมติ", date: "2027-01-03", startTime: "05:30", distanceKm: "16", kind: "road",
  place: "จุดนัดสมมติ", area: "เทิง", sourceUrl: "", contact: "LINE: someone-test", agree: true, website: "", ...o });
const post = (env, body, h = {}) => submitFetch(new Request(PROD + "/api/events/submit", { method: "POST", headers: { Origin: PROD, "CF-Connecting-IP": "203.0.113.9", ...h }, body }), env, { now: NOW });

test("catalog: a club run from a group chat needs no post link; a club's post still needs its https link", () => {
  const c = cat.cleanContent(chatRaw());
  assert.equal(c.source, "chat"); assert.equal(c.sourceUrl, "");
  assert.equal(cat.cleanContent(chatRaw({ source: undefined, sourceUrl: "https://www.facebook.com/x/posts/1" })).source, "post", "old runs read as a club post");
  assert.throws(() => cat.cleanContent(chatRaw({ source: "post" })), cat.EventInputError, "a post needs its link");
  assert.throws(() => cat.cleanContent(chatRaw({ source: "chat", sourceUrl: "http://x.test/" })), cat.EventInputError, "a link given must still be https");
});

test("card: a group-chat run says it came through NORX, its button opens the NORX page; no จัด, no arrows", () => {
  const html = otherCard(card(chatRaw()), hs).html;
  assert.match(html, /ข้อมูลจาก กลุ่มวิ่งสมมติ แจ้งผ่าน NORX · ตรวจล่าสุด 26 ธ\.ค\. 2026/);
  assert.ok(html.includes('href="' + NORX_PAGE + '"') && html.includes(">ทักถามที่เพจ NORX<"));
  assert.doesNotMatch(html, /ดูรายละเอียดจาก|oc-thumb/);
  assert.doesNotMatch(html, /จัด|[→←↗↓]/);
  const club = otherCard(card(chatRaw({ source: "post", sourceUrl: "https://www.facebook.com/x/posts/1" })), hs).html;
  assert.match(club, />ดูรายละเอียดจาก กลุ่มวิ่งสมมติ</); assert.match(club, /ข้อมูลจากโพสต์ของ กลุ่มวิ่งสมมติ/);
});

test("card: a poster shows as a small picture beside the name; tapping it is a button that names the run", () => {
  const html = otherCard(card(chatRaw(), "/media/events/e/sent-x/poster"), hs).html;
  assert.match(html, /<article class="event other has-poster"/);
  assert.match(html, /<div class="oc-head"><div><p class="club">กลุ่มวิ่งสมมติ<\/p><h3[^>]*>ซ้อมยาวสมมติ<\/h3><\/div><button type="button" class="oc-thumb" data-poster="\/media\/events\/e\/sent-x\/poster" aria-label="ดูโปสเตอร์ ซ้อมยาวสมมติ"><img src="\/media\/events\/e\/sent-x\/poster"/);
  assert.doesNotMatch(otherCard(card(chatRaw(), "https://evil.example/x.jpg"), hs).html, /evil\.example/, "only our own poster address");
  const out = renderEvents(EVENTS, [card(chatRaw(), "/media/events/e/sent-x/poster")], NOW, null);
  assert.match(out, /class="oc-thumb"/); assert.match(out, /id="sr-open">ส่งนัดวิ่ง</);
});

test("public views never show who sent a run in, or their contact", async () => {
  const t = setup();
  await cat.publicSubmit(t.db, sent(), NOW);
  const row = t.raw.prepare("SELECT id, content FROM events").get();
  assert.equal(JSON.parse(row.content).submission.contact, "LINE: someone-test");
  await cat.adminSetStatus(t.db, "tester", row.id, { status: "published" }, NOW);
  const list = await cat.publicList(t.db, NOW);
  assert.equal(list.length, 1); assert.ok(!JSON.stringify(list).includes("someone-test")); assert.ok(!("submission" in list[0].content));
  const api = await (await worker.fetch(new Request(PROD + "/api/events/list"), t.env)).text();
  assert.ok(!api.includes("someone-test"), "list API");
  const ev = await cat.adminGet(t.db, row.id);
  const kept = await cat.adminUpdate(t.db, "tester", row.id, { content: { ...ev.content, title: "แก้ชื่อสมมติ" } }, NOW);
  assert.equal(kept.content.submission.contact, "LINE: someone-test", "an admin edit keeps who sent it");
});

test("submit: saves a Community Run draft with the poster; nothing public until it is published", async () => {
  const t = setup();
  const r = await post(t.env, form(sent(), new File([JPG], "p.jpg", { type: "image/jpeg" })));
  assert.equal(r.status, 201);
  const row = t.raw.prepare("SELECT slug, status, content, poster_key, updated_by FROM events").get();
  const c = JSON.parse(row.content);
  assert.equal(row.status, "draft"); assert.equal(c.type, "other"); assert.equal(c.source, "chat"); assert.equal(row.updated_by, "public-form");
  assert.match(row.slug, /^sent-2027-01-03-[a-f0-9]{6}$/);
  assert.equal(t.put.length, 1); assert.match(t.put[0].k, /^event-system\/sent-2027-01-03-[a-f0-9]{6}\/poster-[0-9a-f-]{36}\.jpg$/); assert.equal(row.poster_key, t.put[0].k);
  assert.equal((await cat.publicList(t.db, NOW)).length, 0, "a draft is not on the website");
  const withLink = await post(t.env, form(sent({ sourceUrl: "https://www.facebook.com/x/posts/2" })));
  assert.equal(withLink.status, 201);
  assert.equal(JSON.parse(t.raw.prepare("SELECT content FROM events ORDER BY id DESC").get().content).source, "post", "a link given makes it a club post");
});

test("submit: locks: other origin, preview site, wrong type, rate limit, the hidden field, missing tick or contact, bad picture, past date, full queue", async () => {
  const t = setup();
  assert.equal((await post(t.env, form(sent()), { Origin: "https://evil.example" })).status, 403);
  const preview = await submitFetch(new Request("https://preview.example/api/events/submit", { method: "POST", headers: { Origin: "https://preview.example" }, body: form(sent()) }), t.env, { now: NOW });
  assert.equal((await preview.json()).error, "PREVIEW");
  assert.equal((await post(t.env, JSON.stringify(sent()), { "Content-Type": "application/json" })).status, 415);
  assert.equal((await post(setup({ limit: false }).env, form(sent()))).status, 429);
  assert.equal((await post(t.env, form(sent({ website: "spam" })))).status, 201, "a bot gets a quiet yes");
  assert.equal(t.raw.prepare("SELECT COUNT(*) AS n FROM events").get().n, 0, "and nothing is kept");
  assert.equal((await post(t.env, form(sent({ agree: false })))).status, 400);
  const noContact = await post(t.env, form(sent({ contact: "" })));
  assert.equal(noContact.status, 400); assert.match((await noContact.json()).message, /ติดต่อกลับ/);
  assert.equal((await post(t.env, form(sent(), new File([PNG], "p.jpg", { type: "image/jpeg" })))).status, 400, "file must be the type it says");
  assert.equal((await post(t.env, form(sent({ date: "2026-12-20" })))).status, 400, "a past date");
  assert.equal((await post(t.env, form(sent({ sourceUrl: "http://x.test/" })))).status, 400);
  assert.equal(t.raw.prepare("SELECT COUNT(*) AS n FROM events").get().n, 0);
  for (let i = 0; i < cat.SUBMIT_PENDING_MAX; i++) await cat.publicSubmit(t.db, sent(), NOW);
  const full = await post(t.env, form(sent()));
  assert.equal(full.status, 400); assert.match((await full.json()).message, /รอตรวจเยอะ/);
  assert.equal(posterType(PNG, "image/png"), "png"); assert.equal(posterType(JPG, "image/png"), null);
});

test("submit: Turnstile is checked once both keys are set; GET tells the form the site key only then", async () => {
  const keys = { TURNSTILE_SITE_KEY: "site-key-test", TURNSTILE_SECRET: "secret-test" };
  const t = setup({ env: keys });
  const get = await submitFetch(new Request(PROD + "/api/events/submit"), t.env, { now: NOW });
  assert.deepEqual(await get.json(), { open: true, turnstileSiteKey: "site-key-test" });
  const no = await submitFetch(new Request(PROD + "/api/events/submit"), setup().env, { now: NOW });
  assert.deepEqual(await no.json(), { open: true });
  const fail = await submitFetch(new Request(PROD + "/api/events/submit", { method: "POST", headers: { Origin: PROD, "CF-Connecting-IP": "203.0.113.9" }, body: form(sent({ turnstile: "x".repeat(20) })) }), t.env,
    { now: NOW, fetchImpl: async () => Response.json({ success: false }) });
  assert.equal(fail.status, 403);
  const ok = await submitFetch(new Request(PROD + "/api/events/submit", { method: "POST", headers: { Origin: PROD, "CF-Connecting-IP": "203.0.113.9" }, body: form(sent({ turnstile: "x".repeat(20) })) }), t.env,
    { now: NOW, fetchImpl: async () => Response.json({ success: true }) });
  assert.equal(ok.status, 201);
});

test("run page: a database that can't be read answers 503 with plain words, not the 404 page", async () => {
  const env = { EVENTS_DB: { prepare: () => { throw new Error("D1 is down"); } }, ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } };
  const r = await worker.fetch(new Request(PROD + "/events/some-run/"), env);
  assert.equal(r.status, 503); assert.equal(r.headers.get("Retry-After"), "60");
  const html = await r.text();
  assert.match(html, /เปิดหน้านัดนี้ไม่ได้ชั่วคราว/); assert.match(html, /href="\/events\/"/); assert.doesNotMatch(html, /not found/);
  // Codex QA P3 (26 Dec 2026): no events table and no database binding can't say "no such run" either: 503 with the same headers.
  const none = { EVENTS_DB: { prepare: () => { throw new Error("no such table: events"); } }, ASSETS: env.ASSETS };
  const noBind = { ASSETS: env.ASSETS };
  for (const e of [none, noBind]) {
    const x = await worker.fetch(new Request(PROD + "/events/some-run/"), e);
    assert.equal(x.status, 503); assert.equal(x.headers.get("Retry-After"), "60");
    assert.match(x.headers.get("Cache-Control"), /no-store/); assert.match(await x.text(), /<meta name="robots" content="noindex">/);
  }
  // A database that answers and has no such run: still the normal 404.
  const t = setup();
  assert.equal((await worker.fetch(new Request(PROD + "/events/no-such-run/"), t.env)).status, 404);
});

test("submit: two sends at the same moment can't push the waiting queue past 30 (Codex QA P2)", async () => {
  const t = setup();
  for (let i = 0; i < cat.SUBMIT_PENDING_MAX - 1; i++) await cat.publicSubmit(t.db, sent(), NOW);
  const both = await Promise.allSettled([cat.publicSubmit(t.db, sent(), NOW), cat.publicSubmit(t.db, sent(), NOW)]);
  assert.equal(both.filter((x) => x.status === "fulfilled").length, 1, "only one of the two gets in");
  assert.match(String(both.find((x) => x.status === "rejected").reason.message), /รอตรวจเยอะ/);
  assert.equal(t.raw.prepare("SELECT COUNT(*) AS n FROM events").get().n, cat.SUBMIT_PENDING_MAX);
  // A published or archived sent-in run no longer counts as waiting.
  t.raw.exec("UPDATE events SET status='archived' WHERE id=(SELECT MIN(id) FROM events)");
  await cat.publicSubmit(t.db, sent(), NOW);
  assert.equal(t.raw.prepare("SELECT COUNT(*) AS n FROM events WHERE status='draft'").get().n, cat.SUBMIT_PENDING_MAX);
});

test("submit form: once a run is sent, the form is hidden for real and can't send again until ส่งอีกนัด (Codex QA P1)", () => {
  const css = readFileSync(new URL("../assets/editorial/v9-events.css", import.meta.url), "utf8");
  assert.match(css, /\.sr-form\[hidden\][^{]*\{display:none\}/);
  const js = readFileSync(new URL("../events/submit-run.mjs", import.meta.url), "utf8");
  assert.match(js, /if \(sending \|\| sent\) return;/); assert.match(js, /status === 201\) \{ sent = true;/);
  assert.match(js, /"sr-again"\)\.addEventListener\("click", \(\) => \{ sent = false;/);
});

test("submit form: Turnstile box waits for the check, resets its own widget after each send, test keys only on preview sites", () => {
  const js = readFileSync(new URL("../events/submit-run.mjs", import.meta.url), "utf8");
  assert.match(js, /appearance: "interaction-only"/);
  assert.match(js, /size: \(\$\("sr-form"\) \|\| el\)\.clientWidth >= 300 \? "flexible" : "compact"/, "a 320px phone gets the small box, not a 300px one that sticks out");
  for (const cb of ["callback", "expired-callback", "timeout-callback", "before-interactive-callback", "error-callback"]) assert.ok(js.includes(cb.includes("-") ? `"${cb}"` : `${cb}: (t)`), cb);
  assert.match(js, /s\.onerror = \(\) => \{ botState = "error"; \}/, "a blocked script tells people to reload, not to wait forever");
  assert.match(js, /window\.turnstile\.reset\(botWidget\)/, "reset names its own widget");
  assert.doesNotMatch(js, /window\.turnstile\.reset\(\)/);
  assert.match(js, /if \(siteKey && !botToken && !\(await waitBot\(\)\)\) return err\(BOT_MSG\[botState\] \|\| BOT_MSG\.wait\);/);
  assert.match(js, /\/\\\.workers\\\.dev\$\/\.test\(location\.hostname\) \? BOT_TEST_KEYS/, "test keys only on *.workers.dev");
  assert.doesNotMatch(js, /จัด/);
  const css = readFileSync(new URL("../assets/editorial/v9-events.css", import.meta.url), "utf8");
  assert.match(css, /#sr-bot\{max-width:100%;overflow:hidden\}/);
});

test("submit form: waits for the server's answer on the check, re-checks the form after waiting, new token after a failed send (Codex QA 26 Dec)", () => {
  const js = readFileSync(new URL("../events/submit-run.mjs", import.meta.url), "utf8");
  const send = js.slice(js.indexOf("async function send("), js.indexOf("async function loadConfig("));
  assert.ok(send.indexOf("if (cfgReady) await cfgReady;") > -1 && send.indexOf("if (cfgReady) await cfgReady;") < send.indexOf("waitBot()"), "config first, then the check");
  assert.ok(send.indexOf("const now = checkForm();") > send.indexOf("waitBot()"), "the form is checked again after the waits");
  assert.match(send, /agree: \$\("sr-agree"\)\.checked/); assert.doesNotMatch(send, /agree: true/);
  assert.match(send, /catch \{ resetBot\(\); return err\(/, "a network error gets a fresh token");
});
