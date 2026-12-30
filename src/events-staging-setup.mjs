// [Claude] 30 Dec 2026. TEST system only: the events tables live in the staging database and are created here on first
// use, so the owner has no database step (แมน: "ทำให้ผมทำขั้นตอนน้อยที่สุด"). Each migration runs once, in order, as one
// all-or-nothing batch, and is recorded in events_schema_applied. Never runs in production (see the caller's guard).
import { EVENTS_SCHEMA } from "./generated/events-staging-schema.mjs";
let done = false;
export async function ensureEventsSchema(db) {
  if (done) return;
  await db.prepare("CREATE TABLE IF NOT EXISTS events_schema_applied (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)").run();
  const have = new Set((await db.prepare("SELECT name FROM events_schema_applied").all()).results.map((r) => r.name));
  // A database made by hand (the SQL file pasted in the console) has tables but no record. Review round 2 (P1): check each
  // migration's own objects. All there: record it as existing. None there: make it. Some there: stop (fails closed)
  // rather than guess, so a half-made database is never marked done.
  const handMade = !have.size && !!(await db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type='table' AND name='events'").first());
  for (const m of EVENTS_SCHEMA) {
    if (have.has(m.name)) continue;
    if (handMade) {
      const found = await present(db, m.objects || []);
      if (found === "all") { await db.prepare("INSERT OR IGNORE INTO events_schema_applied(name, applied_at) VALUES (?1, ?2)").bind(m.name, "existing").run(); continue; }
      if (found === "some") throw new Error("events schema partly made by hand: " + m.name);
    }
    await db.batch([...m.statements.map((s) => db.prepare(s)), db.prepare("INSERT INTO events_schema_applied(name, applied_at) VALUES (?1, ?2)").bind(m.name, new Date().toISOString())]);
  }
  done = true;
}
export const resetEventsSchemaFlag = () => { done = false; };
async function present(db, objects) {
  if (!objects.length) return "none";
  let n = 0;
  for (const o of objects) {
    const ok = o.type === "column"
      ? !!(await db.prepare("SELECT 1 AS x FROM pragma_table_info(?1) WHERE name=?2").bind(o.table, o.name).first())
      : !!(await db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type=?1 AND name=?2").bind(o.type, o.name).first());
    if (ok) n++;
  }
  return n === objects.length ? "all" : n ? "some" : "none";
}
