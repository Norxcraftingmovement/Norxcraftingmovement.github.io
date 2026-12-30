// [Claude] 30 Dec 2026. Test system for the NORX intake (แมน's Direction Lock: TEST system only; then "ทำให้ผมทำขั้นตอน
// น้อยที่สุด"). Renders ONE config: the existing staging admin Worker norx-orders-staging with the intake switched on.
// The events tables live in the staging database itself (created on first use), and the intake is opened by GitHub's
// signed workflow token, so there is no new database, token or secret. Run by Cloudflare Workers Builds on branch
// claude/scout-pipeline:
//   build:  node scripts/build-orders-admin-assets.mjs && node scripts/render-events-staging.mjs
//   deploy: npx -y wrangler@4 deploy -c .staging/wrangler.events-staging.jsonc
// Build variables (none is a secret; all are what norx-orders-staging already uses, so nothing it has today is lost):
//   NORX_STAGING_D1_ID, NORX_STAGING_ACCESS_AUD, NORX_OWNER_EMAIL_HASH, and optionally
//   NORX_PRINT_ACCESS_AUD + NORX_PRINTER_EMAIL_HASHES (print page). The staging product pictures bucket and the website
//   rehearsal switch are kept as they are deployed today (30 Dec 2026).
// Fails (and nothing is deployed) on anything missing, any production identifier, or any route or workers.dev URL.
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { productionIdentifiers, STAGING_HOST, STAGING_DB } from "./staging-lib.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, HEX64 = /^[a-f0-9]{64}$/;
const strip = (t) => t.replace(/^\s*\/\/.*$/gm, "");

export function renderEventsStaging(v, root = new URL("../", import.meta.url)) {
  const errors = [], prod = productionIdentifiers(root);
  const orders = JSON.parse(strip(readFileSync(new URL("wrangler.orders.jsonc", root), "utf8")));
  for (const d of orders.env?.production?.d1_databases ?? []) { prod.add(d.database_id); prod.add(d.database_name); }
  prod.add("norx-events");
  if (!UUID.test(v.NORX_STAGING_D1_ID ?? "")) errors.push("NORX_STAGING_D1_ID must be the norx-orders-staging database id");
  if (prod.has(v.NORX_STAGING_D1_ID)) errors.push("NORX_STAGING_D1_ID is a production database");
  if (!HEX64.test(v.NORX_STAGING_ACCESS_AUD ?? "")) errors.push("NORX_STAGING_ACCESS_AUD must be the staging Access AUD tag");
  if (!HEX64.test(v.NORX_OWNER_EMAIL_HASH ?? "")) errors.push("NORX_OWNER_EMAIL_HASH must be the same owner hash staging uses");
  const print = v.NORX_PRINT_ACCESS_AUD || v.NORX_PRINTER_EMAIL_HASHES;
  if (print && (!HEX64.test(v.NORX_PRINT_ACCESS_AUD ?? "") || v.NORX_PRINT_ACCESS_AUD === v.NORX_STAGING_ACCESS_AUD)) errors.push("NORX_PRINT_ACCESS_AUD must be the print Access app's own AUD tag");
  if (print && !String(v.NORX_PRINTER_EMAIL_HASHES ?? "").split(",").every((h) => HEX64.test(h.trim()))) errors.push("NORX_PRINTER_EMAIL_HASHES must be hashes separated by commas");
  if (errors.length) throw new Error("events staging config not rendered:\n - " + errors.join("\n - "));
  const config = {
    name: "norx-orders-staging",
    main: "../src/orders-admin-worker.mjs",
    compatibility_date: orders.compatibility_date,
    ...(orders.compatibility_flags ? { compatibility_flags: orders.compatibility_flags } : {}),
    workers_dev: false,
    preview_urls: false,
    vars: {
      ENVIRONMENT: "staging", ORDERS_DB_LABEL: "staging", ORDERS_ALLOWED_ORIGIN: "https://" + STAGING_HOST,
      MEDIA_ADMIN_ENABLED: "1", MEDIA_ACCESS_AUD: v.NORX_STAGING_ACCESS_AUD, MEDIA_ADMIN_EMAIL_HASH: v.NORX_OWNER_EMAIL_HASH,
      WEBSITE_MANAGEMENT_ENABLED: "1",
      ...(print ? { ORDERS_PRINT_ACCESS_AUD: v.NORX_PRINT_ACCESS_AUD, ORDERS_PRINTER_EMAIL_HASHES: v.NORX_PRINTER_EMAIL_HASHES } : {}),
      INTAKE_ENABLED: "1", EVENTS_DB_LABEL: "staging",
    },
    // Race posters on the test system (30 Dec 2026) go to the same staging bucket, under event-system/. Never the live
    // poster bucket norx-event-media, which the check below refuses.
    r2_buckets: [{ binding: "PRODUCT_MEDIA", bucket_name: "norx-product-content-staging" }, { binding: "EVENT_MEDIA", bucket_name: "norx-product-content-staging" }],
    d1_databases: [
      { binding: "ORDERS_DB", database_name: STAGING_DB, database_id: v.NORX_STAGING_D1_ID, migrations_dir: "../migrations/orders" },
      // Same test database: the events tables sit beside the orders test tables (no name is shared).
      { binding: "EVENTS_DB", database_name: STAGING_DB, database_id: v.NORX_STAGING_D1_ID },
    ],
  };
  const text = JSON.stringify(config);
  for (const d of config.d1_databases) if (prod.has(d.database_id) || prod.has(d.database_name)) throw new Error("production database in config: " + d.database_name);
  if (/"routes?"|send_email|norx-event-media/.test(text)) throw new Error("routes, e-mail or the live poster bucket must not be in the test config");
  if (config.r2_buckets.some((b) => !b.bucket_name.endsWith("-staging"))) throw new Error("only staging buckets");
  return config;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const c = renderEventsStaging(process.env);
    const out = new URL("../.staging/", import.meta.url); mkdirSync(out, { recursive: true });
    writeFileSync(new URL("wrangler.events-staging.jsonc", out), JSON.stringify(c, null, 2) + "\n");
    console.log("rendered .staging/wrangler.events-staging.jsonc for norx-orders-staging (test system only)");
  } catch (e) { console.error(e.message); process.exit(1); }
}
