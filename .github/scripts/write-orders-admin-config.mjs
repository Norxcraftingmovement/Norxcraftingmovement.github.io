// Writes the production Wrangler config for the Orders Admin Worker (norx-orders) used by
// .github/workflows/deploy-orders-admin.yml. Mirrors the hand-run packages of 11 Dec 2026:
// D1 ORDERS_DB only, keep_vars (dashboard variables and secrets stay), no routes (routes stay as they are).
import { writeFileSync } from "node:fs";

const out = process.argv[2];
const { WORKER_NAME, ORDERS_D1_NAME, ORDERS_D1_ID } = process.env;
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
writeFileSync(out, JSON.stringify(config, null, 2) + "\n");
console.log("wrote " + out + " for " + WORKER_NAME);
