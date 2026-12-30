// [Claude] 30 Dec 2026. TEST system only: the events tables live in the staging database and are created here on first
// use, so the owner has no database step (แมน: "ทำให้ผมทำขั้นตอนน้อยที่สุด"). Each migration runs once, in order, as one
// all-or-nothing batch, and is recorded in events_schema_applied. Never runs in production (see the caller's guard).
import { EVENTS_SCHEMA } from "./generated/events-staging-schema.mjs";
let done = false;
export async function ensureEventsSchema(db) {
  if (done) return;
  await db.prepare("CREATE TABLE IF NOT EXISTS events_schema_applied (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)").run();
  const have = new Set((await db.prepare("SELECT name FROM events_schema_applied").all()).results.map((r) => r.name));
  // Tables already made by hand (the SQL file pasted in the console): record them as done instead of making them again.
  if (!have.size && await db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type='table' AND name='events'").first()) {
    await db.batch(EVENTS_SCHEMA.map((m) => db.prepare("INSERT OR IGNORE INTO events_schema_applied(name, applied_at) VALUES (?1, ?2)").bind(m.name, "existing")));
    done = true; return;
  }
  for (const m of EVENTS_SCHEMA) {
    if (have.has(m.name)) continue;
    await db.batch([...m.statements.map((s) => db.prepare(s)), db.prepare("INSERT INTO events_schema_applied(name, applied_at) VALUES (?1, ?2)").bind(m.name, new Date().toISOString())]);
  }
  done = true;
}
export const resetEventsSchemaFlag = () => { done = false; };
