// [Claude] Dynamic sitemap (Master Blueprint sequence 5; consistency report item 14). Synthetic data only.
import test from "node:test";
import { ROUTE_SLUGS } from "../src/routes-public.mjs";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import worker from "../src/events-worker.mjs";
import * as cat from "../src/event-catalog.mjs";
import { SITE_PAGES } from "../src/event-sitemap.mjs";

const PROD = "https://norxcraftingmovement.com";
function setup({ core = true } = {}) {
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  if (core) for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) {
    if (f.startsWith("0007")) continue;
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  }
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), first: async () => s.prepare(sql).get(...a) ?? null, all: async () => ({ results: s.prepare(sql).all(...a) }) });
  return { s, db: { prepare: (sql) => st(sql) } };
}
const content = (o = {}) => ({ title: "ทดสอบ นัดสมมติ", kind: "trail", date: "2027-01-10", startTime: "06:00", place: "จุดนัดสมมติ", ...o });
const add = (s, slug, c = content(), status = "published", updated = "2026-12-20T03:00:00Z") =>
  s.prepare("INSERT INTO events(slug,status,registration_open,starts_at,content,created_at,updated_at) VALUES (?,?,0,?,?,?,?)")
    .run(slug, status, cat.startsAt(c), JSON.stringify(c), "2026-12-01T00:00:00Z", updated);
const get = (env, init) => worker.fetch(new Request(PROD + "/sitemap.xml", init), { ASSETS: { fetch: async () => new Response("asset", { status: 404 }) }, ...env });
const locs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

test("sitemap: site pages plus every published NORX meetup page, upcoming and past, with the day it last changed", async () => {
  const { s, db } = setup();
  add(s, "next-run", content({ date: "2027-01-10" }), "published", "2026-12-22T10:00:00Z");
  add(s, "old-run", content({ date: "2026-11-01" }));
  add(s, "move-kids-2026", content({ date: "2026-12-13", type: "event" }));
  add(s, "draft-run", content({ date: "2027-02-07" }), "draft");
  add(s, "club-run", content({ type: "other", date: "2027-01-04", sourceUrl: "https://example.test/club" }));
  const r = await get({ EVENTS_DB: db });
  assert.equal(r.status, 200); assert.match(r.headers.get("Content-Type"), /application\/xml/);
  const xml = await r.text();
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
  const all = locs(xml);
  for (const p of SITE_PAGES) assert.ok(all.includes(PROD + p), p);
  for (const slug of ["next-run", "old-run", "move-kids-2026"]) assert.ok(all.includes(PROD + "/events/" + slug + "/"), slug);
  assert.ok(!xml.includes("draft-run"), "drafts stay out"); assert.ok(!xml.includes("club-run") && !xml.includes("example.test"), "another club's run has no NORX page");
  assert.ok(!/\/cart\/|\/pay\//.test(xml), "cart and payment stay out");
  assert.equal(new Set(all).size, all.length, "no page listed twice");
  assert.match(xml, /<loc>https:\/\/norxcraftingmovement.com\/events\/next-run\/<\/loc><lastmod>2026-12-22<\/lastmod>/);
  assert.equal(xml.indexOf("next-run") < xml.indexOf("old-run"), true, "newest meetup first");
});

test("sitemap: an answering database with no meetup still lists the site pages (200)", async () => {
  const { db } = setup();
  const r = await get({ EVENTS_DB: db });
  assert.equal(r.status, 200); assert.deepEqual(locs(await r.text()), [...SITE_PAGES.map((p) => PROD + p), ...ROUTE_SLUGS.map((s) => PROD + "/routes/" + s + "/")]); // every route shows while no owner row hides one
});

test("sitemap: no binding, no table or a read error answers 503 with Retry-After, never a list without the meetups", async () => {
  for (const env of [{}, { EVENTS_DB: setup({ core: false }).db }, { EVENTS_DB: { prepare() { throw Error("private detail"); } } }]) {
    const r = await get(env);
    assert.equal(r.status, 503); assert.equal(r.headers.get("Retry-After"), "3600"); assert.equal(r.headers.get("Cache-Control"), "no-store");
    assert.doesNotMatch(await r.text(), /private detail|urlset/);
  }
});

test("sitemap: HEAD has no body; other methods are refused", async () => {
  const { db } = setup();
  const head = await get({ EVENTS_DB: db }, { method: "HEAD" });
  assert.equal(head.status, 200); assert.equal(await head.text(), "");
  assert.equal((await get({ EVENTS_DB: db }, { method: "POST" })).status, 405);
});

test("sitemap: only the slug and a date leave the database; nothing private, no sign-up data", async () => {
  const { s, db } = setup();
  add(s, "next-run", content({ place: "SECRET MEETING POINT", title: "PRIVATE TITLE" }));
  const xml = await (await get({ EVENTS_DB: db })).text();
  assert.doesNotMatch(xml, /SECRET|PRIVATE|ทดสอบ/);
});

test("sitemap: the static sitemap.xml is out of the build so /sitemap.xml reaches the Worker; robots still points to it", () => {
  const build = readFileSync(new URL("../scripts/build-cloudflare.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(build.match(/const publicPaths = \[[^\]]*\]/)[0], /sitemap/);
  assert.equal(existsSync(new URL("../sitemap.xml", import.meta.url)), false);
  assert.match(readFileSync(new URL("../robots.txt", import.meta.url), "utf8"), /Sitemap: https:\/\/norxcraftingmovement.com\/sitemap.xml/);
});
