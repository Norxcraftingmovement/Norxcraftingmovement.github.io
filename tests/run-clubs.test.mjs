// [Claude] 30 Dec 2026. Run Clubs directory, admin side. Every value is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "../src/orders-admin-worker.mjs";
import { setup, d1, call, origin, markStagingEvents } from "./helpers/orders-env.mjs";
import { cleanClub, DISTRICTS } from "../src/run-clubs.mjs";

const eventsDb = () => {
  const s = new DatabaseSync(":memory:");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql") && !f.startsWith("0007")).sort())
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  return markStagingEvents(s);
};
const bucket = () => { const m = new Map(); return { m, put: async (k, v, o) => { m.set(k, { v, o }); }, get: async (k) => (m.has(k) ? { body: m.get(k).v, httpMetadata: m.get(k).o.httpMetadata } : null), delete: async (k) => { m.delete(k); } }; };
async function world() { const e = await setup(); const s = eventsDb(); e.env.EVENTS_DB = d1(s); e.env.EVENT_MEDIA = bucket(); return { ...e, s }; }
const club = (o = {}) => ({ slug: "test-club", name: "คลับทดสอบ", district: "เทิง", kinds: ["trail"], beginners: true,
  schedule: [{ day: "sat", time: "06:00", place: "จุดนัดสมมติ" }], facebook: "https://www.facebook.com/test.club", instagram: "",
  checkedOn: "2026-12-28", logoOk: false, visible: true, ...o });
const jpg = new Uint8Array([255, 216, 255, 224, 0, 16, 1, 2, 255, 217]);
const upload = (E, ctx, slug, bytes = jpg) => worker.fetch(new Request(origin + "/api/admin/event-manager/clubs/" + slug + "/logo", { method: "POST", headers: { Origin: origin, "Content-Type": "image/jpeg" }, body: bytes }), E, ctx);

test("clubs: cleanClub keeps only Chiang Rai districts, real days and times, and https club pages", () => {
  assert.equal(DISTRICTS.length, 18);
  assert.throws(() => cleanClub(club({ district: "เมืองพะเยา" })), /เลือกอำเภอในเชียงราย/);
  assert.throws(() => cleanClub(club({ schedule: [{ day: "fun", time: "06:00" }] })), /เลือกวัน/);
  assert.throws(() => cleanClub(club({ schedule: [{ day: "sun", time: "25:00" }] })), /05:30/);
  assert.throws(() => cleanClub(club({ facebook: "http://www.facebook.com/x" })), /Facebook/);
  assert.throws(() => cleanClub(club({ facebook: "https://evil.example/www.facebook.com" })), /Facebook/);
  assert.throws(() => cleanClub(club({ instagram: "https://www.facebook.com/x" })), /Instagram/);
  assert.throws(() => cleanClub(club({ checkedOn: "2026-02-30" })), /วันที่เช็ก/);
  assert.throws(() => cleanClub(club({ name: "  " })), /ชื่อคลับ/);
  const c = cleanClub(club({ schedule: [] , district: "" }));
  assert.deepEqual(c.schedule, []); assert.equal(c.district, "");
  assert.deepEqual(cleanClub(club({ kinds: ["xc", "trail", "xc"] })).kinds, ["trail", "xc"], "cross country kept, once");
  assert.throws(() => cleanClub(club({ kinds: ["swim"] })), /แบบการวิ่ง/);
  // 2 Jan 2027: several days in one row, kept in week order; an old one-day row still reads; a pin is numbers only.
  assert.deepEqual(cleanClub(club({ schedule: [{ days: ["sun", "mon", "mon", "wed"], time: "05:30", place: "สวน", point: "19.910500, 99.840600" }] })).schedule,
    [{ days: ["mon", "wed", "sun"], time: "05:30", place: "สวน", point: "19.910500, 99.840600" }]);
  assert.deepEqual(cleanClub(club()).schedule, [{ days: ["sat"], time: "06:00", place: "จุดนัดสมมติ", point: "" }]);
  assert.throws(() => cleanClub(club({ schedule: [{ days: [], time: "06:00" }] })), /อย่างน้อย 1 วัน/);
  assert.throws(() => cleanClub(club({ schedule: [{ days: ["mon"], point: "https://evil.example/x" }] })), /พิกัด/);
  assert.throws(() => cleanClub(club({ schedule: [{ days: ["mon"], point: 5 }] })), /พิกัด/);
});

test("clubs: create, list, edit, slug fixed, duplicates refused", async () => {
  const { env: E, ctx } = await world();
  let r = await call(worker, E, ctx, "/api/admin/event-manager/clubs", { method: "POST", body: club() });
  let d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d)); assert.equal(d.club.visible, true); assert.equal(d.club.hasLogo, false);
  r = await call(worker, E, ctx, "/api/admin/event-manager/clubs", { method: "POST", body: club() });
  assert.equal(r.status, 400); assert.match((await r.json()).message, /มีคลับ/);
  r = await call(worker, E, ctx, "/api/admin/event-manager/clubs/test-club", { method: "PUT", body: club({ name: "คลับทดสอบ ใหม่", visible: false }) });
  d = await r.json(); assert.equal(d.club.name, "คลับทดสอบ ใหม่"); assert.equal(d.club.visible, false);
  r = await call(worker, E, ctx, "/api/admin/event-manager/clubs/test-club", { method: "PUT", body: club({ slug: "other-club" }) });
  assert.equal(r.status, 400);
  r = await call(worker, E, ctx, "/api/admin/event-manager/clubs");
  d = await r.json(); assert.equal(d.clubs.length, 1); assert.equal(d.districts.length, 18); assert.equal(d.logoReady, true);
});

test("clubs: a logo goes in only after the club allowed it; a new one replaces the old file; removing deletes it", async () => {
  const { env: E, ctx } = await world();
  await call(worker, E, ctx, "/api/admin/event-manager/clubs", { method: "POST", body: club() });
  let r = await upload(E, ctx, "test-club");
  assert.equal(r.status, 400); assert.match((await r.json()).message, /อนุญาตให้ใช้โลโก้/); assert.equal(E.EVENT_MEDIA.m.size, 0, "refused file is not kept");
  await call(worker, E, ctx, "/api/admin/event-manager/clubs/test-club", { method: "PUT", body: club({ logoOk: true }) });
  r = await upload(E, ctx, "test-club"); let d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d)); assert.equal(d.club.hasLogo, true);
  const first = [...E.EVENT_MEDIA.m.keys()][0]; assert.match(first, /^run-clubs\/test-club\/logo-/);
  await upload(E, ctx, "test-club"); assert.equal(E.EVENT_MEDIA.m.size, 1); assert.notEqual([...E.EVENT_MEDIA.m.keys()][0], first);
  r = await call(worker, E, ctx, "/api/admin/event-manager/clubs/test-club/logo"); assert.equal(r.status, 200);
  r = await call(worker, E, ctx, "/api/admin/event-manager/clubs/test-club/logo", { method: "DELETE", headers: { Origin: origin } });
  d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d)); assert.equal(d.club.hasLogo, false); assert.equal(E.EVENT_MEDIA.m.size, 0);
  r = await upload(E, ctx, "no-such-club"); assert.equal(r.status, 400);
});

test("clubs: without table 0013 the owner gets a clear message, not a crash", async () => {
  const { env: E, ctx, s } = await world(); s.exec("DROP TABLE run_clubs");
  const r = await call(worker, { ...E, INTAKE_ENABLED: undefined }, ctx, "/api/admin/event-manager/clubs");
  assert.equal(r.status, 400); assert.match((await r.json()).message, /0013/);
});

// Codex r3 (30 Dec): club page links must be the page itself; a bad checked-on date is a 400, not a 500.
test("clubs r3: page links accept pages, groups and profiles, refuse redirects, sign-in pages and posts", () => {
  const fb = (u) => cleanClub(club({ facebook: u })).facebook, ig = (u) => cleanClub(club({ instagram: u })).instagram;
  assert.equal(fb("https://m.facebook.com/Test.Club/"), "https://www.facebook.com/Test.Club");
  assert.equal(fb("https://www.facebook.com/profile.php?id=100012345678"), "https://www.facebook.com/profile.php?id=100012345678");
  assert.equal(fb("https://www.facebook.com/groups/testclubgroup/"), "https://www.facebook.com/groups/testclubgroup");
  assert.equal(ig("https://instagram.com/test.club"), "https://www.instagram.com/test.club/");
  for (const u of ["https://www.facebook.com/l.php?u=https%3A%2F%2Fevil.example", "https://www.facebook.com/login/", "https://www.facebook.com/sharer/sharer.php?u=x",
    "https://www.facebook.com/test.club/posts/123", "https://www.facebook.com/test.club?ref=x", "https://www.facebook.com/profile.php?id=abc", "https://facebook.com.evil.example/x",
    "https://l.facebook.com/l.php?u=x", "https://www.facebook.com/"])
    assert.throws(() => fb(u), /Facebook/, u);
  for (const u of ["https://www.instagram.com/accounts/login/", "https://www.instagram.com/accounts/login/?next=/x", "https://www.instagram.com/p/ABC123/",
    "https://www.instagram.com/test.club/?igsh=abc", "https://www.instagram.com/", "https://l.instagram.com/?u=x"])
    assert.throws(() => ig(u), /Instagram/, u);
});
test("clubs r3: checked-on 2026-13-01 is refused with 400 and a Thai message", async () => {
  assert.throws(() => cleanClub(club({ checkedOn: "2026-13-01" })), /วันที่เช็ก/);
  const { env: E, ctx } = await world();
  const r = await call(worker, E, ctx, "/api/admin/event-manager/clubs", { method: "POST", body: club({ checkedOn: "2026-13-01" }) });
  assert.equal(r.status, 400);
});
test("clubs r3: a club run sent through the intake keeps the club page link (groupUrl), and a bad link is dropped", async () => {
  const { judge } = await import("../src/event-scout-intake.mjs");
  const now = Date.parse("2027-01-05T10:00:00+07:00");
  const item = (o) => ({ id: "c1", title: "นัดสมมติ", type: "social_run", date: "2027-01-09", status: "SUPPORTED", group: "คลับสมมติ",
    evidence: [{ url: "https://www.facebook.com/club.a/posts/1", sourceType: "primary" }], ...o });
  assert.equal(judge(item({ groupUrl: "https://www.facebook.com/club.a" }), now).content.organizerUrl, "https://www.facebook.com/club.a");
  assert.equal(judge(item({ groupUrl: "javascript:alert(1)" }), now).content.organizerUrl ?? "", "");
});

// Codex r4 (31 Dec): groupUrl from the Community packet; one page link belongs to one club.
test("clubs r4: a Community packet club run keeps groupUrl through the JSON import", async () => {
  const { fromCommunityV1 } = await import("../src/event-intake.mjs");
  const now = Date.parse("2027-01-05T10:00:00+07:00");
  const p = fromCommunityV1({ schema: "norx-community-v1", generatedAt: "2027-01-05T02:00:00Z", events: [
    { id: "c-1", title: "นัดสมมติ", type: "social_run", date: "2027-01-09", status: "SUPPORTED", group: "คลับสมมติ", groupUrl: "https://www.facebook.com/club.a",
      evidence: [{ url: "https://www.facebook.com/club.a/posts/1", sourceType: "organizer-page", checkedAt: "2027-01-05T01:00:00Z" }] }] }, now);
  assert.equal(p.items[0].kind, "club_run");
  assert.equal(p.items[0].groupUrl, "https://www.facebook.com/club.a");
});
test("clubs r4: two clubs cannot save the same Facebook or Instagram page", async () => {
  const { env: E, ctx } = await world();
  let r = await call(worker, E, ctx, "/api/admin/event-manager/clubs", { method: "POST", body: club({ slug: "club-one", facebook: "https://www.facebook.com/Shared.Page" }) });
  assert.equal(r.status, 200);
  r = await call(worker, E, ctx, "/api/admin/event-manager/clubs", { method: "POST", body: club({ slug: "club-two", name: "คลับสอง", facebook: "https://m.facebook.com/shared.page/" }) });
  assert.equal(r.status, 400); const j = await r.json(); assert.match(JSON.stringify(j), /คลับทดสอบ/);
  r = await call(worker, E, ctx, "/api/admin/event-manager/clubs", { method: "POST", body: club({ slug: "club-three", name: "คลับสาม", facebook: "", instagram: "https://www.instagram.com/ok.club/" }) });
  assert.equal(r.status, 200);
  r = await call(worker, E, ctx, "/api/admin/event-manager/clubs/club-one", { method: "PUT", body: club({ slug: "club-one", facebook: "https://www.facebook.com/Shared.Page" }) });
  assert.equal(r.status, 200, "a club can save its own page again");
});

test("clubs: a pasted Google Maps link becomes the meet point's numbers before saving", async () => {
  const { withClubPoints } = await import("../src/event-manager.mjs");
  const b = { schedule: [{ days: ["mon"], point: "https://www.google.com/maps/place/x/@1,1,15z/data=!3d19.9105!4d99.8406" }, { days: ["sun"], point: "19.9, 99.8" }, { days: ["sat"], point: "" }] };
  await withClubPoints(b, async () => { throw new Error("no fetch for links that carry numbers"); });
  assert.deepEqual(b.schedule.map((x) => x.point), ["19.910500, 99.840600", "19.900000, 99.800000", ""]);
  assert.deepEqual(cleanClub({ slug: "pin-club", name: "คลับพิน", ...b }).schedule[0].point, "19.910500, 99.840600");
});
