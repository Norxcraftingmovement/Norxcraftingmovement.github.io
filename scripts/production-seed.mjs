// Offline only. Builds the one-time SQL that prepares a FRESH Orders production D1 after migrations:
// environment marker, catalogue (products / sleeve prices / sizes) and storefront settings, all taken from the live
// V1 public config so prices, sizes and receiving-account text are identical. Rounds and orders come from the V1
// import (import-v1-to-d1.mjs), not from here. The output contains the receiving account: keep it in private/ or
// .staging/ only. Never runs anything itself.
//   node scripts/production-seed.mjs --config private/v1-config.json --notify-to <owner mail> [--test-key-hash <sha256 hex>] --out .staging/x/seed.sql
import { readFileSync, writeFileSync } from "node:fs";

const q = (v) => "'" + String(v).replace(/'/g, "''") + "'";
const fail = (m) => { throw new Error(m); };

/** cfg = V1 GET config. Returns { sql, summary }. The storefront opens CLOSED (liveEnabled false) — opening is a separate approved step. */
export function buildProductionSeed(cfg, { notifyTo, testKeyHash = null } = {}) {
  if (!cfg || cfg.ok !== true || !Array.isArray(cfg.products) || !cfg.products.length) fail("V1 config missing products");
  if (!cfg.bank || !cfg.bank.name || !cfg.bank.account || !cfg.bank.holder) fail("V1 config missing receiving account");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(notifyTo || "")) fail("notify-to e-mail required");
  if (testKeyHash !== null && !/^[a-f0-9]{64}$/.test(testKeyHash)) fail("test-key-hash must be a sha256 hex");
  const out = [
    "-- NORX Orders production seed (one time, fresh database only)",
    "INSERT INTO meta(key,value) VALUES ('environment','production') ON CONFLICT(key) DO NOTHING;",
    "SELECT CASE WHEN (SELECT value FROM meta WHERE key='environment')='production' THEN 1 ELSE json('ENVIRONMENT MARKER MISSING OR MISMATCHED') END;",
    "SELECT CASE WHEN (SELECT COUNT(*) FROM products)=0 AND (SELECT COUNT(*) FROM orders)=0 AND (SELECT COUNT(*) FROM settings WHERE key='storefront')=0 THEN 1 ELSE json('DATABASE IS NOT FRESH') END;",
  ];
  let sizes = 0, variants = 0;
  cfg.products.forEach((p, i) => {
    if (!/^[a-z0-9-]{2,40}$/.test(p.id || "") || !p.name || !p.fit || !Array.isArray(p.sizes) || !p.sizes.length || !p.prices) fail("bad product " + p.id);
    out.push(`INSERT INTO products(slug,name,short_name,fit,fit_name,status,sort) VALUES (${q(p.id)},${q(p.name)},${q(p.short || "")},${q(p.fit)},${q(p.fitName || "")},'active',${i});`);
    for (const [sleeve, price] of Object.entries(p.prices)) {
      if (!["short", "long"].includes(sleeve) || !Number.isSafeInteger(price) || price <= 0) fail("bad price " + p.id + "/" + sleeve);
      out.push(`INSERT INTO product_variants(product_id,sleeve,price_baht) SELECT id,${q(sleeve)},${price} FROM products WHERE slug=${q(p.id)};`); variants++;
    }
    p.sizes.forEach((s, k) => { out.push(`INSERT INTO product_sizes(product_id,size,sort) SELECT id,${q(s)},${k} FROM products WHERE slug=${q(p.id)};`); sizes++; });
  });
  const store = { bank: { name: cfg.bank.name, account: cfg.bank.account, holder: cfg.bank.holder }, chatUrl: cfg.chatUrl || "", pageUrl: cfg.pageUrl || "",
    eventName: cfg.eventName || "", liveEnabled: false, rolling: cfg.rolling === true, notifyTo, ...(testKeyHash ? { testKeyHash } : {}) };
  out.push(`INSERT INTO settings(key,value) VALUES ('storefront',${q(JSON.stringify(store))});`);
  return { sql: out.join("\n") + "\n", summary: { products: cfg.products.length, variants, sizes, liveEnabled: false, rolling: store.rolling, testMode: !!testKeyHash } };
}

if (process.argv[1]?.endsWith("production-seed.mjs")) {
  const arg = (k) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : null; };
  const out = arg("out");
  if (!arg("config") || !out || !/(^|[\\/])(private|\.staging)[\\/]/.test(out)) { console.error("usage: --config <v1 config json> --notify-to <mail> [--test-key-hash <hex>] --out <private/ or .staging/ path>"); process.exit(2); }
  const raw = JSON.parse(readFileSync(arg("config"), "utf8"));
  const { sql, summary } = buildProductionSeed(raw.config ?? raw, { notifyTo: arg("notify-to"), testKeyHash: arg("test-key-hash") });
  writeFileSync(out, sql);
  console.log(JSON.stringify(summary));
}
