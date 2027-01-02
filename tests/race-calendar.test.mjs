// [Claude] 30 Dec 2026: Race Calendar (แมน approved the mockup). A race is shown only on /events/races/: never in the run
// lists, past runs, sitemap or as its own NORX page; its poster only with the owner's tick. Everything here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import * as cat from "../src/event-catalog.mjs";
import { eventPublicFetch } from "../src/event-public.mjs";
import { shareMediaFetch, shareAdminFetch, shareKey } from "../src/event-share-image.mjs";
import { matchesDistance } from "../events/races/race-filters.mjs";

function d1(s) {
  const stmt = (sql, a = []) => ({ bind: (...b) => stmt(sql, b), first: async () => s.prepare(sql).get(...a) ?? null,
    all: async () => ({ results: s.prepare(sql).all(...a) }), run: async () => ({ success: true, meta: { changes: s.prepare(sql).run(...a).changes } }) });
  return { prepare: (sql) => stmt(sql) };
}
const NOW = Date.parse("2027-01-05T10:00:00+07:00");
function setup() {
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) {
    if (f.startsWith("0007")) continue;
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  }
  const add = (slug, status, content, poster = null) => s.prepare("INSERT INTO events(slug,status,registration_open,starts_at,content,poster_key,created_at,updated_at) VALUES (?,?,0,?,?,?,'t','t')")
    .run(slug, status, content.date + "T06:00:00+07:00", JSON.stringify(content), poster);
  const race = (o) => ({ type: "race", title: "x", raceType: "road", date: "2027-02-07", distances: [21.1, 10.5], registrationUrl: "https://example.com/r", ...o });
  add("race-a", "published", race({ title: "ฮาล์ฟสมมติ", date: "2027-02-07", posterOk: true, posterCredit: "ทีมสมมติ", scout: { candidateId: "secret-id", checkedAt: "2027-01-01T00:00:00Z", evidence: [{ url: "https://example.com/r", sourceType: "official-registration" }] } }), "event-system/race-a/poster-1.jpg");
  add("race-b", "published", race({ title: "เทรลไม่มีอนุญาต", date: "2027-01-20", raceType: "trail", posterOk: false }), "event-system/race-b/poster-1.jpg");
  add("race-two-day", "published", race({ title: "งานสองวัน", date: "2027-01-04", endDate: "2027-01-05" }));
  add("race-over", "published", race({ title: "งานจบแล้ว", date: "2027-01-03" }));
  add("race-draft", "draft", race({ title: "ร่าง" }));
  add("club-run", "published", { type: "other", source: "post", title: "นัดคลับ", organizer: "คลับ", sourceUrl: "https://example.com/p", date: "2027-01-10" });
  add("norx-run", "published", { title: "นัด NORX", kind: "road", date: "2027-01-12", place: "จุดนัด", startTime: "06:00" });
  add("race-past-x", "published", race({ title: "งานผ่านไปนาน", date: "2026-12-01" }));
  const files = new Map([["event-system/race-a/poster-1.jpg", "A"], ["event-system/race-b/poster-1.jpg", "B"]]);
  const env = { EVENTS_DB: d1(s), MEDIA_BUCKET: { get: async (k) => files.has(k) ? { body: files.get(k), httpMetadata: { contentType: "image/jpeg" } } : null },
    ASSETS: { fetch: async (r) => new URL(r.url).pathname === "/events/races/" ? new Response("races page") : new Response("not found", { status: 404 }) } };
  return { env };
}
// null = not an event route: the worker then serves the static file, as here.
const get = async (env, path) => { const q = new Request("https://norxcraftingmovement.com" + path); return (await eventPublicFetch(q, env, NOW)) || env.ASSETS.fetch(q); };

test("race list: published, not over, soonest first; two-day race stays until its last day; poster only with the OK", async () => {
  const { env } = setup();
  const r = await get(env, "/api/events/races"); assert.equal(r.status, 200);
  const { races } = await r.json();
  assert.deepEqual(races.map((x) => x.slug), ["race-two-day", "race-b", "race-a"]);
  const a = races.find((x) => x.slug === "race-a"), b = races.find((x) => x.slug === "race-b");
  assert.equal(a.poster, "/media/events/e/race-a/poster"); assert.equal(a.posterCredit, "ทีมสมมติ");
  assert.equal(b.poster, null, "no poster without the owner's tick"); assert.equal(b.posterCredit, "");
  assert.equal(a.checkedAt, "2027-01-01T00:00:00Z");
  assert.doesNotMatch(JSON.stringify(races), /secret-id|candidateId|scout/, "Scout notes stay private");
});
test("races stay out of the run lists, past runs and sitemap, and have no NORX page", async () => {
  const { env } = setup();
  const list = await cat.publicList(env.EVENTS_DB, NOW);
  assert.deepEqual(list.map((x) => x.slug).sort(), ["club-run", "norx-run"]);
  assert.ok(!(await cat.publicPast(env.EVENTS_DB, NOW)).some((x) => x.slug.startsWith("race")));
  assert.ok(!(await cat.publicSitemap(env.EVENTS_DB)).some((x) => x.slug.startsWith("race")));
  const page = await get(env, "/events/race-a/");
  assert.equal(page.status, 404, "a race has no NORX page");
  assert.equal(await (await get(env, "/events/races/")).text(), "races page");
});
test("poster file: served for a race with the OK, refused without it, cover never", async () => {
  const { env } = setup();
  let r = await get(env, "/media/events/e/race-a/poster"); assert.equal(r.status, 200); assert.equal(await r.text(), "A");
  r = await get(env, "/media/events/e/race-b/poster"); assert.equal(r.status, 404);
  r = await get(env, "/media/events/e/race-a/cover"); assert.equal(r.status, 404);
});
test("no database answers 503, not an empty calendar", async () => {
  const r = await eventPublicFetch(new Request("https://norxcraftingmovement.com/api/events/races"), {}, NOW);
  assert.equal(r.status, 503);
  const bad = { EVENTS_DB: { prepare: () => { throw new Error("no table"); } } };
  assert.equal((await eventPublicFetch(new Request("https://norxcraftingmovement.com/api/events/races"), bad, NOW)).status, 503);
});
test("races is a reserved page name", () => { assert.ok(cat.RESERVED_SLUGS.has("races")); });
test("sample races only on a preview, never on the real site", async () => {
  const { env } = setup();
  const prev = await eventPublicFetch(new Request("https://claude-race-calendar-web-norx-crafting-movement.norx-craftingmovement.workers.dev/api/events/races?demo=races"), env, NOW);
  assert.ok((await prev.json()).races.every((r) => r.title.includes("ตัวอย่าง")));
  const real = await eventPublicFetch(new Request("https://norxcraftingmovement.com/api/events/races?demo=races"), env, NOW);
  assert.deepEqual((await real.json()).races.map((r) => r.slug), ["race-two-day", "race-b", "race-a"]);
});

test("review P1: no picture of a race goes out without the owner's tick, on any public path", async () => {
  const { env } = setup();
  env.MEDIA_BUCKET.head = env.MEDIA_BUCKET.get;
  // A saved link picture for a race (should never exist; if one did, it is not served).
  const files = new Map([[shareKey("race-b"), "S"], [shareKey("race-a"), "S"]]);
  const get0 = env.MEDIA_BUCKET.get; env.MEDIA_BUCKET.get = async (k) => files.has(k) ? { body: files.get(k), size: 1, customMetadata: { v: "x" } } : get0(k); env.MEDIA_BUCKET.head = env.MEDIA_BUCKET.get;
  for (const slug of ["race-a", "race-b"]) {
    const r = await shareMediaFetch(new Request("https://norxcraftingmovement.com/media/events/e/" + slug + "/share"), env);
    assert.equal(r.status, 404, slug + ": no link picture for a race");
    const one = await get(env, "/api/events/e/" + slug);
    assert.equal(one.status, 404, slug + ": a race is not readable as a NORX event");
  }
  assert.equal((await get(env, "/media/events/e/race-b/poster")).status, 404, "poster without the tick");
  const { races } = await (await get(env, "/api/events/races")).json();
  assert.equal(races.find((x) => x.slug === "race-b").poster, null);
  // The owner's link-picture save refuses races too.
  const put = await shareAdminFetch(new Request("https://norxcraftingmovement.com/admin/events/share-image/race-a", { method: "PUT",
    headers: { Origin: "https://norxcraftingmovement.com", "X-Share-V": "a".repeat(64), "X-Share-Rev": "aa", "Content-Type": "image/jpeg" }, body: new Uint8Array([0xff, 0xd8, 0xff, 0]) }), { ...env, MEDIA_BUCKET: { ...env.MEDIA_BUCKET, put: async () => { throw new Error("must not save"); } } });
  assert.equal(put.status, 404);
});

test("review P2: distance chips match their labels at the edges", () => {
  const t = (d, k) => matchesDistance([d], k);
  for (const d of [3, 5, 9.9, 10]) assert.ok(t(d, "short"), d + " is ไม่เกิน 10K");
  for (const d of [10.1, 10.5, 12]) assert.ok(!t(d, "short"), d + " is not ไม่เกิน 10K");
  for (const d of [21, 21.0975, 21.1]) assert.ok(t(d, "half"), d + " is 21K");
  for (const d of [20, 20.9, 22, 25]) assert.ok(!t(d, "half"), d + " is not 21K");
  for (const d of [42, 42.195, 50, 100]) assert.ok(t(d, "full"), d + " is 42K ขึ้นไป");
  for (const d of [41.9, 40, 30]) assert.ok(!t(d, "full"), d + " is not 42K ขึ้นไป");
  assert.ok(matchesDistance([50, 25, 12], "") && matchesDistance([], ""), "ทุกระยะ shows everything");
  assert.ok(!matchesDistance([], "half") && !matchesDistance(null, "half"));
  assert.ok(matchesDistance([42.195, 21.1, 10, 5], "short") && matchesDistance([42.195, 21.1, 10, 5], "half"), "a race matches when any distance does");
});
