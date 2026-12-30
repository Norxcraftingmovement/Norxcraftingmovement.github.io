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
