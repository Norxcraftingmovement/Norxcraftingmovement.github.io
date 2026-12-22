// MOVE KIDS 2026 added to the event system as a finished meetup (แมน 22 Dec 2026 "เพิ่ม").
import test from "node:test";
import assert from "node:assert/strict";
import * as cat from "../src/event-catalog.mjs";

function fakeDb() {
  const rows = [];
  return {
    rows,
    prepare(sql) {
      return {
        bind(...a) { this.a = a; return this; },
        async run() {
          if (/^INSERT INTO events/.test(sql.trim())) {
            if (!rows.some((r) => r.slug === this.a[0])) rows.push({ id: rows.length + 1, slug: this.a[0], status: "published", registration_open: 0, starts_at: this.a[1], content: this.a[2], capacity: null, poster_key: null, cover_key: null, updated_at: this.a[3], registrations: 0 });
          }
          return {};
        },
        async first() {
          if (/SELECT id FROM events WHERE slug/.test(sql)) return rows.find((r) => r.slug === this.a[0]) ? { id: rows.find((r) => r.slug === this.a[0]).id } : null;
          if (/FROM events e WHERE e.id/.test(sql)) return rows.find((r) => r.id === this.a[0]) || null;
          return null;
        },
      };
    },
  };
}

test("adds MOVE KIDS once, published, closed, with its old slug and no sign-ups", async () => {
  const db = fakeDb();
  const ev = await cat.adminAddMoveKids(db, "admin@test", Date.parse("2026-12-22T13:00:00Z"));
  assert.equal(ev.slug, "move-kids-2026");
  assert.equal(ev.status, "published");
  assert.equal(ev.registrationOpen, false);
  assert.equal(ev.registrations, 0);
  assert.equal(ev.content.title, "MOVE KIDS");
  assert.equal(ev.content.date, "2026-12-13");
  assert.equal(ev.startsAt, "2026-12-13T06:30:00+07:00");
  await cat.adminAddMoveKids(db, "admin@test");
  assert.equal(db.rows.length, 1);
});

test("MOVE KIDS details pass the normal meetup rules, so the edit form can save them", () => {
  const c = cat.cleanContent(cat.MOVE_KIDS_CONTENT);
  assert.equal(c.type, "event");
  assert.equal(c.kind, "trail");
  assert.equal(c.distanceKm, 14);
});

test("the after-run section can open for MOVE KIDS (its day has started)", () => {
  assert.equal(cat.afterOpen(cat.cleanContent(cat.MOVE_KIDS_CONTENT), Date.parse("2026-12-22T00:00:00Z")), true);
});
