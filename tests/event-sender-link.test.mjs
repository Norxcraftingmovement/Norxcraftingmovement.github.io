// [Claude] 2 Jan 2027: NORX's side of a sender's private link (Poster Studio handover). Every value is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "../src/orders-admin-worker.mjs";
import { setup, d1, call, markStagingEvents } from "./helpers/orders-env.mjs";
import { sha256 } from "../src/event-manage-link.mjs";

function eventsDb() {
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) {
    if (f.startsWith("0007")) continue;
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  }
  markStagingEvents(s); return s;
}
const sent = { type: "other", source: "chat", title: "ซ้อมยาวสมมติ", organizer: "กลุ่มวิ่งสมมติ", sourceUrl: "", kind: "road", date: "2027-01-10", startTime: "05:30",
  distanceKm: 16, place: "จุดนัดสมมติ", area: "เทิง", submission: { contact: "LINE: someone-test", at: "2027-01-02T01:00:00.000Z" } };
async function env() {
  const e = await setup(), s = eventsDb(); e.env.EVENTS_DB = d1(s);
  s.prepare("INSERT INTO events(slug,status,registration_open,starts_at,content,capacity,created_at,updated_at,updated_by) VALUES ('sent-2027-01-10-abc123','draft',0,'2027-01-10T05:30:00+07:00',?,NULL,'t','t','public-form')").run(JSON.stringify(sent));
  s.prepare("INSERT INTO events(slug,status,registration_open,starts_at,content,capacity,created_at,updated_at,updated_by) VALUES ('norx-run','draft',0,'2027-01-10T05:30:00+07:00',?,NULL,'t','t','owner')").run(JSON.stringify({ ...sent, submission: undefined }));
  return { ...e, s };
}

test("ask the sender for more: the note is kept, the run stays a draft; clearing removes it", async () => {
  const { env: E, ctx, s } = await env();
  let r = await call(worker, E, ctx, "/api/admin/event-manager/1/sender-review", { method: "POST", body: { state: "returned", note: "ขอพิกัดจุดนัด" } });
  let d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d));
  assert.equal(d.event.status, "draft"); assert.equal(d.event.content.submission.review.state, "returned"); assert.equal(d.event.content.submission.review.note, "ขอพิกัดจุดนัด");
  assert.equal(d.event.content.submission.contact, "LINE: someone-test", "who sent it is kept");
  r = await call(worker, E, ctx, "/api/admin/event-manager/1/sender-review", { method: "POST", body: { state: "rejected", note: "" } });
  assert.equal(r.status, 400, "a note is needed");
  r = await call(worker, E, ctx, "/api/admin/event-manager/1/sender-review", { method: "POST", body: { state: "clear" } });
  d = await r.json(); assert.equal(d.event.content.submission.review, undefined);
  s.prepare("UPDATE events SET status='published' WHERE id=1").run();
  r = await call(worker, E, ctx, "/api/admin/event-manager/1/sender-review", { method: "POST", body: { state: "returned", note: "x" } });
  assert.equal(r.status, 400, "only while the run is not on the website");
  r = await call(worker, E, ctx, "/api/admin/event-manager/2/sender-review", { method: "POST", body: { state: "returned", note: "x" } });
  assert.equal(r.status, 400, "NORX's own runs have no sender");
});

test("new link for a sender who lost theirs: shown once, only its hash kept, the older link revoked", async () => {
  const { env: E, ctx, s } = await env();
  let r = await call(worker, E, ctx, "/api/admin/event-manager/1/sender-link", { method: "POST", body: {} });
  let d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d));
  assert.match(d.link, /^https:\/\/norxcraftingmovement\.com\/events\/manage\/#k=[A-Za-z0-9_-]{43}$/);
  const first = d.link.split("#k=")[1];
  r = await call(worker, E, ctx, "/api/admin/event-manager/1/sender-link", { method: "POST", body: {} }); d = await r.json();
  const rows = s.prepare("SELECT token_hash,revoked_at FROM event_manage_links WHERE event_id=1 ORDER BY created_at, rowid").all();
  assert.equal(rows.length, 2); assert.equal(rows[0].token_hash, await sha256(first)); assert.ok(rows[0].revoked_at); assert.equal(rows[1].revoked_at, null);
  assert.ok(!JSON.stringify(rows).includes(first));
  r = await call(worker, E, ctx, "/api/admin/event-manager/2/sender-link", { method: "POST", body: {} });
  assert.equal(r.status, 400);
});

test("admin page: sender controls exist; no arrows, no จัด", () => {
  const html = readFileSync(new URL("../admin-ui/event-manager.html", import.meta.url), "utf8");
  for (const id of ["sent-return", "sent-fail", "sent-clear", "sender-new", "sender-link", "sent-revision"]) assert.match(html, new RegExp('id="' + id + '"'));
  const part = html.slice(html.indexOf('id="sent-box"'), html.indexOf('id="ready"'));
  assert.doesNotMatch(part, /จัด|[→←↗↓]/);
});

// Luna review, 2 Jan 2027 (round 1 HOLD), admin repro turned into what must hold.
test("review 2: a run its sender called off stays off; the normal status button (or an old tab) can't publish it", async () => {
  const { env: E, ctx, s } = await env();
  const c = { ...sent, submission: { ...sent.submission, cancelledAt: "2027-01-02T01:00:00.000Z" } };
  s.prepare("UPDATE events SET status='archived',content=? WHERE id=1").run(JSON.stringify(c));
  for (const status of ["published", "draft"]) {
    const r = await call(worker, E, ctx, "/api/admin/event-manager/1/status", { method: "POST", body: { status } });
    const d = await r.json();
    assert.equal(r.status, 400, JSON.stringify(d)); assert.match(JSON.stringify(d), /ยกเลิก/);
  }
  assert.equal(s.prepare("SELECT status FROM events WHERE id=1").get().status, "archived");
  const ok = await call(worker, E, ctx, "/api/admin/event-manager/1/status", { method: "POST", body: { status: "archived" } });
  assert.equal(ok.status, 200, "archiving it stays allowed");
  // A NORX run (no sender) is untouched by this rule.
  const norx = await call(worker, E, ctx, "/api/admin/event-manager/2/status", { method: "POST", body: { status: "archived" } });
  assert.equal(norx.status, 200);
});

test("review 3: a new link from NORX leaves exactly one working link, even when asked twice at once", async () => {
  const { env: E, ctx, s } = await env();
  const [a, b] = await Promise.all([1, 2].map(() => call(worker, E, ctx, "/api/admin/event-manager/1/sender-link", { method: "POST", body: {} })));
  assert.equal(a.status, 200); assert.equal(b.status, 200);
  assert.equal(s.prepare("SELECT COUNT(*) n FROM event_manage_links WHERE revoked_at IS NULL").get().n, 1);
  assert.throws(() => s.prepare("INSERT INTO event_manage_links(token_hash,event_id,created_at,expires_at) VALUES (?,1,'t','t')").run("f".repeat(64)), /UNIQUE/, "the database itself refuses a second working link");
});
