// [Claude] 28 Dec 2026: a Community Run that came in from Scout keeps its candidate ID and evidence in content.scout
// (Event Manager, admin only). The website must never show that block. Everything here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import * as cat from "../src/event-catalog.mjs";

function d1(s) {
  const stmt = (sql, a = []) => ({ bind: (...b) => stmt(sql, b), first: async () => s.prepare(sql).get(...a) ?? null,
    all: async () => ({ results: s.prepare(sql).all(...a) }), run: async () => ({ success: true, meta: { changes: s.prepare(sql).run(...a).changes } }) });
  return { prepare: (sql) => stmt(sql) };
}
function db() {
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) {
    if (f.startsWith("0007")) continue;
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  }
  return { raw: s, db: d1(s) };
}

test("Scout provenance stays private on every public read, and an edit keeps it", async () => {
  const { raw, db: D } = db();
  const content = { type: "other", source: "post", title: "วิ่งเช้า (สมมติ)", organizer: "คลับสมมติ", sourceUrl: "https://www.instagram.com/p/EXAMPLE1/", date: "2031-06-01",
    scout: { candidateId: "cand-1", receipt: "scout-test-1", evidence: [{ url: "https://www.instagram.com/p/EXAMPLE1/", sourceType: "primary" }] } };
  raw.prepare("INSERT INTO events(slug,status,registration_open,starts_at,content,created_at,updated_at) VALUES ('scout-2031-06-01-abc','published',0,'2031-06-01T06:00:00+07:00',?,'t','t')").run(JSON.stringify(content));
  const list = await cat.publicList(D), one = await cat.publicGet(D, "scout-2031-06-01-abc"), prev = await cat.adminPreview(D, 1);
  for (const v of [list[0], one, prev]) { assert.ok(v); assert.equal(v.content.scout, undefined); assert.doesNotMatch(JSON.stringify(v), /cand-1|scout-test-1/); }
  assert.equal(list[0].url, "https://www.instagram.com/p/EXAMPLE1/");
  const { scout, ...form } = content;
  const ed = await cat.adminUpdate(D, "owner", 1, { content: { ...form, title: "แก้ชื่อ" } });
  assert.equal(ed.content.scout.candidateId, "cand-1");
});
