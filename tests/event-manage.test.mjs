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
// D1 stand-in. batch() runs its statements in one transaction, all at once, as D1 does (o.noBatch: a database without it).
function d1(s, o = {}) {
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), first: async () => s.prepare(sql).get(...a) ?? null, all: async () => ({ results: s.prepare(sql).all(...a) }),
    run: async () => ({ meta: { changes: s.prepare(sql).run(...a).changes } }), runNow: () => ({ meta: { changes: s.prepare(sql).run(...a).changes } }) });
  const db = { prepare: (sql) => st(sql) };
  if (!o.noBatch) db.batch = async (list) => { s.exec("BEGIN"); try { const out = list.map((x) => x.runNow()); s.exec("COMMIT"); return out; } catch (e) { s.exec("ROLLBACK"); throw e; } };
  return db;
}
function setup(o = {}) {
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) {
    if (f.startsWith("0007")) continue;
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  }
  const files = new Map(), clock = { t: NOW };
  const obj = (k) => { const f = files.get(k); return f ? { body: f.b, size: f.b.length, uploaded: f.uploaded, httpMetadata: f.m.httpMetadata, customMetadata: f.m.customMetadata || {} } : null; };
  const bucket = { put: async (k, b, m = {}) => { if (o.failPut) throw new Error("down"); files.set(k, { b, m, uploaded: new Date(clock.t) }); },
    get: async (k) => obj(k), head: async (k) => obj(k), delete: async (k) => { files.delete(k); } };
  const env = { EVENTS_DB: d1(s, o), REGISTRATION_LIMITER: { limit: async () => ({ success: true }) }, MEDIA_BUCKET: bucket };
  return { env, db: env.EVENTS_DB, raw: s, files, clock };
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

// ---------- Luna review, 2 Jan 2027 (round 1 HOLD): regression tests from her repro, turned into what must hold ----------
import { shareMediaFetch, shareKey } from "../src/event-share-image.mjs";
const callForm = (env, secret, body, files, { now = NOW } = {}) => manageFetch(new Request(PROD + "/api/events/manage", {
  method: "POST", headers: { Origin: PROD, "CF-Connecting-IP": "203.0.113.9", Authorization: "Bearer " + secret }, body: form(body, files) }), env, { now });
const viewRun = async (env, s, now = NOW) => (await (await call(env, s, { action: "view" }, { now })).json()).run;
const activeLinks = (raw, id) => raw.prepare("SELECT COUNT(*) n FROM event_manage_links WHERE revoked_at IS NULL" + (id ? " AND event_id=" + Number(id) : "")).get().n;
const JPG2 = new Uint8Array([255, 216, 255, 225, 9, 9, 9, 9, 255, 217]);
const shareGet = (env, slug) => shareMediaFetch(new Request(PROD + "/media/events/e/" + slug + "/share"), env);

test("review 1: a changed date and place take the old poster and link picture off; a redrawn studio poster replaces them", async () => {
  // Without a new poster: the old one is hidden (kept for NORX, not public) and the old link picture is not served.
  { const { env, db, raw, files, clock } = setup();
    const s = secretOf((await sendOne(env)).manage), id = (await cat.adminList(db))[0].id, slug = rowOf(raw, id).slug, old = rowOf(raw, id).poster_key;
    await cat.adminSetStatus(db, "owner", id, { status: "published" }, NOW + 1000);
    clock.t = NOW + 1500; await env.MEDIA_BUCKET.put(shareKey(slug), JPG, { customMetadata: { v: "a".repeat(64) } }); // drawn from the old facts
    assert.equal((await shareGet(env, slug)).status, 200);
    const run = await viewRun(env, s, NOW + 2000);
    const r = await call(env, s, { action: "edit", rev: run.rev, facts: facts({ date: "2027-01-12", place: "จุดนัดใหม่สมมติ" }) }, { now: NOW + 2000 });
    assert.equal(r.status, 200); const after = (await r.json()).run;
    assert.equal(after.hasPoster, false); assert.equal(after.posterHidden, true);
    await cat.adminSetStatus(db, "owner", id, { status: "published" }, NOW + 3000);
    const pub = await cat.publicGet(db, slug, NOW + 3000);
    assert.equal(pub.posterKey, null, "the poster with the old date is not shown after the new check");
    assert.equal(rowOf(raw, id).content.submission.posterHidden.key, old, "kept for NORX to look at");
    assert.ok(files.has(old)); assert.equal(files.has(shareKey(slug)), false, "old link picture deleted");
    clock.t = NOW + 1500; await env.MEDIA_BUCKET.put(shareKey(slug), JPG, { customMetadata: { v: "a".repeat(64) } }); // a copy left behind
    assert.equal((await shareGet(env, slug)).status, 404, "a link picture older than the change is never served"); }
  // With the studio poster drawn again from the new facts: it replaces the old one; the old file is deleted.
  { const { env, db, raw, files } = setup();
    const s = secretOf((await sendOne(env)).manage), id = (await cat.adminList(db))[0].id, slug = rowOf(raw, id).slug, old = rowOf(raw, id).poster_key;
    await cat.adminSetStatus(db, "owner", id, { status: "published" }, NOW + 1000);
    const run = await viewRun(env, s, NOW + 2000);
    const r = await callForm(env, s, { action: "edit", rev: run.rev, facts: facts({ date: "2027-01-12" }) }, { poster: { b: JPG2, ext: "jpg", type: "image/jpeg" } }, { now: NOW + 2000 });
    assert.equal(r.status, 200);
    const row = rowOf(raw, id); assert.notEqual(row.poster_key, old); assert.equal(files.has(old), false);
    assert.equal(row.status, "draft", "the new poster waits for NORX's check with the new facts");
    await cat.adminSetStatus(db, "owner", id, { status: "published" }, NOW + 3000);
    assert.equal((await cat.publicGet(db, slug, NOW + 3000)).posterKey, row.poster_key);
    const share = await shareGet(env, slug); assert.equal(share.status, 302, "until a new link picture is drawn, the new poster stands in"); }
  // A change that is not on the poster (the post link) keeps the poster.
  { const { env, db, raw } = setup();
    const s = secretOf((await sendOne(env)).manage), id = (await cat.adminList(db))[0].id, old = rowOf(raw, id).poster_key;
    const run = await viewRun(env, s);
    await call(env, s, { action: "edit", rev: run.rev, facts: facts({ sourceUrl: "https://www.facebook.com/example-test" }) }, { now: NOW + 1000 });
    assert.equal(rowOf(raw, id).poster_key, old); }
  // An own (club) poster is never swapped for a studio drawing: it is taken off instead.
  { const { env, db, raw } = setup();
    const s = secretOf((await sendOne(env, { posterFrom: "own" })).manage), id = (await cat.adminList(db))[0].id;
    const run = await viewRun(env, s); assert.equal(run.posterFrom, "own");
    await callForm(env, s, { action: "edit", rev: run.rev, facts: facts({ date: "2027-01-12" }) }, { poster: { b: JPG2, ext: "jpg", type: "image/jpeg" } }, { now: NOW + 1000 });
    assert.equal(rowOf(raw, id).poster_key, null); }
});

test("review 2: a run its sender called off can't go back on the website by a normal status change (stale admin tab)", async () => {
  const { env, db, raw } = setup();
  const s = secretOf((await sendOne(env)).manage), id = (await cat.adminList(db))[0].id;
  await cat.adminSetStatus(db, "owner", id, { status: "published" }, NOW + 1000);
  assert.equal((await call(env, s, { action: "cancel" }, { now: NOW + 2000 })).status, 200);
  await assert.rejects(cat.adminSetStatus(db, "owner", id, { status: "published" }, NOW + 3000), (e) => e instanceof cat.EventInputError && e.message === cat.SENDER_CANCELLED);
  await assert.rejects(cat.adminSetStatus(db, "owner", id, { status: "draft" }, NOW + 3000), cat.EventInputError);
  assert.equal(rowOf(raw, id).status, "archived");
  assert.equal(await cat.publicGet(db, rowOf(raw, id).slug, NOW + 3000), null);
  assert.equal((await viewRun(env, s, NOW + 3000)).state, "cancelled");
  assert.equal((await cat.adminSetStatus(db, "owner", id, { status: "archived" }, NOW + 4000)).status, "archived", "archiving stays allowed");
});

test("review 3: two link requests at the same moment leave exactly one working link (with and without batch)", async () => {
  for (const noBatch of [false, true]) {
    const { env, db, raw } = setup({ noBatch });
    await sendOne(env); const id = (await cat.adminList(db))[0].id, content = rowOf(raw, id).content;
    const got = await Promise.allSettled([issueLink(db, id, content, NOW + 1000), issueLink(db, id, content, NOW + 1000), issueLink(db, id, content, NOW + 1000)]);
    assert.equal(activeLinks(raw, id), 1, noBatch ? "the unique index holds without batch" : "batch keeps one");
    const ok = got.filter((g) => g.status === "fulfilled").map((g) => g.value);
    const working = []; for (const sec of ok) if ((await call(env, sec, { action: "view" }, { now: NOW + 2000 })).status === 200) working.push(sec);
    assert.equal(working.length, 1);
  }
});

test("review 3: a retry of the first send can't undo NORX's new link; a real lost answer still gets a working link", async () => {
  const { env, db, raw } = setup();
  const first = await sendOne(env); const id = (await cat.adminList(db))[0].id;
  // Lost answer: the same key gets a new link, one run, one working link, and it can retry again.
  const b = await sendOne(env); assert.equal(b.again, true);
  const c = await sendOne(env); assert.equal(c.again, true);
  assert.equal(raw.prepare("SELECT COUNT(*) n FROM events").get().n, 1); assert.equal(activeLinks(raw, id), 1);
  assert.equal((await call(env, secretOf(c.manage), { action: "view" })).status, 200);
  assert.equal((await call(env, secretOf(first.manage), { action: "view" })).status, 410);
  // NORX issues a new link (the sender lost theirs): the old send's retry gets the run's news, not a link.
  const replacement = await issueLink(db, id, rowOf(raw, id).content, NOW + 1000);
  const r = await submit(env, sent(), {}, NOW + 2000); assert.equal(r.status, 201);
  const out = await r.json(); assert.equal(out.manage, undefined); assert.equal(out.linkMoved, true);
  assert.equal((await call(env, replacement, { action: "view" }, { now: NOW + 3000 })).status, 200, "NORX's link still works");
  assert.equal(activeLinks(raw, id), 1);
});

test("review 3: a send that stopped half way is picked up by its retry, with no second run", async () => {
  // Stopped after keeping the key, before the run was saved: after 2 minutes the retry makes the run.
  { const { env, raw } = setup();
    raw.prepare("INSERT INTO event_submit_keys(key_hash,event_id,created_at) VALUES (?,NULL,?)").run(await sha256("send:" + KEY), new Date(NOW).toISOString());
    assert.equal((await submit(env, sent(), {}, NOW + 30e3)).status, 409, "still being saved: wait");
    const r = await submit(env, sent(), {}, NOW + 3 * 60e3); assert.equal(r.status, 201); assert.ok((await r.json()).manage);
    assert.equal(raw.prepare("SELECT COUNT(*) n FROM events").get().n, 1); }
  // Stopped after the run was saved, before the key was tied to it: the retry finds the run by the key's hash.
  { const { env, db, raw } = setup();
    const kh = await sha256("send:" + KEY);
    raw.prepare("INSERT INTO event_submit_keys(key_hash,event_id,created_at) VALUES (?,NULL,?)").run(kh, new Date(NOW).toISOString());
    await cat.publicSubmit(db, sent(), NOW, { sendKey: kh });
    const r = await submit(env, sent(), {}, NOW + 3 * 60e3); assert.equal(r.status, 201); const out = await r.json();
    assert.ok(out.manage); assert.equal(raw.prepare("SELECT COUNT(*) n FROM events").get().n, 1);
    assert.equal((await call(env, secretOf(out.manage), { action: "view" }, { now: NOW + 4 * 60e3 })).status, 200); }
  // Stopped after the run was saved and tied, before its link was handed out: the retry hands one out.
  { const { env, db, raw } = setup();
    const kh = await sha256("send:" + KEY);
    const made = await cat.publicSubmit(db, sent(), NOW, { sendKey: kh });
    raw.prepare("INSERT INTO event_submit_keys(key_hash,event_id,created_at) VALUES (?,?,?)").run(kh, made.id, new Date(NOW).toISOString());
    assert.equal((await submit(env, sent(), {}, NOW + 20e3)).status, 409, "the first send may still be finishing");
    const r = await submit(env, sent(), {}, NOW + 3 * 60e3); const out = await r.json();
    assert.ok(out.manage); assert.equal(activeLinks(raw, made.id), 1); }
  // A send whose pictures fail still saves the run and its link; no clear-text secret is kept anywhere.
  { const { env, raw } = setup({ failPut: true });
    const out = await sendOne(env, {}, { poster: { b: PNG, ext: "png", type: "image/png" }, photo: { b: JPG, ext: "jpg", type: "image/jpeg" } });
    assert.equal(out.poster, "failed"); assert.equal(out.photo, "failed");
    const dump = JSON.stringify([raw.prepare("SELECT * FROM events").all(), raw.prepare("SELECT * FROM event_manage_links").all(), raw.prepare("SELECT * FROM event_submit_keys").all()]);
    assert.ok(!dump.includes(secretOf(out.manage)) && !dump.includes(KEY), "no secret and no raw send key in the database"); }
});

test("review 4: moving the run moves the link's end (30 days after the latest date), both ways", async () => {
  const { env, raw } = setup();
  const s = secretOf((await sendOne(env)).manage);
  let run = await viewRun(env, s);
  assert.equal((await call(env, s, { action: "edit", rev: run.rev, facts: facts({ date: "2027-03-10" }) }, { now: NOW + 1000 })).status, 200);
  const end = Date.parse("2027-03-10T23:59:59+07:00") + 30 * 86400e3;
  assert.equal((await call(env, s, { action: "view" }, { now: Date.parse("2027-02-11T00:00:00+07:00") })).status, 200, "still works after the old end");
  assert.equal((await call(env, s, { action: "view" }, { now: end })).status, 410);
  assert.equal((await call(env, s, { action: "view" }, { now: end - 1 })).status, 200, "boundary: works up to the last moment");
  assert.equal(raw.prepare("SELECT expires_at FROM event_manage_links WHERE revoked_at IS NULL").get().expires_at, new Date(end).toISOString(), "stored end follows in the same save");
  run = await viewRun(env, s, NOW + 2000);
  assert.equal((await call(env, s, { action: "edit", rev: run.rev, facts: facts({ date: "2027-01-05" }) }, { now: NOW + 3000 })).status, 200);
  const back = Date.parse("2027-01-05T23:59:59+07:00") + 30 * 86400e3;
  assert.equal((await call(env, s, { action: "view" }, { now: back })).status, 410, "moved earlier: ends earlier");
  assert.equal((await call(env, s, { action: "view" }, { now: back - 1 })).status, 200);
});

test("review 5: a new background photo saved with the look opens on another device and never touches the public poster", async () => {
  const { env, db, raw, files } = setup();
  const s = secretOf((await sendOne(env, {}, { poster: { b: PNG, ext: "png", type: "image/png" }, photo: { b: JPG, ext: "jpg", type: "image/jpeg" } })).manage);
  const id = (await cat.adminList(db))[0].id, before = rowOf(raw, id), oldPhoto = before.content.submission.photoKey;
  await cat.adminSetStatus(db, "owner", id, { status: "published" }, NOW + 1000);
  const run = await viewRun(env, s, NOW + 2000);
  const r = await callForm(env, s, { action: "design", rev: run.rev, design: { theme: "stamp", photoKind: "upload", focus: 0.4 } }, { photo: { b: JPG2, ext: "jpg", type: "image/jpeg" } }, { now: NOW + 2000 });
  assert.equal(r.status, 200);
  // "Another device": only the link, nothing from the first browser.
  const other = await viewRun(env, s, NOW + 3000);
  assert.equal(other.design.photoKind, "upload"); assert.equal(other.hasPhoto, true);
  const p = await call(env, s, { action: "photo" }, { now: NOW + 3000 });
  assert.deepEqual(new Uint8Array(await p.arrayBuffer()), JPG2, "the new picture, not the first one");
  const after = rowOf(raw, id);
  assert.equal(after.poster_key, before.poster_key); assert.equal(after.status, "published");
  assert.equal((await cat.publicGet(db, after.slug, NOW + 3000)).posterKey, before.poster_key, "public poster unchanged");
  assert.equal(files.has(oldPhoto), false, "the replaced private photo is deleted");
  assert.ok(!JSON.stringify(await cat.publicList(db, NOW + 3000)).includes("source-"));
  // A look that claims an own photo with none kept is saved as no photo.
  const { env: e2 } = setup();
  const s2 = secretOf((await sendOne(e2)).manage), run2 = await viewRun(e2, s2);
  const r2 = await call(e2, s2, { action: "design", rev: run2.rev, design: { theme: "grid", photoKind: "upload" } });
  assert.equal((await r2.json()).run.design.photoKind, "none");
  // An old page can't save its photo over a newer change, and leaves no file behind.
  const { env: e3, files: f3 } = setup();
  const s3 = secretOf((await sendOne(e3)).manage), run3 = await viewRun(e3, s3), n = f3.size;
  await call(e3, s3, { action: "design", rev: run3.rev, design: { theme: "grid" } }, { now: NOW + 1000 });
  const stale = await callForm(e3, s3, { action: "design", rev: run3.rev, design: { photoKind: "upload" } }, { photo: { b: JPG2, ext: "jpg", type: "image/jpeg" } }, { now: NOW + 2000 });
  assert.equal(stale.status, 409); assert.equal(f3.size, n);
});

// ---------- Luna review round 2 (2 Jan 2027): two more repros, turned into what must hold ----------
import { shareAdminFetch } from "../src/event-share-image.mjs";
import { clubOg } from "../events/event-view.mjs";
const putShare = (env, slug, rev) => shareAdminFetch(new Request(PROD + "/admin/events/share-image/" + slug, { method: "PUT", body: JPG,
  headers: { Origin: PROD, "Content-Type": "image/jpeg", "X-Share-V": "b".repeat(64), "X-Share-Rev": rev } }), env);

test("round 2, repro 1: a status change from a page that saw an older version is refused (stale admin tab)", async () => {
  const { env, db, raw } = setup();
  const s = secretOf((await sendOne(env)).manage), id = (await cat.adminList(db))[0].id;
  const seen = (await cat.adminGet(db, id)).updatedAt; // the admin opens the run: 10 Jan
  const run = await viewRun(env, s);
  assert.equal((await call(env, s, { action: "edit", rev: run.rev, facts: facts({ date: "2027-01-12" }) }, { now: NOW + 1000 })).status, 200);
  await assert.rejects(cat.adminSetStatus(db, "owner", id, { status: "published", rev: seen }, NOW + 2000), (e) => e instanceof cat.EventStaleError);
  assert.equal(rowOf(raw, id).status, "draft", "the new date is not published unseen");
  const fresh = (await cat.adminGet(db, id)).updatedAt;
  assert.equal((await cat.adminSetStatus(db, "owner", id, { status: "published", rev: fresh }, NOW + 3000)).status, "published");
});

test("round 2, repro 2: a link picture drawn before the date moved is refused on save and never served", async () => {
  const { env, db, raw } = setup();
  const s = secretOf((await sendOne(env)).manage), id = (await cat.adminList(db))[0].id, slug = rowOf(raw, id).slug;
  await cat.adminSetStatus(db, "owner", id, { status: "published", rev: (await cat.adminGet(db, id)).updatedAt }, NOW + 1000);
  const pageOld = clubOg((await cat.publicList(db, NOW + 1000)).find((e) => e.slug === slug)); // the owner's page: 10 Jan
  assert.ok(pageOld.rev);
  // Saved while still current: served.
  assert.equal((await putShare(env, slug, pageOld.rev)).status, 200);
  assert.equal((await shareGet(env, slug)).status, 200);
  // The sender moves the run to 12 Jan; NORX checks and publishes again.
  const run = await viewRun(env, s, NOW + 2000);
  assert.equal((await call(env, s, { action: "edit", rev: run.rev, facts: facts({ date: "2027-01-12" }) }, { now: NOW + 2000 })).status, 200);
  await cat.adminSetStatus(db, "owner", id, { status: "published", rev: (await cat.adminGet(db, id)).updatedAt }, NOW + 3000);
  // The old tab's picture (10 Jan) arrives after the move: refused, and nothing old is served.
  const late = await putShare(env, slug, pageOld.rev);
  assert.equal(late.status, 409); assert.equal((await late.json()).error, "STALE");
  assert.notEqual((await shareGet(env, slug)).status, 200, "no 10 Jan picture on the public link");
  // Even a picture saved with the old version straight into storage is not served, and the owner's page is told to redraw.
  await env.MEDIA_BUCKET.put(shareKey(slug), JPG, { customMetadata: { v: "b".repeat(64), rev: pageOld.rev } });
  assert.notEqual((await shareGet(env, slug)).status, 200);
  assert.equal((await (await shareAdminFetch(new Request(PROD + "/admin/events/share-image/" + slug), env)).json()).v, null);
  // The page opened now (12 Jan) carries the new version; its picture is accepted and served.
  const pageNew = clubOg((await cat.publicList(db, NOW + 3000)).find((e) => e.slug === slug));
  assert.notEqual(pageNew.rev, pageOld.rev);
  assert.equal((await putShare(env, slug, pageNew.rev)).status, 200);
  assert.equal((await shareGet(env, slug)).status, 200);
  assert.ok(!JSON.stringify(await cat.publicList(db, NOW + 3000)).includes("someone-test"), "the version is built from public facts only");
});

test("a sender's edit keeps what NORX added: club page, end time, join note, fee and note (Codex review on #149)", async () => {
  const { env, db, raw } = setup();
  const out = await sendOne(env), s = secretOf(out.manage);
  const id = (await cat.adminList(db))[0].id;
  const row = rowOf(raw, id);
  const added = { organizerUrl: "https://example.com/club-test", endTime: "07:30", joinHow: "ทักเพจคลับสมมติ", fee: 0, note: "มีน้ำให้ที่จุดจบ" };
  raw.prepare("UPDATE events SET content=?2 WHERE id=?1").run(id, JSON.stringify({ ...row.content, ...added }));
  const run = (await (await call(env, s, { action: "view" })).json()).run;
  const edit = await call(env, s, { action: "edit", rev: run.rev, facts: facts({ title: "Sunday Long Run สมมติ ใหม่" }) });
  assert.equal(edit.status, 200);
  const after = rowOf(raw, id).content;
  assert.equal(after.title, "Sunday Long Run สมมติ ใหม่");
  for (const [k, v] of Object.entries(added)) assert.deepEqual(after[k], v, k + " kept");
});
