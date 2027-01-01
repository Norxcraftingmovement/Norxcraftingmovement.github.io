// Fail closed if the Worker's declared environment, its DB label and the DB's own marker disagree.
export async function environmentGuard(env) {
  const e = env.ENVIRONMENT;
  if (!["staging", "production"].includes(e) || env.ORDERS_DB_LABEL !== e || !env.ORDERS_DB) return false;
  try {
    const row = await env.ORDERS_DB.prepare("SELECT value FROM meta WHERE key='environment'").first();
    return row?.value === e;
  } catch { return false; }
}

// Test-system events tables (30 Dec 2026, review P0): before the events tables are created or any intake or events write,
// the Worker must say it is staging, the events database must be labelled staging, the orders guard must pass, and the
// events database itself must carry the staging marker. Fails closed on anything else, production included.
export async function eventsStagingGuard(env) {
  if (env.ENVIRONMENT !== "staging" || env.EVENTS_DB_LABEL !== "staging" || !env.EVENTS_DB) return false;
  if (!(await environmentGuard(env))) return false;
  try {
    const row = await env.EVENTS_DB.prepare("SELECT value FROM meta WHERE key='environment'").first();
    return row?.value === "staging";
  } catch { return false; }
}

// [Claude] 1 Jan 2027. The live Journal writer intake (intake-access.mjs, writerLiveConfigured): before it reads or writes,
// the Worker must say it is production, the orders guard must pass, and the events database must carry its own marker
// meta.environment = "production" (made once by hand on the live norx-events at release). Fails closed on anything else,
// the test database included.
export async function eventsProductionGuard(env) {
  if (env.ENVIRONMENT !== "production" || !env.EVENTS_DB) return false;
  if (!(await environmentGuard(env))) return false;
  try {
    const row = await env.EVENTS_DB.prepare("SELECT value FROM meta WHERE key='environment'").first();
    return row?.value === "production";
  } catch { return false; }
}
