// Batch 4 (แมน 23 Dec 2026): a NORX meetup needs a meet point and a time before it goes on the website or opens
// sign-ups; the meetup pages get their own phone bottom bar. Every value here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import * as cat from "../src/event-catalog.mjs";
import { assets } from "../src/generated/orders-admin-assets.mjs";

const db = () => {
  const s = new DatabaseSync(":memory:");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql") && !f.startsWith("0007")).sort())
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), first: async () => s.prepare(sql).get(...a) ?? null, all: async () => ({ results: s.prepare(sql).all(...a) }), run: async () => ({ meta: { changes: s.prepare(sql).run(...a).changes } }) });
  return { prepare: (q) => st(q) };
};
const NOW = Date.parse("2027-01-01T00:00:00+07:00");

test("missingForLive names the meet point and the time, nothing else", () => {
  assert.deepEqual(cat.missingForLive({ place: "ลานวัด", startTime: "06:30" }), []);
  assert.deepEqual(cat.missingForLive({ place: "ลานวัด", meetTime: "06:00" }), []);
  assert.deepEqual(cat.missingForLive({ place: "  ", startTime: "" }), ["จุดนัด", "เวลานัดหรือเวลาออกวิ่ง"]);
});

test("a meetup without a meet point or time cannot go on the website or open sign-ups", async () => {
  const D = db();
  const ev = await cat.adminCreate(D, "t", { slug: "test-b4-run", content: { type: "practice", title: "ทดสอบ", kind: "trail", date: "2027-01-17" } }, NOW);
  await assert.rejects(cat.adminSetStatus(D, "t", ev.id, { status: "published", registrationOpen: true }, NOW), /จุดนัด และ เวลานัดหรือเวลาออกวิ่ง/);
  await assert.rejects(cat.adminSetStatus(D, "t", ev.id, { status: "published" }, NOW), /ก่อนขึ้นเว็บ/);
  await cat.adminUpdate(D, "t", ev.id, { slug: "test-b4-run", content: { type: "practice", title: "ทดสอบ", kind: "trail", date: "2027-01-17", place: "ลานวัด", startTime: "06:30" } }, NOW);
  const live = await cat.adminSetStatus(D, "t", ev.id, { status: "published", registrationOpen: true }, NOW);
  assert.equal(live.status, "published"); assert.equal(live.registrationOpen, true);
});

test("a club run (Community Run) still goes on the website with only its post", async () => {
  const D = db();
  const ev = await cat.adminCreate(D, "t", { slug: "group-2027-01-17", content: { type: "other", title: "นัดคลับ", organizer: "คลับทดสอบ", sourceUrl: "https://example.test/p", date: "2027-01-17" } }, NOW);
  assert.equal((await cat.adminSetStatus(D, "t", ev.id, { status: "published" }, NOW)).status, "published");
});

test("meetup pages get the meetup bottom bar; shirt pages keep theirs", () => {
  const em = assets["event-manager.html"].text, orders = assets["orders.html"].text;
  assert.match(em, /class="daily-nav ev"/); assert.match(em, /href="\/admin\/checkin\/">เช็กอิน</);
  assert.match(orders, /class="daily-nav"/); assert.match(orders, /href="\/admin\/packing\/">แพ็ก</);
  assert.match(em, /id="dup"[^>]*>ทำซ้ำนัดนี้</); assert.match(em, /id="go-live"/);
  assert.doesNotMatch(em + assets["event-manager-app.mjs"].text, /[→←↗↓]/);
});
