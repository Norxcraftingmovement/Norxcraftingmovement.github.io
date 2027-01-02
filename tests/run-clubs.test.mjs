// [Claude] 30 Dec 2026: Run Clubs page (/events/clubs/). Only clubs the owner ticked to show; a logo only with the
// club's permission tick; the next club run is matched by the club's page link (Codex r3). Everything here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { eventPublicFetch } from "../src/event-public.mjs";
import { SITE_PAGES } from "../src/event-sitemap.mjs";
import * as cat from "../src/event-catalog.mjs";

function d1(s) {
  const stmt = (sql, a = []) => ({ bind: (...b) => stmt(sql, b), first: async () => s.prepare(sql).get(...a) ?? null,
    all: async () => ({ results: s.prepare(sql).all(...a) }), run: async () => ({ success: true, meta: { changes: s.prepare(sql).run(...a).changes } }) });
  return { prepare: (sql) => stmt(sql) };
}
const NOW = Date.parse("2027-01-05T10:00:00+07:00");
function setup() {
  const s = new DatabaseSync(":memory:");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql") && !f.startsWith("0007")).sort())
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  const club = (slug, name, data, visible, logo = null) => s.prepare("INSERT INTO run_clubs (slug,name,data,visible,logo_key,sort_name,created_at,updated_at) VALUES (?,?,?,?,?,?,'t','t')")
    .run(slug, name, JSON.stringify(data), visible, logo, name);
  club("club-a", "คลับสมมติ A", { district: "เทิง", kinds: ["trail"], beginners: true, schedule: [{ day: "sat", time: "06:00", place: "จุดสมมติ" }], facebook: "https://www.facebook.com/a", instagram: "", checkedOn: "2026-12-28", logoOk: true }, 1, "run-clubs/club-a/logo-1.png");
  club("club-b", "คลับสมมติ B", { kinds: ["road"], schedule: [], logoOk: false }, 1, "run-clubs/club-b/logo-1.png");
  club("club-hidden", "คลับซ่อน", { logoOk: true }, 0, "run-clubs/club-hidden/logo-1.png");
  const add = (slug, content) => s.prepare("INSERT INTO events(slug,status,registration_open,starts_at,content,created_at,updated_at) VALUES (?,'published',0,?,?,'t','t')")
    .run(slug, content.date + "T06:00:00+07:00", JSON.stringify(content));
  add("club-run-1", { type: "other", source: "post", title: "เทรลเช้าวันเสาร์", organizer: " คลับสมมติ  A ", organizerUrl: "https://m.facebook.com/A/", sourceUrl: "https://example.com/p", date: "2027-01-09" });
  add("club-run-old", { type: "other", source: "post", title: "ผ่านไปแล้ว", organizer: "คลับสมมติ A", sourceUrl: "https://example.com/p", date: "2027-01-01" });
  const files = new Map([["run-clubs/club-a/logo-1.png", "A"], ["run-clubs/club-b/logo-1.png", "B"], ["run-clubs/club-hidden/logo-1.png", "H"]]);
  return { s, env: { EVENTS_DB: d1(s), MEDIA_BUCKET: { get: async (k) => files.has(k) ? { body: files.get(k), httpMetadata: { contentType: "image/png" } } : null } } };
}
const get = (env, path, origin = "https://norxcraftingmovement.com") => eventPublicFetch(new Request(origin + path), env, NOW);

test("clubs list: shown clubs only, logo only with permission, next run matched by page link", async () => {
  const { env } = setup();
  const r = await get(env, "/api/events/clubs"); assert.equal(r.status, 200);
  const { clubs } = await r.json();
  assert.deepEqual(clubs.map((c) => c.slug), ["club-a", "club-b"], "hidden club left out");
  const a = clubs[0], b = clubs[1];
  assert.equal(a.logo, "/media/events/clubs/club-a/logo"); assert.equal(b.logo, null, "no permission, no logo");
  assert.deepEqual(a.next, { date: "2027-01-09", title: "เทรลเช้าวันเสาร์", url: "/events/c/club-run-1/" });
  assert.equal(b.next, null);
  assert.deepEqual(a.schedule[0].days, ["sat"]); assert.equal(a.schedule[0].point, ""); assert.equal(a.beginners, true);
  assert.ok(!("logoOk" in a) && !("visible" in a), "no admin fields leak");
});

test("club logo: served for a shown club with permission only", async () => {
  const { env } = setup();
  let r = await get(env, "/media/events/clubs/club-a/logo"); assert.equal(r.status, 200); assert.equal(await r.text(), "A");
  r = await get(env, "/media/events/clubs/club-b/logo"); assert.equal(r.status, 404, "no permission");
  r = await get(env, "/media/events/clubs/club-hidden/logo"); assert.equal(r.status, 404, "hidden club");
  r = await get(env, "/media/events/clubs/nope/logo"); assert.equal(r.status, 404);
  r = await eventPublicFetch(new Request("https://norxcraftingmovement.com/media/events/clubs/club-a/logo", { method: "POST" }), env, NOW); assert.equal(r.status, 405);
});

test("clubs list: no database or no table answers 503, never an empty page", async () => {
  assert.equal((await get({}, "/api/events/clubs")).status, 503);
  const { s, env } = setup(); s.exec("DROP TABLE run_clubs");
  assert.equal((await get(env, "/api/events/clubs")).status, 503);
});

test("clubs: sample clubs only on previews, the page is in the sitemap, and no run can take the name", async () => {
  const real = await (await get({}, "/api/events/clubs?demo=clubs")).status; assert.equal(real, 503, "no sample on the real site");
  const prev = await get({}, "/api/events/clubs?demo=clubs", "https://x.workers.dev"); assert.equal(prev.status, 200);
  const d = await prev.json(); assert.ok(d.clubs.length >= 2 && d.clubs.every((c) => /ตัวอย่าง/.test(c.name)));
  assert.ok(SITE_PAGES.includes("/events/clubs/"));
  assert.ok(cat.RESERVED_SLUGS.has("clubs"));
});

test("menus: every page's Run Clubs link goes to /events/clubs/", () => {
  for (const f of ["index.html", "events/index.html", "events/races/index.html", "events/clubs/index.html", "community/index.html", "story/index.html", "help/index.html", "home-terrain/index.html", "woven-stride/index.html", "cart/index.html", "src/event-page.mjs"]) {
    const t = readFileSync(new URL("../" + f, import.meta.url), "utf8");
    assert.ok(!t.includes('href="/events/#others" data-internal>Run Clubs'), f);
    assert.ok(t.includes('href="/events/clubs/" data-internal>Run Clubs'), f);
  }
});

// Codex r3 (30 Dec): two clubs with near-identical names never share a run; logos revalidate; samples only on previews.
test("clubs r3: Synthetic Trail and SyntheticTrail are different clubs; a run belongs only to the club whose page it links", async () => {
  const { s, env } = setup();
  const club = (slug, name, fb) => s.prepare("INSERT INTO run_clubs (slug,name,data,visible,logo_key,sort_name,created_at,updated_at) VALUES (?,?,?,1,NULL,?,'t','t')")
    .run(slug, name, JSON.stringify({ facebook: fb, instagram: "" }), name);
  club("synthetic-trail", "Synthetic Trail", "https://www.facebook.com/synthetic.trail");
  club("synthetictrail", "SyntheticTrail", "https://www.facebook.com/synthetictrail.cr");
  const add = (slug, content) => s.prepare("INSERT INTO events(slug,status,registration_open,starts_at,content,created_at,updated_at) VALUES (?,'published',0,?,?,'t','t')")
    .run(slug, content.date + "T06:00:00+07:00", JSON.stringify(content));
  add("st-run", { type: "other", source: "post", title: "นัดสมมติ", organizer: "Synthetic Trail", organizerUrl: "https://www.facebook.com/synthetic.trail", sourceUrl: "https://example.com/q", date: "2027-01-10" });
  add("no-link-run", { type: "other", source: "chat", title: "ไม่มีลิงก์เพจ", organizer: "SyntheticTrail", date: "2027-01-11" });
  const { clubs } = await (await get(env, "/api/events/clubs")).json();
  const by = Object.fromEntries(clubs.map((c) => [c.slug, c]));
  assert.equal(by["synthetic-trail"].next?.url, "/events/c/st-run/");
  assert.equal(by["synthetictrail"].next, null, "same letters, different club: no shared run, and a run with no page link matches no club");
});
test("clubs r3: a logo answers no-cache with an ETag, so a withdrawn permission shows at once", async () => {
  const { s, env } = setup();
  env.MEDIA_BUCKET = { get: async (k) => (k === "run-clubs/club-a/logo-1.png" ? { body: "A", httpEtag: '"v1"', httpMetadata: { contentType: "image/png" } } : null) };
  let r = await get(env, "/media/events/clubs/club-a/logo");
  assert.equal(r.status, 200); assert.equal(r.headers.get("Cache-Control"), "no-cache"); assert.equal(r.headers.get("ETag"), '"v1"');
  r = await eventPublicFetch(new Request("https://norxcraftingmovement.com/media/events/clubs/club-a/logo", { headers: { "If-None-Match": '"v1"' } }), env, NOW);
  assert.equal(r.status, 304);
  const d = JSON.parse(s.prepare("SELECT data FROM run_clubs WHERE slug='club-a'").get().data); d.logoOk = false;
  s.prepare("UPDATE run_clubs SET data=? WHERE slug='club-a'").run(JSON.stringify(d));
  r = await eventPublicFetch(new Request("https://norxcraftingmovement.com/media/events/clubs/club-a/logo", { headers: { "If-None-Match": '"v1"' } }), env, NOW);
  assert.equal(r.status, 404, "withdrawn: no 304, no picture");
});
test("clubs r3: samples only on *.workers.dev previews and this computer, never on www. or staging.", async () => {
  for (const o of ["https://norxcraftingmovement.com", "https://www.norxcraftingmovement.com", "https://staging.norxcraftingmovement.com", "https://evil.example"]) {
    assert.equal((await get({}, "/api/events/clubs?demo=clubs", o)).status, 503, o);
    assert.equal((await get({}, "/api/events/races?demo=races", o)).status, 503, o);
  }
  for (const o of ["https://claude-race-calendar-web-x.workers.dev", "http://127.0.0.1:8777"]) {
    assert.equal((await get({}, "/api/events/clubs?demo=clubs", o)).status, 200, o);
    assert.equal((await get({}, "/api/events/races?demo=races", o)).status, 200, o);
  }
});
test("clubs r4: a page link shared by two shown clubs gives neither club that run", async () => {
  const { s, env } = setup();
  const club = (slug, name, fb) => s.prepare("INSERT INTO run_clubs (slug,name,data,visible,logo_key,sort_name,created_at,updated_at) VALUES (?,?,?,1,NULL,?,'t','t')")
    .run(slug, name, JSON.stringify({ facebook: fb, instagram: "" }), name);
  club("twin-one", "Twin One", "https://www.facebook.com/shared.page");
  club("twin-two", "Twin Two", "https://m.facebook.com/Shared.Page/");
  s.prepare("INSERT INTO events(slug,status,registration_open,starts_at,content,created_at,updated_at) VALUES (?,'published',0,?,?,'t','t')")
    .run("twin-run", "2027-01-10T06:00:00+07:00", JSON.stringify({ type: "other", source: "post", title: "นัดสมมติ", organizer: "Twin One", organizerUrl: "https://www.facebook.com/shared.page", sourceUrl: "https://example.com/t", date: "2027-01-10" }));
  const { clubs } = await (await get(env, "/api/events/clubs")).json();
  const by = Object.fromEntries(clubs.map((c) => [c.slug, c]));
  assert.equal(by["twin-one"].next, null); assert.equal(by["twin-two"].next, null);
  assert.equal(by["club-a"].next?.url, "/events/c/club-run-1/", "other clubs unaffected");
});

test("clubs: several days in one row, labels, and the meet point's map link (2 Jan 2027)", async () => {
  const { daysLabel, mapLink, cleanClubs, clubCardHtml } = await import("../events/clubs/club-card.mjs");
  assert.equal(daysLabel(["tue"]), "ทุกวันอังคาร");
  assert.equal(daysLabel(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]), "ทุกวัน");
  assert.equal(daysLabel(["mon", "tue", "wed", "thu", "fri"]), "จันทร์ถึงศุกร์");
  assert.equal(daysLabel(["sat", "sun"]), "เสาร์ อาทิตย์");
  assert.equal(daysLabel(["mon", "wed", "fri"]), "ทุกจันทร์ พุธ ศุกร์");
  assert.equal(mapLink("19.910500, 99.840600"), "https://www.google.com/maps/search/?api=1&query=19.910500,99.840600");
  assert.equal(mapLink("javascript:alert(1)"), null); assert.equal(mapLink("99.5, 10"), null); assert.equal(mapLink(""), null);
  const [c] = cleanClubs([{ name: "คลับ", schedule: [{ days: ["sun", "mon", "nope"], time: "06:00", place: "สวน <b>", point: "19.9, 99.8" }, { day: "sat" }, { days: [] }, null] }]);
  assert.deepEqual(c.schedule.map((s) => s.days), [["mon", "sun"], ["sat"]]);
  const h = clubCardHtml(c, "https://norxcraftingmovement.com");
  assert.match(h, /ทุกจันทร์ อาทิตย์/); assert.match(h, /สวน &lt;b&gt;/);
  assert.match(h, /href="https:\/\/www.google.com\/maps\/search\/\?api=1&amp;query=19.9,99.8" target="_blank" rel="noopener noreferrer"/);
  assert.equal((h.match(/cb-map/g) || []).length, 1);
});

test("events page: วิ่งประจำวันนี้ picks today's runs not started yet, else tomorrow's (Chiang Rai time)", async () => {
  const { runsOn, pickDay } = await import("../events/club-today.mjs");
  const { cleanClubs } = await import("../events/clubs/club-card.mjs");
  const clubs = cleanClubs([
    { name: "คลับเช้า", schedule: [{ days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], time: "06:00", place: "สวน", point: "19.9, 99.8" }] },
    { name: "คลับเย็น", schedule: [{ days: ["sat"], time: "17:30", place: "สนาม" }, { days: ["sun"], time: "", place: "ดูเพจ" }] },
  ]);
  assert.deepEqual(runsOn(clubs, 6).map((r) => r.club + " " + r.time), ["คลับเช้า 06:00", "คลับเย็น 17:30"]);
  const sat = (hm) => Date.parse("2027-01-02T" + hm + ":00+07:00"); // Saturday in Chiang Rai
  let p = pickDay(clubs, sat("05:00")); assert.equal(p.when, "วันนี้"); assert.equal(p.rows.length, 2); assert.match(p.rows[0].map, /query=19.9,99.8/);
  p = pickDay(clubs, sat("10:00")); assert.equal(p.when, "วันนี้"); assert.deepEqual(p.rows.map((r) => r.club), ["คลับเย็น"]);
  p = pickDay(clubs, sat("20:00")); assert.equal(p.when, "พรุ่งนี้"); assert.equal(p.date.wd, 0); assert.deepEqual(p.rows.map((r) => r.club + "|" + r.time), ["คลับเช้า|06:00", "คลับเย็น|"]);
  assert.deepEqual(pickDay([], sat("05:00")).rows, []);
});
