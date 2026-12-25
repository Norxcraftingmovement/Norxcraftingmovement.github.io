// [Claude] Draft preview and post text (แมน, mockup 19 Dec 2026, "ทำเลย" 22 Dec 2026).
// Draft preview: /admin/events/preview/<id>/ only behind the admin sign-in, any status, no form, no share, not for search engines.
// Post text: the share sheet builds a Group post and a short chat message from the facts on the page.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import access from "../src/admin-access-worker.mjs";
import worker from "../src/events-worker.mjs";
import * as cat from "../src/event-catalog.mjs";
import { renderEventPage, shareCard } from "../src/event-page.mjs";
import { postTexts } from "../events/share-card.mjs";

const PROD = "https://norxcraftingmovement.com";
const NOW = Date.parse("2027-01-01T08:00:00+07:00");
function d1(s) {
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), first: async () => s.prepare(sql).get(...a) ?? null, all: async () => ({ results: s.prepare(sql).all(...a) }), run: async () => ({ meta: { changes: s.prepare(sql).run(...a).changes } }) });
  return { prepare: (sql) => st(sql) };
}
function setup() {
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) {
    if (f.startsWith("0007")) continue;
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  }
  return d1(s);
}
const content = (o = {}) => ({ title: "ทดสอบ นัดสมมติ", kind: "trail", date: "2027-01-10", meetTime: "06:00", startTime: "06:30", distanceKm: 12, elevationM: 450,
  place: "จุดนัดสมมติ", area: "เมืองเชียงราย", bringItems: ["water", "food"], type: "practice", ...o });
const hash = async (e) => Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(e))).toString("hex");
const owner = "owner@example.com";
const ctx = (email = owner) => ({ access: { aud: "aud", getIdentity: async () => ({ email }) } });

test("draft page: owner only, any status, no form or share, not indexed", async () => {
  const db = setup();
  const ev = await cat.adminCreate(db, "t", { slug: "draft-run", content: content() }, NOW);
  const env = { EVENTS_DB: db, MEDIA_ADMIN_ENABLED: "1", MEDIA_ACCESS_AUD: "aud", MEDIA_ADMIN_EMAIL_HASH: await hash(owner) };
  const path = "/admin/events/preview/" + ev.id + "/";
  assert.equal((await access.fetch(new Request(PROD + path), env, {})).status, 403);
  assert.equal((await access.fetch(new Request(PROD + path), env, ctx("other@example.com"))).status, 403);
  const r = await access.fetch(new Request(PROD + path), env, ctx());
  assert.equal(r.status, 200);
  assert.match(r.headers.get("Cache-Control"), /no-store/);
  assert.match(r.headers.get("X-Robots-Tag"), /noindex/);
  const html = await r.text();
  assert.match(html, /ร่าง ยังไม่แสดงบนเว็บ/);
  assert.match(html, /href="\/admin\/event-manager\/\?id=\d+"/);
  assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(html, /ทดสอบ นัดสมมติ/);
  for (const gone of ["registration-form", "share-card.mjs", "event-register.mjs", "share-open", 'rel="canonical"']) assert.ok(!html.includes(gone), gone);
  // The public page of the same draft stays hidden.
  const pub = await worker.fetch(new Request(PROD + "/events/draft-run/"), { EVENTS_DB: db, ASSETS: { fetch: async () => new Response("nf", { status: 404 }) } });
  assert.equal(pub.status, 404);
  // Other ids and methods.
  assert.equal((await access.fetch(new Request(PROD + "/admin/events/preview/99999/"), env, ctx())).status, 404);
  assert.equal((await access.fetch(new Request(PROD + path, { method: "POST" }), env, ctx())).status, 405);
  const noSlash = await access.fetch(new Request(PROD + "/admin/events/preview/" + ev.id), env, ctx());
  assert.equal(noSlash.status, 301);
  // Archived says so.
  await cat.adminSetStatus(db, "t", ev.id, { status: "archived" }, NOW);
  assert.match(await (await access.fetch(new Request(PROD + path), env, ctx())).text(), /เก็บเข้าคลังแล้ว/);
});

test("draft page poster comes from the admin picture address", async () => {
  const db = setup();
  const ev = await cat.adminCreate(db, "t", { slug: "draft-poster", content: content() }, NOW);
  await cat.adminSetPoster(db, "t", ev.id, "event-system/draft-poster/poster-x.jpg", NOW);
  const p = await cat.adminPreview(db, ev.id, NOW);
  assert.equal(p.poster, "/api/admin/event-manager/" + ev.id + "/poster");
  assert.equal(p.registration.open, false);
  assert.equal(await cat.adminPreview(db, 0, NOW), null);
});

test("sample draft page only on preview sites", async () => {
  const env = { EVENT_ADMIN_DEMO: "1", ASSETS: { fetch: async () => new Response("nf", { status: 404 }) } };
  const pv = "https://candidate-x-norx-crafting-movement.norx-craftingmovement.workers.dev";
  const r = await worker.fetch(new Request(pv + "/admin/events/preview/demo/"), env);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /ข้อมูลสมมติ/);
  assert.notEqual((await worker.fetch(new Request(PROD + "/admin/events/preview/demo/"), env)).status, 200);
  assert.notEqual((await worker.fetch(new Request(pv + "/admin/events/preview/demo/"), { ...env, EVENT_ADMIN_DEMO: "0" })).status, 200);
});

test("post text: Group post and short chat message from the page facts only", () => {
  const ev = { content: content({ title: "RUN TEST" }), url: "/events/run-test/", slug: "run-test", registration: { open: true } };
  const { group, chat } = postTexts(shareCard(ev));
  assert.equal(group.split("\n")[0], "RUN TEST");
  assert.match(group, /Group Run · Trail/);
  assert.match(group, /จุดนัดพบ จุดนัดสมมติ · เมืองเชียงราย/);
  assert.match(group, /ประมาณ 12 กม\. · ขึ้นเขาสะสม \+450 ม\./);
  assert.match(group, /สิ่งที่ต้องเตรียม เป้น้ำหรือขวดน้ำ · อาหารหรือเจล/);
  assert.match(group, /\n\nลงชื่อเข้าร่วมที่เว็บ NORX\nhttps:\/\/norxcraftingmovement\.com\/events\/run-test\/$/);
  assert.equal(chat.split("\n").length, 3);
  assert.match(chat, /https:\/\/norxcraftingmovement\.com\/events\/run-test\/$/);
  assert.ok(!/ซ้อม/.test(group + chat), "Group Run copy does not say ซ้อม (Brand Voice Final Revision)");
  assert.ok(!/[→←↗↓]/.test(group + chat), "no arrows");
  // Missing facts leave no empty lines in the middle.
  const bare = postTexts(shareCard({ content: { type: "event", title: "X", kind: "road", date: "2027-02-07" }, url: "/events/x/", slug: "x", registration: { open: false } }));
  assert.ok(!/\n\n\n/.test(bare.group));
  assert.equal(bare.group.split("\n\n").length, 2);
});

test("published page still has share and sign-up; draft option is off by default", () => {
  const ev = { content: content(), url: "/events/x/", slug: "x", past: false, startsAt: "2027-01-10T06:30:00+07:00",
    registration: { open: true, full: false, closesAt: "2027-01-10T06:30:00+07:00", spotsLeft: null, signedUp: 0 } };
  const html = renderEventPage(ev);
  for (const kept of ["registration-form", "share-card.mjs", "event-register.mjs", 'rel="canonical"']) assert.ok(html.includes(kept), kept);
  assert.ok(!html.includes("draft-bar"));
});

test("batch 4: no time entered means no made-up closing time on the page", async () => {
  const { renderEventPage } = await import("../src/event-page.mjs");
  const base = { slug: "test-b4", url: "/events/test-b4/", status: "published", startsAt: "2027-01-17T06:00:00+07:00", poster: null, past: false,
    registration: { open: true, full: false, closesAt: "2027-01-17T06:00:00+07:00", spotsLeft: null, signedUp: 0 } };
  const bare = renderEventPage({ ...base, content: { type: "practice", title: "ทดสอบ", kind: "trail", date: "2027-01-17", schedule: [], bringItems: [], nearby: [] } });
  assert.doesNotMatch(bare, /ปิดลงชื่อ 17 ม\.ค\. 2027 06:00/);
  assert.match(bare, /ปิดลงชื่อ 17 ม\.ค\. 2027/);
  const timed = renderEventPage({ ...base, content: { type: "practice", title: "ทดสอบ", kind: "trail", date: "2027-01-17", startTime: "06:00", schedule: [], bringItems: [], nearby: [] } });
  assert.match(timed, /ปิดลงชื่อ 17 ม\.ค\. 2027 06:00 น\./);
});

test("draft page shows the places แมน added (table 0011), not hidden ones, same as the public page", async () => {
  const db = setup();
  const ev = await cat.adminCreate(db, "t", { slug: "draft-guide", content: content({ meetPoint: "19.900000, 99.800000" }) }, NOW);
  const add = (id, name) => db.prepare("INSERT INTO places_added (id,kind,name,point,map_url,note,norx,added_at,added_by) VALUES (?,?,?,?,?,?,?,?,?)")
    .bind(id, "food", name, "19.902000, 99.802000", "https://maps.app.goo.gl/x1", "", 0, "2026-12-25T04:00:00Z", "t").run();
  await add("a-near1", "ร้านสมมติที่เพิ่มเอง");
  await add("a-near2", "ร้านสมมติที่ซ่อนไว้");
  await db.prepare("INSERT INTO place_hidden (place_id, hidden_at, hidden_by) VALUES (?,?,?)").bind("a-near2", "2026-12-25T04:00:00Z", "t").run();
  const env = { EVENTS_DB: db, MEDIA_ADMIN_ENABLED: "1", MEDIA_ACCESS_AUD: "aud", MEDIA_ADMIN_EMAIL_HASH: await hash(owner) };
  const html = await (await access.fetch(new Request(PROD + "/admin/events/preview/" + ev.id + "/"), env, ctx())).text();
  assert.match(html, /ร้านสมมติที่เพิ่มเอง/);
  assert.ok(!html.includes("ร้านสมมติที่ซ่อนไว้"));
});
