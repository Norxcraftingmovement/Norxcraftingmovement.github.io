// Link picture and words of a meetup page (แมน, 25 Dec 2026: "ระบบทำรูปให้เอง"). Made-up meetups only.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "../src/events-worker.mjs";
import * as cat from "../src/event-catalog.mjs";
import { shareAdminFetch, shareKey, MAX_BYTES } from "../src/event-share-image.mjs";
import { metaDesc, ogCard, renderEventPage } from "../src/event-page.mjs";
import { refresh, shareVersion } from "../events/share-og.mjs";

const PROD = "https://norxcraftingmovement.com";
const MADE = Date.parse("2027-01-01T08:00:00+07:00");
function d1(s) {
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), first: async () => s.prepare(sql).get(...a) ?? null, all: async () => ({ results: s.prepare(sql).all(...a) }), run: async () => ({ meta: { changes: s.prepare(sql).run(...a).changes } }) });
  return { prepare: (sql) => st(sql) };
}
function bucket() {
  const m = new Map();
  return { m,
    head: async (k) => (m.has(k) ? { size: m.get(k).body.length, customMetadata: m.get(k).meta } : null),
    get: async (k) => (m.has(k) ? { body: m.get(k).body, size: m.get(k).body.length, customMetadata: m.get(k).meta, httpMetadata: { contentType: "image/jpeg" } } : null),
    put: async (k, body, o) => { m.set(k, { body, meta: o.customMetadata }); } };
}
function setup() {
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) {
    if (f.startsWith("0007")) continue;
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  }
  return { EVENTS_DB: d1(s), EVENTS_REGISTRATION_OPEN: "0", MEDIA_BUCKET: bucket(), ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } };
}
const content = (o = {}) => ({ title: "ทดสอบ นัดซ้อมสมมติ", subtitle: "อาทิตย์นี้ชวนไปซ้อม", kind: "trail", date: "2027-01-10", meetTime: "06:00", startTime: "06:30",
  distanceKm: 12, elevationM: 450, place: "จุดนัดสมมติ", area: "เมืองเชียงราย", type: "practice", ...o });
async function make(db, o = {}, status = "published") {
  const ev = await cat.adminCreate(db, "tester", { slug: o.slug || "test-run", content: content(o), capacity: null }, MADE);
  if (status !== "draft") await cat.adminSetStatus(db, "tester", ev.id, { status, registrationOpen: status === "published" }, MADE);
  return ev;
}
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const V = "a".repeat(64);
// The version of the facts the picture is drawn from, as the page gives it (Luna review round 2).
const revOf = async (env, slug) => { const row = await env.EVENTS_DB.prepare("SELECT content,poster_key FROM events WHERE slug=?1").bind(slug).first(); return row ? cat.shareRev(row) : "zz"; };
const put = async (env, slug, body = JPEG, h = {}) => shareAdminFetch(new Request(PROD + "/admin/events/share-image/" + slug, { method: "PUT", body,
  headers: { Origin: PROD, "Content-Type": "image/jpeg", "X-Share-V": V, "X-Share-Rev": await revOf(env, slug), ...h } }), env);

test("public picture: redirect to the poster until one is saved, then the saved one with its version", async () => {
  const env = setup(); const ev = await make(env.EVENTS_DB, { slug: "test-run" });
  let r = await worker.fetch(new Request(PROD + "/media/events/e/test-run/share"), env);
  assert.equal(r.status, 404, "no poster and no picture: nothing");
  await cat.adminSetPoster(env.EVENTS_DB, "tester", ev.id, "events/x/poster-1", MADE);
  r = await worker.fetch(new Request(PROD + "/media/events/e/test-run/share"), env);
  assert.equal(r.status, 302); assert.equal(r.headers.get("Location"), "/media/events/e/test-run/poster");
  assert.equal((await put(env, "test-run")).status, 200);
  r = await worker.fetch(new Request(PROD + "/media/events/e/test-run/share", { method: "HEAD" }), env);
  assert.equal(r.status, 200); assert.equal(r.headers.get("X-Share-V"), V); assert.equal(r.headers.get("Content-Type"), "image/jpeg");
  assert.ok(env.MEDIA_BUCKET.m.has(shareKey("test-run")));
});

test("public picture: drafts and archived runs are not shown", async () => {
  const env = setup();
  await make(env.EVENTS_DB, { slug: "draft-run" }, "draft");
  await make(env.EVENTS_DB, { slug: "old-run" }, "archived");
  for (const slug of ["draft-run", "old-run", "no-such-run"]) {
    await put(env, slug);
    const r = await worker.fetch(new Request(PROD + "/media/events/e/" + slug + "/share"), env);
    assert.equal(r.status, 404, slug);
  }
});

// 26 Dec 2026 (แมน "ลิงก์ขึ้นรูปของนัด", layout A): a club run's share link shows its own picture too.
test("public picture: a published club run has one, saved by the owner like a NORX run", async () => {
  const env = setup();
  await make(env.EVENTS_DB, { slug: "club-run", type: "other", sourceUrl: "https://www.facebook.com/x", organizer: "Club" });
  let r = await worker.fetch(new Request(PROD + "/media/events/e/club-run/share"), env);
  assert.equal(r.status, 404, "no poster and no picture yet");
  assert.equal((await put(env, "club-run")).status, 200);
  r = await worker.fetch(new Request(PROD + "/media/events/e/club-run/share", { method: "HEAD" }), env);
  assert.equal(r.status, 200); assert.equal(r.headers.get("X-Share-V"), V);
});

test("owner save: checks origin, type, version, size and JPEG bytes", async () => {
  const env = setup(); await make(env.EVENTS_DB, { slug: "test-run" });
  assert.equal((await put(env, "test-run", JPEG, { Origin: "https://evil.example" })).status, 403);
  assert.equal((await put(env, "test-run", JPEG, { "Content-Type": "image/png" })).status, 400);
  assert.equal((await put(env, "test-run", JPEG, { "X-Share-V": "x" })).status, 400);
  assert.equal((await put(env, "test-run", new Uint8Array([1, 2, 3, 4]))).status, 400);
  assert.equal((await put(env, "test-run", new Uint8Array(MAX_BYTES + 10).fill(0xff))).status, 413);
  assert.equal(env.MEDIA_BUCKET.m.size, 0);
  const g = await shareAdminFetch(new Request(PROD + "/admin/events/share-image/test-run"), env);
  assert.equal((await g.json()).v, null);
  await put(env, "test-run");
  assert.equal((await (await shareAdminFetch(new Request(PROD + "/admin/events/share-image/test-run"), env)).json()).v, V);
  assert.equal((await put(env, "test-run", JPEG, { "X-Share-Rev": "" })).status, 400, "a picture with no facts version is refused");
  assert.equal(await shareAdminFetch(new Request(PROD + "/admin/events/other"), env), null);
});

test("page words: built from facts, no subtitle, past run says it is over", async () => {
  const ev = { slug: "x", url: "/events/x/", content: content(), registration: { open: true }, past: false };
  const open = metaDesc(ev);
  assert.ok(!open.includes("อาทิตย์นี้"), open);
  assert.ok(!open.includes("จัด"));
  assert.equal(open, "Group Run เทรล ประมาณ 12 กม. ขึ้นเขาสะสม +450 ม. · อาทิตย์ 10 มกราคม 2027 นัดพบ 06:00 น. · จุดนัดสมมติ เมืองเชียงราย · ลงชื่อได้ที่หน้านี้");
  const past = metaDesc({ ...ev, past: true, card: { photos: [{ url: "/p/1" }, { url: "/p/2" }] } });
  assert.equal(past, "Past Run · Group Run เทรล ประมาณ 12 กม. ขึ้นเขาสะสม +450 ม. เมื่อวันอาทิตย์ 10 มกราคม 2027 ที่เมืองเชียงราย · ดูรูปจากวันนั้น 2 รูป และเรื่องเล่าจากทีม NORX");
  const fee = metaDesc({ ...ev, content: content({ type: "event", fee: 300 }) });
  assert.ok(fee.startsWith("Event เทรล") && fee.endsWith("ค่าสมัคร 300 บาท สมัครได้ที่หน้านี้"), fee);
  assert.ok(!metaDesc({ ...ev, registration: { open: false } }).includes("ได้ที่หน้านี้"));
});

test("page head: link picture address, page address, card size; draft keeps noindex and no picture", async () => {
  const ev = { slug: "x", url: "/events/x/", content: content(), registration: { open: false, signedUp: 0 }, past: false, poster: "/media/events/e/x/poster", posterKey: "events/1/poster-a" };
  const html = renderEventPage(ev, PROD, []);
  assert.match(html, /<meta property="og:image" content="https:\/\/norxcraftingmovement.com\/media\/events\/e\/x\/share">/);
  assert.match(html, /<meta property="og:url" content="https:\/\/norxcraftingmovement.com\/events\/x\/">/);
  assert.match(html, /twitter:card" content="summary_large_image"/);
  assert.match(html, /id="og-card-data"/); assert.match(html, /src="\/events\/share-og.mjs"/);
  assert.ok(!html.includes("posterKey") && !html.includes("events/1/poster-a"), "the file name stays out of the page");
  const draft = renderEventPage({ ...ev, id: 1, status: "draft" }, PROD, [], null, { draft: true });
  assert.match(draft, /noindex, nofollow/); assert.ok(!draft.includes('property="og:image"'));
  assert.match(draft, /src="\/events\/share-og.mjs"/);
});

test("link picture facts: poster before, first photo after; a new poster file changes the version", async () => {
  const ev = { slug: "x", url: "/events/x/", content: content(), registration: { open: true }, past: false, poster: "/media/events/e/x/poster", posterKey: "k1" };
  const a = ogCard(ev), b = ogCard({ ...ev, posterKey: "k2" });
  assert.equal(a.picture, "/media/events/e/x/poster"); assert.notEqual(a.pic, b.pic);
  assert.notEqual(await shareVersion(a), await shareVersion(b));
  const past = ogCard({ ...ev, past: true, card: { photos: [{ url: "/media/events/e/x/p/abc" }] } });
  assert.equal(past.picture, "/media/events/e/x/p/abc"); assert.equal(past.photos, 1); assert.match(past.label, /^Past Run/);
  assert.equal(ogCard({ ...ev, past: true, card: { photos: [{ url: "/p" }] } }, { draft: true }).past, false);
});

test("browser check: visitors stop at the sign-in, a fresh picture is not drawn again", async () => {
  const d = ogCard({ slug: "x", url: "/events/x/", content: content(), registration: { open: true }, past: false, poster: "", posterKey: null });
  const v = await shareVersion(d), calls = [];
  const fresh = async (u, o = {}) => { calls.push(u); return new Response(null, { status: 200, headers: { "X-Share-V": v } }); };
  assert.equal(await refresh(d, { f: fresh }), "fresh"); assert.equal(calls.length, 1);
  const visitor = async (u) => (u.includes("/admin/") ? Object.assign(new Response(null, { status: 403 })) : new Response(null, { status: 200 }));
  assert.equal(await refresh(d, { f: visitor }), "not-owner");
  const ownerSame = async (u) => (u.includes("/admin/") ? Response.json({ v }) : new Response(null, { status: 302 }));
  assert.equal(await refresh(d, { f: ownerSame }), "fresh");
});

test("review fixes: a picture drawn from a photo that is no longer public is not shown", async () => {
  const env = setup(); const ev = await make(env.EVENTS_DB, { slug: "test-run" });
  await cat.adminSetPoster(env.EVENTS_DB, "tester", ev.id, "events/x/poster-1", MADE);
  assert.equal((await put(env, "test-run", JPEG, { "X-Share-Photo": "0123456789abcdef0123456789abcdef" })).status, 200);
  const r = await worker.fetch(new Request(PROD + "/media/events/e/test-run/share"), env);
  assert.equal(r.status, 302, "photo is not on a shown Community card: back to the poster");
  assert.equal((await put(env, "test-run", JPEG, { "X-Share-Photo": "../x" })).status, 400);
});

test("review fixes: draft preview only fills a missing picture; a picture that fails to load is not saved", async () => {
  const d = ogCard({ slug: "x", url: "/events/x/", content: content(), registration: { open: true }, past: false, poster: "/missing.jpg", posterKey: "k" });
  const puts = [];
  const owner = (cur) => async (u, o = {}) => { if (o.method === "PUT") { puts.push(u); return new Response(null, { status: 200 }); } return u.includes("/admin/") ? Response.json({ v: cur }) : new Response(null, { status: 302 }); };
  assert.equal(await refresh(d, { draft: true, f: owner("b".repeat(64)) }), "kept");
  globalThis.FontFace ??= class { load() { return Promise.reject(new Error("no fonts")); } };
  globalThis.document ??= { fonts: { add() {} } };
  globalThis.Image ??= class { set src(_) { setTimeout(() => this.onerror && this.onerror(), 0); } };
  assert.equal(await refresh(d, { f: owner(null) }), "picture-failed");
  assert.equal(puts.length, 0);
});
