// Writes the production Wrangler config for the Orders Admin Worker (norx-orders) used by
// .github/workflows/deploy-orders-admin.yml. Mirrors the hand-run packages of 11 Dec 2026:
// D1 ORDERS_DB, keep_vars (dashboard variables and secrets stay), no routes (routes stay as they are).
// Since the stats page (12 Dec 2026): also D1 EVENTS_DB (norx-events, used only for COUNT of MOVE KIDS sign-ups) and the
// plain variable CF_ACCOUNT_ID (for the Web Analytics query). The token itself is a dashboard secret, never in this file.
import { writeFileSync } from "node:fs";

const out = process.argv[2];
const { WORKER_NAME, ORDERS_D1_NAME, ORDERS_D1_ID, EVENTS_D1_NAME, EVENTS_D1_ID, CLOUDFLARE_ACCOUNT_ID, EVENT_MEDIA_BUCKET } = process.env;
if (!out || !WORKER_NAME || !ORDERS_D1_NAME || !ORDERS_D1_ID) {
  console.error("usage: WORKER_NAME=.. ORDERS_D1_NAME=.. ORDERS_D1_ID=.. node write-orders-admin-config.mjs <file>");
  process.exit(1);
}
if (WORKER_NAME !== "norx-orders") {
  console.error("This workflow deploys only norx-orders, got " + WORKER_NAME);
  process.exit(1);
}
const config = {
  name: WORKER_NAME,
  main: "src/orders-admin-worker.mjs",
  compatibility_date: "2026-11-26",
  workers_dev: false,
  preview_urls: false,
  keep_vars: true,
  d1_databases: [{ binding: "ORDERS_DB", database_name: ORDERS_D1_NAME, database_id: ORDERS_D1_ID }],
};
if (EVENTS_D1_NAME && EVENTS_D1_ID) config.d1_databases.push({ binding: "EVENTS_DB", database_name: EVENTS_D1_NAME, database_id: EVENTS_D1_ID });
// Event system round 1: R2 EVENT_MEDIA (event posters) only when the workflow sets EVENT_MEDIA_BUCKET.
// The deploy workflow sets it (owner OK 17 Dec 2026).
if (EVENT_MEDIA_BUCKET === "norx-event-media") config.r2_buckets = [{ binding: "EVENT_MEDIA", bucket_name: EVENT_MEDIA_BUCKET }];
if (/^[0-9a-f]{32}$/.test(CLOUDFLARE_ACCOUNT_ID ?? "")) config.vars = { CF_ACCOUNT_ID: CLOUDFLARE_ACCOUNT_ID };
// [Claude] 1 Jan 2027. แมน "เข้าเว็บจริง": the Journal writer sends its articles to the live review inbox as drafts
// (articles only; GitHub's signed token of journal-intake.yml; src/intake-access.mjs). "1" only when the workflow says
// "on"; anything else writes "0", so turning it off also clears a value kept from an earlier deploy (keep_vars).
config.vars = { ...(config.vars || {}), WRITER_INTAKE_ENABLED: process.env.WRITER_INTAKE === "on" ? "1" : "0" };
writeFileSync(out, JSON.stringify(config, null, 2) + "\n");
console.log("wrote " + out + " for " + WORKER_NAME);
