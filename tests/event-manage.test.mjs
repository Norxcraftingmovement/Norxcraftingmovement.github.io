// [Claude] Private management link for a run sent in from the form (Poster Studio handover, 2 Jan 2027). All data is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import * as cat from "../src/event-catalog.mjs";
import { submitFetch } from "../src/event-submit.mjs";
import { manageFetch, DESIGN, cleanDesign, issueLink, sha256, LINK_DAYS_AFTER } from "../src/event-manage.mjs";
import { THEMES, BACKGROUNDS, PALETTES, TEXT_COLORS, FONTS } from "../events/poster-studio/renderer.mjs";
import { PRESETS } from "../events/poster-studio/background-presets.mjs";

const PROD = "https://norxcraftingmovement.com";
const NOW = Date.parse("2027-01-02T08:00:00+07:00");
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
  const files = new Map();
  const bucket = { put: async (k, b, m) => { if (o.failPut) throw new Error("down"); files.set(k, { b, m }); },
    get: async (k) => (files.has(k) ? { body: files.get(k).b, httpMetadata: files.get(k).m.httpMetadata } : null) };
  const env = { EVENTS_DB: d1(s), REGISTRATION_LIMITER: { limit: async () => ({ success: true }) }, MEDIA_BUCKET: bucket };
  return { env, db: env.EVENTS_DB, raw: s, files };
}
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...new Array(20).fill(0)]);
const JPG = new Uint8Array([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1, 255, 217]);
const KEY = "0f8fad5b-d9cb-469f-a165-70867728950e";
const facts = (o = {}) => ({ title: "Sunday Long Run สมมติ", organizer: "กลุ่มวิ่งเช้าสมมติ", date: "2027-01-10", startTime: "05:30", distanceKm: "16", kind: "road",
  place: "จุดนัดสมมติ", area: "เทิง", sourceUrl: "", ...o });
const sent = (o = {}) => ({ ...facts(), contact: "LINE: someone-test", agree: true, website: "", key: KEY, design: { theme: "date", palette: "forest", presetId: "tea", photoKind: "preset", focus: 0.3 }, ...o });
function form(data, files = {}) {
  const f = new FormData(); f.append("data", JSON.stringify(data));
  for (const [k, v] of Object.entries(files)) f.append(k, new File([v.b], k + "." + v.ext, { type: v.type }));
  return f;
}
const submit = (env, data, files, now = NOW) => submitFetch(new Request(PROD + "/api/events/submit", { method: "POST", headers: { Origin: PROD, "CF-Connecting-IP": "203.0.113.9" }, body: form(data, files) }), env, { now });
const secretOf = (link) => new URL(link).hash.replace(/^#k=/, "");
const call = (env, secret, body, { now = NOW, origin = PROD, site = PROD } = {}) => manageFetch(new Request(site + "/api/events/manage", {
  method: "POST", headers: { Origin: origin, "CF-Connecting-IP": "203.0.113.9", "Content-Type": "application/json", ...(secret === null ? {} : { Authorization: "Bearer " + secret }) },
  body: JSON.stringify(body) }), env, { now });
async function sendOne(env, o = {}, files = { poster: { b: PNG, ext: "png", type: "image/png" } }) {
  const r = await submit(env, sent(o), files); assert.equal(r.status, 201); return r.json();
}
const rowOf = (raw, id) => { const r = raw.prepare("SELECT * FROM events WHERE id=?").get(id); return { ...r, content: JSON.parse(r.content) }; };

test("design names on the server match the Poster Studio renderer and Home Terrain list", () => {
  assert.deepEqual(DESIGN.theme, Object.keys(THEMES));
  assert.deepEqual(DESIGN.background, Object.keys(BACKGROUNDS));
  assert.deepEqual(DESIGN.palette, Object.keys(PALETTES));
  assert.deepEqual(DESIGN.textColor, Object.keys(TEXT_COLORS));
  assert.deepEqual(DESIGN.font, Object.keys(FONTS));
  assert.deepEqual(DESIGN.presetId.slice(1).sort(), PRESETS.map((p) => p[0]).sort());
  const d = cleanDesign({ theme: "nope", palette: "forest", focus: 7, presetId: "tea", photoKind: "preset", contact: "PRIVATE", extra: 1 });
  assert.equal(d.theme, "minimal"); assert.equal(d.palette, "forest"); assert.equal(d.focus, 1); assert.equal(d.presetId, "tea");
  assert.ok(!("contact" in d) && !("extra" in d));
  assert.equal(cleanDesign({ presetId: "tea", photoKind: "upload" }).presetId, "", "a preset id only goes with a preset picture");
});

test("send: the answer carries one private link after #, saves the design, and keeps the draft in the queue", async () => {
  const { env, raw } = setup();
  const out = await sendOne(env);
  assert.equal(out.ok, true); assert.equal(out.poster, "saved"); assert.equal(out.photo, "none");
  assert.match(out.manage, /^https:\/\/norxcraftingmovement\.com\/events\/manage\/#k=[A-Za-z0-9_-]{43}$/);
  const secret = secretOf(out.manage);
  const ev = raw.prepare("SELECT * FROM events").get(), c = JSON.parse(ev.content);
  assert.equal(ev.status, "draft"); assert.equal(c.submission.design.theme, "date"); assert.equal(c.submission.contact, "LINE: someone-test");
  const links = raw.prepare("SELECT * FROM event_manage_links").all();
  assert.equal(links.length, 1); assert.equal(links[0].token_hash, await sha256(secret), "only the hash is stored");
  assert.ok(!JSON.stringify(raw.prepare("SELECT * FROM event_manage_links").all()).includes(secret));
  assert.equal(links[0].expires_at, new Date(Date.parse("2027-01-10T23:59:59+07:00") + LINK_DAYS_AFTER * 86400e3).toISOString());
});

test("send again with the same key (lost answer): no second draft, a new link, the old one stops", async () => {
  const { env, raw } = setup();
  const a = await sendOne(env), b = await sendOne(env);
  assert.equal(raw.prepare("SELECT COUNT(*) n FROM events").get().n, 1);
  assert.equal(b.again, true); assert.notEqual(a.manage, b.manage);
  assert.equal((await call(env, secretOf(a.manage), { action: "view" })).status, 410);
  assert.equal((await call(env, secretOf(b.manage), { action: "view" })).status, 200);
  const c = await sendOne(env, { key: "1f8fad5b-d9cb-469f-a165-70867728950e" });
  assert.notEqual(c.again, true); assert.equal(raw.prepare("SELECT COUNT(*) n FROM events").get().n, 2, "another key is another run");
  const late = await submit(env, sent(), {}, NOW + 25 * 3600e3);
  assert.equal(late.status, 400, "a key older than a day is not reused");
});

test("send: a poster that fails to save is reported apart from the run, which is kept", async () => {
  const { env, raw } = setup({ failPut: true });
  const out = await sendOne(env);
  assert.equal(out.poster, "failed"); assert.ok(out.manage);
  assert.equal(raw.prepare("SELECT COUNT(*) n FROM events").get().n, 1);
  const bad = await submit(env, sent({ key: undefined }), { poster: { b: new Uint8Array([1, 2, 3]), ext: "png", type: "image/png" } });
  assert.equal(bad.status, 400, "a file that is not really a picture is refused");
});

test("view: the sender sees status, facts and design; never the contact; no public link before approval", async () => {
  const { env } = setup();
  const out = await sendOne(env, {}, { poster: { b: PNG, ext: "png", type: "image/png" }, photo: { b: JPG, ext: "jpg", type: "image/jpeg" } });
  assert.equal(out.photo, "saved");
  const r = await call(env, secretOf(out.manage), { action: "view" });
  assert.equal(r.status, 200); assert.equal(r.headers.get("Cache-Control"), "no-store"); assert.equal(r.headers.get("Referrer-Policy"), "no-referrer");
  const { run } = await r.json();
  assert.equal(run.state, "pending"); assert.equal(run.publicUrl, null); assert.equal(run.facts.title, "Sunday Long Run สมมติ");
  assert.equal(run.design.presetId, "tea"); assert.equal(run.hasPhoto, true); assert.equal(run.hasPoster, true);
  assert.ok(!JSON.stringify(run).includes("someone-test"));
  const photo = await call(env, secretOf(out.manage), { action: "photo" });
  assert.equal(photo.status, 200); assert.equal(photo.headers.get("Content-Type"), "image/jpeg"); assert.match(photo.headers.get("Cache-Control"), /no-store/);
});

test("the private photo and the link never reach public answers", async () => {
  const { env, db } = setup();
  const out = await sendOne(env, {}, { photo: { b: JPG, ext: "jpg", type: "image/jpeg" } });
  const id = (await cat.adminList(db))[0].id;
  await cat.adminSetStatus(db, "owner", id, { status: "published" }, NOW);
  const list = JSON.stringify(await cat.publicList(db, NOW));
  assert.ok(!list.includes("source-") && !list.includes("submission") && !list.includes("design") && !list.includes(secretOf(out.manage)));
});

test("a link opens only its own run; wrong, missing or other-site requests get nothing", async () => {
  const { env } = setup();
  const a = await sendOne(env), b = await sendOne(env, { key: "2f8fad5b-d9cb-469f-a165-70867728950e", title: "อีกนัดสมมติ" });
  assert.equal((await (await call(env, secretOf(a.manage), { action: "view" })).json()).run.facts.title, "Sunday Long Run สมมติ");
  assert.equal((await (await call(env, secretOf(b.manage), { action: "view" })).json()).run.facts.title, "อีกนัดสมมติ");
  assert.equal((await call(env, "x".repeat(43), { action: "view" })).status, 404);
  assert.equal((await call(env, null, { action: "view" })).status, 404);
  assert.equal((await call(env, secretOf(a.manage), { action: "view" }, { origin: "https://evil.example" })).status, 403);
  const preview = await call(env, secretOf(a.manage), { action: "view" }, { site: "https://candidate-x-norx-crafting-movement.norx-craftingmovement.workers.dev",
    origin: "https://candidate-x-norx-crafting-movement.norx-craftingmovement.workers.dev" });
  assert.equal(preview.status, 403, "preview sites never open a real run");
  const get = await manageFetch(new Request(PROD + "/api/events/manage?k=" + secretOf(a.manage)), env, { now: NOW });
  assert.equal(get.status, 405, "the secret is never taken from the address");
});

test("approved: the public link is the club-run page; a change of date takes it off the site until NORX checks again", async () => {
  const { env, db, raw } = setup();
  const out = await sendOne(env), s = secretOf(out.manage);
  const id = (await cat.adminList(db))[0].id;
  await cat.adminSetStatus(db, "owner", id, { status: "published" }, NOW);
  let run = (await (await call(env, s, { action: "view" })).json()).run;
  assert.equal(run.state, "approved"); assert.equal(run.publicUrl, PROD + "/events/c/" + rowOf(raw, id).slug + "/");
  assert.equal((await cat.publicList(db, NOW)).length, 1);
  const edit = await call(env, s, { action: "edit", rev: run.rev, facts: facts({ date: "2027-01-11" }) });
  assert.equal(edit.status, 200);
  run = (await edit.json()).run;
  assert.equal(run.state, "revision"); assert.equal(run.publicUrl, null); assert.equal(run.facts.date, "2027-01-11");
  assert.equal(rowOf(raw, id).status, "draft"); assert.ok(rowOf(raw, id).content.submission.revision);
  assert.equal((await cat.publicList(db, NOW)).length, 0, "old logistics are not shown as confirmed");
  assert.equal(await cat.publicGet(db, rowOf(raw, id).slug, NOW), null);
  await cat.adminSetStatus(db, "owner", id, { status: "published" }, NOW);
  run = (await (await call(env, s, { action: "view" })).json()).run;
  assert.equal(run.state, "approved"); assert.ok(run.publicUrl, "public link back after the new check");
});

test("edit: an old page can't overwrite a newer change; the same facts change nothing", async () => {
  const { env } = setup();
  const s = secretOf((await sendOne(env)).manage);
  const rev = (await (await call(env, s, { action: "view" })).json()).run.rev;
  const same = await call(env, s, { action: "edit", rev, facts: facts() });
  assert.equal((await same.json()).run.rev, rev);
  assert.equal((await call(env, s, { action: "edit", rev, facts: facts({ place: "จุดใหม่สมมติ" }) }, { now: NOW + 1000 })).status, 200);
  const stale = await call(env, s, { action: "edit", rev, facts: facts({ place: "อีกจุดสมมติ" }) }, { now: NOW + 2000 });
  assert.equal(stale.status, 409);
  const badFacts = await call(env, s, { action: "edit", rev: (await (await call(env, s, { action: "view" })).json()).run.rev, facts: facts({ date: "2026-12-01" }) });
  assert.equal(badFacts.status, 400);
});

test("returned by NORX: the sender sees the note; a change sends it back to the queue", async () => {
  const { env, db, raw } = setup();
  const s = secretOf((await sendOne(env)).manage);
  const id = (await cat.adminList(db))[0].id, r = rowOf(raw, id);
  r.content.submission.review = { state: "returned", note: "ขอพิกัดจุดนัดสมมติ" };
  raw.prepare("UPDATE events SET content=? WHERE id=?").run(JSON.stringify(r.content), id);
  let run = (await (await call(env, s, { action: "view" })).json()).run;
  assert.equal(run.state, "returned"); assert.equal(run.note, "ขอพิกัดจุดนัดสมมติ");
  run = (await (await call(env, s, { action: "edit", rev: run.rev, facts: facts({ place: "จุดนัดสมมติ ใกล้ปั๊ม" }) })).json()).run;
  assert.equal(run.state, "pending"); assert.equal(run.note, "");
  r.content.submission.review = { state: "returned", note: "ขอพิกัดจุดนัดสมมติ" }; r.content.submission.cancelledAt = "2027-01-02T01:00:00.000Z";
  raw.prepare("UPDATE events SET content=?, status='archived' WHERE id=?").run(JSON.stringify(r.content), id);
  run = (await (await call(env, s, { action: "view" })).json()).run;
  assert.equal(run.state, "cancelled"); assert.equal(run.note, "", "an old note is not shown once the run is called off");
});

test("design: the sender's own look is kept and never changes the poster on the website", async () => {
  const { env, db, raw } = setup();
  const s = secretOf((await sendOne(env)).manage);
  const id = (await cat.adminList(db))[0].id, before = rowOf(raw, id);
  const run = (await (await call(env, s, { action: "view" })).json()).run;
  const r = await call(env, s, { action: "design", rev: run.rev, design: { theme: "stamp", palette: "ember" } });
  assert.equal(r.status, 200);
  const after = rowOf(raw, id);
  assert.equal(after.poster_key, before.poster_key); assert.equal(after.status, before.status);
  assert.equal(after.content.submission.design.theme, "stamp");
});

test("cancel: the run leaves the website at once and the queue cap frees; the link still shows it as called off", async () => {
  const { env, db, raw } = setup();
  const s = secretOf((await sendOne(env)).manage);
  const id = (await cat.adminList(db))[0].id;
  await cat.adminSetStatus(db, "owner", id, { status: "published" }, NOW);
  const r = await call(env, s, { action: "cancel" });
  assert.equal(r.status, 200);
  const run = (await r.json()).run;
  assert.equal(run.state, "cancelled"); assert.equal(run.publicUrl, null);
  assert.equal(rowOf(raw, id).status, "archived"); assert.ok(rowOf(raw, id).content.submission.cancelledAt);
  assert.equal((await cat.publicList(db, NOW)).length, 0);
  assert.equal((await call(env, s, { action: "edit", rev: run.rev, facts: facts({ place: "x" }) })).status, 400, "a called-off run can't be changed");
  assert.equal((await call(env, s, { action: "cancel" })).status, 200, "calling off twice is fine");
});

test("lost link: NORX issues a new one and the old one stops; links end 30 days after the run", async () => {
  const { env, db, raw } = setup();
  const s = secretOf((await sendOne(env)).manage);
  const id = (await cat.adminList(db))[0].id;
  const fresh = await issueLink(db, id, rowOf(raw, id).content, NOW);
  const old = await call(env, s, { action: "view" });
  assert.equal(old.status, 410); assert.equal((await old.json()).error, "REVOKED");
  assert.equal((await call(env, fresh, { action: "view" })).status, 200);
  const late = await call(env, fresh, { action: "view" }, { now: Date.parse("2027-02-10T00:00:00+07:00") });
  assert.equal(late.status, 410); assert.equal((await late.json()).error, "EXPIRED");
});

test("before migration 0017 is in the database the form still takes runs, just without a private link", async () => {
  const { env, raw } = setup();
  raw.exec("DROP TABLE event_manage_links; DROP TABLE event_submit_keys;");
  const r = await submit(env, sent(), { poster: { b: PNG, ext: "png", type: "image/png" } });
  assert.equal(r.status, 201); const out = await r.json();
  assert.equal(out.ok, true); assert.equal(out.manage, undefined); assert.equal(out.poster, "saved");
  assert.equal(raw.prepare("SELECT COUNT(*) n FROM events").get().n, 1);
});
