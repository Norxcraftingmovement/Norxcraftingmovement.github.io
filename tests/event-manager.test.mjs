// Event system round 1 — admin API. Every value here is made up (no real participants).
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "../src/orders-admin-worker.mjs";
import { setup, d1, call, origin, markStagingEvents } from "./helpers/orders-env.mjs";
import * as cat from "../src/event-catalog.mjs";

const eventsDb = ({ withCore = true } = {}) => {
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) {
    if (f.startsWith("0007")) continue;
    if (!withCore && f >= "0006") continue;
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  }
  markStagingEvents(s);
  return s;
};
const bucket = () => { const m = new Map(); return { m, put: async (k, v, o) => { m.set(k, { v, o }); }, get: async (k) => m.has(k) ? { body: m.get(k).v, httpMetadata: m.get(k).o.httpMetadata } : null, delete: async (k) => { m.delete(k); } }; };
const content = (o = {}) => ({ title: "ทดสอบ เทรลเช้า", kind: "trail", date: "2027-01-10", meetTime: "05:45", startTime: "06:00", distanceKm: "10", fee: "0", place: "จุดนัดสมมติ", route: "ลูปทดสอบ", schedule: [{ time: "05:45", text: "รวมตัว" }], ...o });
async function env(opts) { const e = await setup(); const s = eventsDb(opts); e.env.EVENTS_DB = d1(s); e.env.EVENT_MEDIA = bucket(); return { ...e, events: s }; }

test("create → edit → publish → open registration → poster, all through the admin API", async () => {
  const { env: E, ctx } = await env();
  let r = await call(worker, E, ctx, "/api/admin/event-manager", { method: "POST", body: { slug: "trail-2027-01-10", content: content(), capacity: "40" } });
  let d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d));
  assert.equal(d.event.status, "draft"); assert.equal(d.event.capacity, 40); assert.equal(d.event.content.distanceKm, 10);
  const id = d.event.id;
  r = await call(worker, E, ctx, "/api/admin/event-manager/" + id, { method: "PUT", body: { slug: "trail-jan", content: content({ title: "ทดสอบ แก้ชื่อ" }), capacity: 50 } });
  d = await r.json(); assert.equal(d.event.slug, "trail-jan"); assert.equal(d.event.content.title, "ทดสอบ แก้ชื่อ");
  r = await call(worker, E, ctx, "/api/admin/event-manager/" + id + "/status", { method: "POST", body: { registrationOpen: true } });
  d = await r.json(); assert.equal(d.event.registrationOpen, false, "draft cannot take sign-ups");
  r = await call(worker, E, ctx, "/api/admin/event-manager/" + id + "/status", { method: "POST", body: { status: "published", registrationOpen: true } });
  d = await r.json(); assert.equal(d.event.status, "published"); assert.equal(d.event.registrationOpen, true);
  r = await call(worker, E, ctx, "/api/admin/event-manager/" + id, { method: "PUT", body: { slug: "other-slug", content: content(), capacity: 50 } });
  assert.equal(r.status, 400); assert.match((await r.json()).message, /เปลี่ยนชื่อลิงก์/);
  const jpg = new Uint8Array([255, 216, 255, 224, 0, 16, 1, 2, 255, 217]);
  r = await worker.fetch(new Request(origin + "/api/admin/event-manager/" + id + "/poster", { method: "POST", headers: { Origin: origin, "Content-Type": "image/jpeg" }, body: jpg }), E, ctx);
  d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d)); assert.equal(d.event.hasPoster, true);
  assert.equal(E.EVENT_MEDIA.m.size, 1); const key = [...E.EVENT_MEDIA.m.keys()][0]; assert.match(key, /^event-system\/trail-jan\/poster-/);
  r = await worker.fetch(new Request(origin + "/api/admin/event-manager/" + id + "/poster", { method: "POST", headers: { Origin: origin, "Content-Type": "image/jpeg" }, body: jpg }), E, ctx);
  assert.equal(E.EVENT_MEDIA.m.size, 1, "old poster is removed"); assert.notEqual([...E.EVENT_MEDIA.m.keys()][0], key);
  r = await call(worker, E, ctx, "/api/admin/event-manager/" + id + "/poster");
  assert.equal(r.status, 200); assert.equal(r.headers.get("content-type"), "image/jpeg");
  r = await call(worker, E, ctx, "/api/admin/event-manager");
  d = await r.json(); assert.equal(d.events.length, 1); assert.equal(d.events[0].registrations, 0);
});

test("bad input gets a Thai message, not a crash", async () => {
  const { env: E, ctx } = await env();
  for (const [body, re] of [
    [{ slug: "move-kids-2026", content: content() }, /มีหน้าอยู่แล้ว/],
    [{ slug: "OK", content: content() }, /ชื่อลิงก์/],
    [{ slug: "trail-x", content: content({ title: "" }) }, /ชื่อกิจกรรม/],
    [{ slug: "trail-x", content: content({ date: "2027-02-30" }) }, /วันที่/],
    [{ slug: "trail-x", content: content({ kind: "ultra" }) }, /ประเภท/],
    [{ slug: "trail-x", content: content({ mapUrl: "javascript:alert(1)" }) }, /แผนที่/],
    [{ slug: "trail-x", content: content({ chatUrl: "javascript:alert(1)" }) }, /ห้องพูดคุย/],
    [{ slug: "trail-x", content: content({ meetTime: "6 โมง" }) }, /เวลานัด/],
  ]) {
    const r = await call(worker, E, ctx, "/api/admin/event-manager", { method: "POST", body });
    const d = await r.json(); assert.equal(r.status, 400, JSON.stringify(body)); assert.equal(d.error, "USER_ERROR"); assert.match(d.message, re);
  }
  await call(worker, E, ctx, "/api/admin/event-manager", { method: "POST", body: { slug: "trail-x", content: content() } });
  const r = await call(worker, E, ctx, "/api/admin/event-manager", { method: "POST", body: { slug: "trail-x", content: content() } });
  assert.match((await r.json()).message, /ถูกใช้แล้ว/);
});

test("guards: owner only, same-origin writes, no poster bucket, tables not installed yet", async () => {
  const { env: E, ctx } = await env();
  assert.equal((await call(worker, E, { access: { aud: "aud", getIdentity: async () => ({ email: "someone@example.test" }) } }, "/api/admin/event-manager")).status, 403);
  const cross = await worker.fetch(new Request(origin + "/api/admin/event-manager", { method: "POST", headers: { Origin: "https://evil.example.test", "Content-Type": "application/json" }, body: "{}" }), E, ctx);
  assert.equal(cross.status, 403);
  const id = (await (await call(worker, E, ctx, "/api/admin/event-manager", { method: "POST", body: { slug: "trail-y", content: content() } })).json()).event.id;
  const noBucket = { ...E, EVENT_MEDIA: undefined };
  let r = await worker.fetch(new Request(origin + "/api/admin/event-manager/" + id + "/poster", { method: "POST", headers: { Origin: origin, "Content-Type": "image/jpeg" }, body: new Uint8Array([255, 216, 255, 255, 217]) }), noBucket, ctx);
  assert.match((await r.json()).message, /พื้นที่เก็บรูป/);
  assert.equal((await (await call(worker, noBucket, ctx, "/api/admin/event-manager")).json()).posterReady, false);
  const { env: old } = await env({ withCore: false });
  r = await call(worker, old, ctx, "/api/admin/event-manager");
  assert.equal(r.status, 400); assert.match((await r.json()).message, /0006/);
  assert.equal((await call(worker, E, ctx, "/admin/event-manager/")).status, 200);
});

test("migrations are additive and the MOVE KIDS copy is a safe, repeatable snapshot", () => {
  const s = eventsDb();
  s.prepare("INSERT INTO move_kids_registrations(request_key,reference,payload) VALUES (?,?,?)").run("00000000-0000-4000-8000-0000000000a1", "MK-TEST01", JSON.stringify({ fullName: "ทดสอบ หนึ่ง" })); // fake key preflight-allow
  const before = s.prepare("SELECT * FROM move_kids_registrations").all();
  const copy = readFileSync(new URL("../migrations/events/0007_copy_move_kids.sql", import.meta.url), "utf8");
  s.exec(copy); s.exec(copy);
  assert.deepEqual(s.prepare("SELECT * FROM move_kids_registrations").all(), before);
  assert.equal(s.prepare("SELECT COUNT(*) n FROM event_registrations").get().n, 1);
  const ev = s.prepare("SELECT * FROM events WHERE slug='move-kids-2026'").get();
  assert.equal(ev.status, "archived"); assert.equal(ev.registration_open, 0);
  assert.doesNotThrow(() => cat.cleanContent(JSON.parse(ev.content)), "copied content passes the same checks as a new event");
  for (const f of ["0006_events_core.sql", "0007_copy_move_kids.sql"]) assert.doesNotMatch(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"), /\b(DROP|DELETE|UPDATE|ALTER)\b/i);
});

test("homepage picture (cover) is separate from the poster and optional", async () => {
  const { env: E, ctx } = await env();
  let r = await call(worker, E, ctx, "/api/admin/event-manager", { method: "POST", body: { slug: "cover-test", content: content() } });
  const id = (await r.json()).event.id;
  const jpg = new Uint8Array([255, 216, 255, 224, 0, 16, 1, 2, 255, 217]);
  const up = (kind) => worker.fetch(new Request(origin + "/api/admin/event-manager/" + id + "/" + kind, { method: "POST", headers: { Origin: origin, "Content-Type": "image/jpeg" }, body: jpg }), E, ctx);
  r = await up("poster"); let d = await r.json(); assert.equal(d.event.hasPoster, true); assert.equal(d.event.hasCover, false);
  r = await call(worker, E, ctx, "/api/admin/event-manager/" + id + "/cover"); assert.equal(r.status, 404, "no cover yet");
  r = await up("cover"); d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d)); assert.equal(d.event.hasCover, true); assert.equal(d.event.hasPoster, true);
  const keys = [...E.EVENT_MEDIA.m.keys()]; assert.equal(keys.length, 2); assert.ok(keys.some((k) => /^event-system\/cover-test\/cover-/.test(k)));
  r = await up("cover"); assert.equal(E.EVENT_MEDIA.m.size, 2, "old cover is removed, poster kept");
  r = await call(worker, E, ctx, "/api/admin/event-manager/" + id + "/cover"); assert.equal(r.status, 200);
  await cat.adminSetStatus(E.EVENTS_DB, "t", id, { status: "published" });
  const [ev] = await cat.publicList(E.EVENTS_DB, Date.parse("2027-01-01T00:00:00Z"));
  assert.equal(ev.cover, "/media/events/e/cover-test/cover"); assert.equal(ev.poster, "/media/events/e/cover-test/poster");
  r = await worker.fetch(new Request(origin + "/api/admin/event-manager/" + id + "/banner", { method: "POST", headers: { Origin: origin, "Content-Type": "image/jpeg" }, body: jpg }), E, ctx);
  assert.equal(r.status, 404, "only poster and cover");
});

test("chat room link: the form has the field and it is saved with the event", async () => {
  const html = readFileSync(new URL("../admin-ui/event-manager.html", import.meta.url), "utf8");
  assert.match(html, /<label class="f" for="chatUrl">ลิงก์ห้องพูดคุย/);
  assert.match(html, /id="chatUrl" type="url"/);
  const app = readFileSync(new URL("../admin-ui/event-manager-app.mjs", import.meta.url), "utf8");
  assert.match(app, /"mapUrl", "chatUrl"/, "the field is read and filled like the map link");
});

test("event form: tick list for things to bring matches the catalog, and saved ticks are kept in order", () => {
  const src = readFileSync(new URL("../admin-ui/event-manager-app.mjs", import.meta.url), "utf8");
  const m = src.match(/export const BRING = (\[[\s\S]*?\]\]);/);
  assert.ok(m, "BRING list in the form script");
  assert.deepEqual(JSON.parse(m[1]), cat.BRING_ITEMS);
  const html = readFileSync(new URL("../admin-ui/event-manager.html", import.meta.url), "utf8");
  assert.match(html, /id="bring-items"/);
  assert.match(html, /กำหนดการเพิ่มเติม/);
});

test("practice run: chosen when creating, saved as type, no fee or partner; the form has the chooser", async () => {
  const { env: E, ctx } = await env();
  let r = await call(worker, E, ctx, "/api/admin/event-manager", { method: "POST", body: { slug: "practice-2027-01-10", content: content({ type: "practice", fee: "200", partner: "แบรนด์สมมติ", bringItems: ["water", "headlamp"] }) } });
  let d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d));
  assert.equal(d.event.content.type, "practice"); assert.equal(d.event.content.fee, 0); assert.equal(d.event.content.partner, "");
  assert.deepEqual(d.event.content.bringItems, ["water", "headlamp"], "a practice run keeps its things to bring");
  r = await call(worker, E, ctx, "/api/admin/event-manager", { method: "POST", body: { slug: "event-2027-01-10", content: content() } });
  assert.equal((await r.json()).event.content.type, "event", "no type = full event");
  const html = readFileSync(new URL("../admin-ui/event-manager.html", import.meta.url), "utf8");
  assert.match(html, /id="type-pick"/); assert.match(html, /data-type="event"/); assert.match(html, /data-type="practice"/);
  assert.match(html, /name="type" value="practice"/); assert.match(html, /id="fee-wrap"/); assert.match(html, /id="partner-wrap"/);
  const app = readFileSync(new URL("../admin-ui/event-manager-app.mjs", import.meta.url), "utf8");
  assert.match(app, /type: typeNow\(\)/, "the form sends the chosen type");
  const hides = app.match(/for \(const id of \[([^\]]*)\]\) \$\(id\)\.hidden = p;/);
  assert.ok(hides, "applyType hides a fixed list"); assert.doesNotMatch(hides[1], /bring/, "the things-to-bring ticks stay on a practice run");
});

test("place library page (/admin/places/): hide switch, before and after table 0010", async () => {
  const { env: E, ctx } = await env();
  let r = await call(worker, E, ctx, "/api/admin/places/hidden");
  let d = await r.json(); assert.equal(r.status, 200); assert.equal(d.ready, true); assert.deepEqual(d.hidden, []);
  r = await call(worker, E, ctx, "/api/admin/places/hide", { method: "POST", body: { id: "shop-a", hidden: true } });
  assert.equal(r.status, 200, await r.clone().text());
  d = await (await call(worker, E, ctx, "/api/admin/places/hidden")).json(); assert.deepEqual(d.hidden.map((h) => h.id), ["shop-a"]);
  await call(worker, E, ctx, "/api/admin/places/hide", { method: "POST", body: { id: "shop-a", hidden: false } });
  d = await (await call(worker, E, ctx, "/api/admin/places/hidden")).json(); assert.deepEqual(d.hidden, []);
  for (const bad of [{ id: "Bad Id", hidden: true }, { id: "shop-a", hidden: "yes" }]) {
    r = await call(worker, E, ctx, "/api/admin/places/hide", { method: "POST", body: bad }); assert.equal(r.status, 400);
  }
  const old = await env({ withCore: false });
  old.events.exec("DROP TABLE IF EXISTS place_hidden");
  d = await (await call(worker, old.env, old.ctx, "/api/admin/places/hidden")).json(); assert.equal(d.ready, false);
  r = await call(worker, old.env, old.ctx, "/api/admin/places/hide", { method: "POST", body: { id: "shop-a", hidden: true } });
  assert.equal(r.status, 400); assert.match((await r.json()).message, /0010/);
  r = await call(worker, E, ctx, "/admin/places/");
  const html = await r.text(); assert.equal(r.status, 200); assert.match(html, /<h1>ที่กินที่พัก<\/h1>/); assert.doesNotMatch(html, /[→←↗↓]/);
  assert.match(html, /id="districts"/, "อำเภอ filter (แมน: เพิ่มกลุ่มตามอำเภอ)");
});

test("9. หลังจบนัด: upload photos, save order, captions and text, show on Community, removed photo file is deleted", async () => {
  const { env: E, ctx } = await env();
  let r = await call(worker, E, ctx, "/api/admin/event-manager", { method: "POST", body: { slug: "trail-2026-12-20", content: content({ date: "2026-12-20", type: "practice" }) } });
  const id = (await r.json()).event.id;
  const jpg = new Uint8Array([255, 216, 255, 224, 0, 16, 1, 2, 255, 217]);
  const up = () => worker.fetch(new Request(origin + "/api/admin/event-manager/" + id + "/after/photos?w=1200&h=1500", { method: "POST", headers: { Origin: origin, "Content-Type": "image/jpeg" }, body: jpg }), E, ctx);
  r = await up(); let d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d));
  r = await up(); d = await r.json();
  const photos = d.event.content.after.photos;
  assert.equal(photos.length, 2); assert.equal(photos[0].w, 1200); assert.equal(photos[0].h, 1500);
  assert.equal(E.EVENT_MEDIA.m.size, 2); assert.ok([...E.EVENT_MEDIA.m.keys()].every((k) => /^event-system\/trail-2026-12-20\/after-[a-f0-9]{32}\.jpg$/.test(k)));
  r = await call(worker, E, ctx, "/api/admin/event-manager/" + id + "/after/photos/" + photos[1].id);
  assert.equal(r.status, 200); assert.equal(r.headers.get("content-type"), "image/jpeg");
  r = await call(worker, E, ctx, "/api/admin/event-manager/" + id + "/after", { method: "PUT", body: { story: "", photos: photos.map((p) => ({ id: p.id, alt: "" })), shown: true } });
  assert.equal(r.status, 400); assert.match((await r.json()).message, /เรื่องเล่า/);
  r = await call(worker, E, ctx, "/api/admin/event-manager/" + id + "/after", { method: "PUT", body: { story: "เล่าสมมติ", tags: "12K, Trail", fbUrl: "https://www.facebook.com/share/p/x/", credit: "ทีมสมมติ", photos: [{ id: photos[1].id, alt: "รูปสอง" }], shown: true } });
  d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d));
  assert.deepEqual(d.event.content.after.photos.map((p) => [p.id, p.alt]), [[photos[1].id, "รูปสอง"]]);
  assert.equal(d.event.content.after.shown, true);
  assert.equal(E.EVENT_MEDIA.m.size, 1, "the photo left out is deleted from the bucket");
  // Saving the main form keeps section 9.
  r = await call(worker, E, ctx, "/api/admin/event-manager/" + id, { method: "PUT", body: { slug: "trail-2026-12-20", content: content({ date: "2026-12-20", type: "practice", title: "ชื่อใหม่" }) } });
  d = await r.json(); assert.equal(d.event.content.after.story, "เล่าสมมติ");
  r = await worker.fetch(new Request(origin + "/api/admin/event-manager/" + id + "/after/photos", { method: "POST", headers: { Origin: origin, "Content-Type": "image/png" }, body: jpg }), E, ctx);
  assert.equal(r.status, 400);
});

test("9. หลังจบนัด: the editor page has the section, with no arrow icons", () => {
  const html = readFileSync(new URL("../admin-ui/event-manager.html", import.meta.url), "utf8");
  const box = html.slice(html.indexOf('id="after-box"'), html.indexOf("</fieldset>", html.indexOf('id="after-box"')));
  for (const id of ["after-file", "after-story", "after-tags", "after-fb", "after-credit", "after-show", "after-save", "after-hide", "after-view"]) assert.match(box, new RegExp('id="' + id + '"'));
  for (const a of ["→", "←", "↗", "↓"]) assert.ok(!box.includes(a));
  assert.match(box, /<label class="f" for="after-story">/);
});

test("add a place by its Google Maps link (/admin/places/add/, table 0011): read, add, list, remove", async () => {
  const { env: E, ctx } = await env();
  await call(worker, E, ctx, "/api/admin/event-manager", { method: "POST", body: { slug: "near-2027-01-10", content: content({ meetPoint: "19.900000, 99.620000" }) } });
  const link = "https://www.google.com/maps/place/" + encodeURIComponent("ร้านทดสอบ หลังวิ่ง") + "/@19.9,99.6,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d19.905!4d99.625";
  let r = await call(worker, E, ctx, "/api/admin/places/read", { method: "POST", body: { link } });
  let d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d));
  assert.equal(d.point, "19.905000, 99.625000"); assert.equal(d.name, "ร้านทดสอบ หลังวิ่ง");
  assert.ok(d.nearest && d.nearest.km < 1, "the nearest NORX meet point is named");
  for (const bad of [{ link: "not a link" }, { link: "https://example.com/x" }]) {
    r = await call(worker, E, ctx, "/api/admin/places/read", { method: "POST", body: bad }); assert.equal(r.status, 400);
  }
  r = await call(worker, E, ctx, "/api/admin/places/add", { method: "POST", body: { link, kind: "bar" } }); assert.equal(r.status, 400, "kind must be one of three");
  r = await call(worker, E, ctx, "/api/admin/places/add", { method: "POST", body: { link, kind: "food", name: "", note: "เปิด 6 โมง", norx: true } });
  d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d));
  assert.match(d.place.id, /^a-/); assert.equal(d.place.name, "ร้านทดสอบ หลังวิ่ง", "an empty name takes the link's");
  r = await call(worker, E, ctx, "/api/admin/places/add", { method: "POST", body: { link, kind: "food" } });
  assert.equal(r.status, 400); assert.match((await r.json()).message, /อยู่ในคลังแล้ว/);
  d = await (await call(worker, E, ctx, "/api/admin/places/added")).json();
  assert.equal(d.ready, true); assert.equal(d.places.length, 1);
  const p = d.places[0]; assert.equal(p.added, true); assert.equal(p.norx, true); assert.equal(p.norxNote, "เปิด 6 โมง"); assert.deepEqual(p.sources, [link]);
  r = await call(worker, E, ctx, "/api/admin/places/remove", { method: "POST", body: { id: "shop-a" } }); assert.equal(r.status, 400, "the checked library is not removed here");
  r = await call(worker, E, ctx, "/api/admin/places/remove", { method: "POST", body: { id: p.id } }); assert.equal(r.status, 200);
  d = await (await call(worker, E, ctx, "/api/admin/places/added")).json(); assert.equal(d.places.length, 0);
  r = await call(worker, E, ctx, "/admin/places/add/");
  const html = await r.text(); assert.equal(r.status, 200); assert.match(html, /<h1>เพิ่มร้าน<\/h1>/); assert.doesNotMatch(html, /[→←↗↓]/);
  assert.match(html, /href="\/admin\/places\/"[^>]*aria-current="page"|aria-current="page"[^>]*>ที่กินที่พัก/, "places tab is current");
  const old = await env();
  old.events.exec("DROP TABLE places_added");
  d = await (await call(worker, old.env, old.ctx, "/api/admin/places/added")).json(); assert.equal(d.ready, false);
  r = await call(worker, old.env, old.ctx, "/api/admin/places/add", { method: "POST", body: { link, kind: "food" } });
  assert.equal(r.status, 400); assert.match((await r.json()).message, /0011/);
});

test("race poster (30 Dec 2026): only after the owner ticks the race owner's OK; credit kept; can be taken off", async () => {
  const { env: E, ctx } = await env();
  const race = (o = {}) => ({ type: "race", title: "ทดสอบ ฮาล์ฟ", raceType: "road", date: "2027-02-07", distances: [21.1, 10.5], registrationUrl: "https://example.com/r", ...o });
  let r = await call(worker, E, ctx, "/api/admin/event-manager", { method: "POST", body: { slug: "race-test", content: race() } });
  let d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d)); const id = d.event.id;
  assert.equal(d.event.content.posterOk, false); assert.equal(d.event.content.posterCredit, "");
  const jpg = new Uint8Array([255, 216, 255, 224, 0, 16, 1, 2, 255, 217]);
  const up = () => worker.fetch(new Request(origin + "/api/admin/event-manager/" + id + "/poster", { method: "POST", headers: { Origin: origin, "Content-Type": "image/jpeg" }, body: jpg }), E, ctx);
  r = await up(); d = await r.json();
  assert.equal(r.status, 400); assert.match(d.message, /อนุญาต/); assert.equal(E.EVENT_MEDIA.m.size, 0, "nothing stored without the OK");
  r = await call(worker, E, ctx, "/api/admin/event-manager/" + id, { method: "PUT", body: { content: race({ posterOk: true, posterCredit: "ทีมงานทดสอบ" }) } });
  d = await r.json(); assert.equal(d.event.content.posterOk, true); assert.equal(d.event.content.posterCredit, "ทีมงานทดสอบ");
  r = await up(); d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d)); assert.equal(d.event.hasPoster, true); assert.equal(E.EVENT_MEDIA.m.size, 1);
  r = await call(worker, E, ctx, "/api/admin/event-manager/" + id, { method: "PUT", body: { content: race({ posterOk: "yes" }) } });
  assert.equal((await r.json()).event.content.posterOk, false, "only a real true counts");
  r = await worker.fetch(new Request(origin + "/api/admin/event-manager/" + id + "/poster", { method: "DELETE", headers: { Origin: origin } }), E, ctx);
  d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d)); assert.equal(d.event.hasPoster, false); assert.equal(E.EVENT_MEDIA.m.size, 0, "file deleted");
  r = await worker.fetch(new Request(origin + "/api/admin/event-manager/" + id + "/poster", { method: "DELETE", headers: { Origin: "https://evil.example" } }), E, ctx);
  assert.equal(r.status, 403, "remove needs the admin's own page");
});

test("Luna: existing event Studio replaces only poster with correct revision, rejects stale/unauthorized uploads", async () => {
  const {env:E,ctx,events}=await env();
  const r=await call(worker,E,ctx,"/api/admin/event-manager",{method:"POST",body:{slug:"studio-existing-demo",content:content()}});
  const ev=(await r.json()).event, id=ev.id;
  const jpg=new Uint8Array([255,216,255,224,0,16,1,2,255,217]);
  const send=(rev, o=origin)=>worker.fetch(new Request(origin+"/api/admin/event-manager/"+id+"/studio-poster",{method:"POST",headers:{Origin:o,"Content-Type":"image/jpeg","X-Event-Rev":rev},body:jpg}),E,ctx);
  assert.equal((await send("old")).status,409);
  assert.equal((await send(ev.updatedAt,"https://evil.example")).status,403);
  assert.equal(E.EVENT_MEDIA.m.size,0);
  const ok=await send(ev.updatedAt); assert.equal(ok.status,200,await ok.clone().text());
  const result=(await ok.json()).event; assert.equal(result.id,id); assert.equal(result.status,"draft");
  assert.deepEqual(result.content, ev.content);
  assert.equal(E.EVENT_MEDIA.m.size,1);
  events.prepare("UPDATE events SET updated_at='changed' WHERE id=?").run(id);
  assert.equal((await send(result.updatedAt)).status,409);
  assert.equal(E.EVENT_MEDIA.m.size,1);
  const list=await call(worker,E,ctx,"/api/admin/event-manager");assert.equal((await list.json()).events.length,1);
});
