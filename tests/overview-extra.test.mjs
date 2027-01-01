import test from "node:test";
import assert from "node:assert/strict";
import { daysLeft, upcoming, eventState, isNorxRun } from "../admin-ui/overview-extra.mjs";

test("overview: days left counts Bangkok calendar days", () => {
  assert.equal(daysLeft("2026-12-18", "2026-12-18"), "วันนี้");
  assert.equal(daysLeft("2026-12-19", "2026-12-18"), "พรุ่งนี้");
  assert.equal(daysLeft("2027-02-07", "2026-12-18"), "อีก 51 วัน");
});

test("overview: upcoming keeps today and later, soonest first, no archived", () => {
  const ev = (id, date, status = "published", meetTime = "06:00") => ({ id, status, content: { date, meetTime } });
  const got = upcoming([ev(1, "2027-02-07"), ev(2, "2026-12-13"), ev(3, "2026-12-20"), ev(4, "2026-12-18", "archived"), ev(5, "2026-12-18", "draft")], "2026-12-18");
  assert.deepEqual(got.map((e) => e.id), [5, 3, 1]);
});

test("overview: a draft is flagged as not on the web yet", () => {
  assert.equal(eventState({ status: "draft" }).tone, "todo");
  assert.equal(eventState({ status: "published", registrationOpen: true }).text, "เปิดรับอยู่");
  assert.equal(eventState({ status: "published", registrationOpen: false }).text, "ปิดรับแล้ว");
});

test("overview: a club's Community Run is just on the web, with no NORX sign-up state (Brand Voice V1.0)", () => {
  assert.deepEqual(eventState({ status: "published", registrationOpen: false, content: { type: "other" } }), { text: "แสดงบนเว็บ", tone: "ok" });
  assert.equal(eventState({ status: "draft", content: { type: "other" } }).tone, "todo");
});

test("next runs box: races and other clubs' runs stay out, NORX runs stay in (แมน, 1 Jan 2027)", () => {
  assert.equal(isNorxRun({ content: { type: "race" } }), false);
  assert.equal(isNorxRun({ content: { type: "other" } }), false);
  assert.equal(isNorxRun({ content: { type: "event" } }), true);
  assert.equal(isNorxRun({ content: { type: "practice" } }), true);
  assert.equal(isNorxRun({ content: {} }), true);
});
