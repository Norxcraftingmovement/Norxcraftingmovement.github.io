// [ChatGPT] Synthetic-only CI. Never accepts a real account or runtime configuration.
import { isDeepStrictEqual } from 'node:util';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderWebsiteStaging } from './website-staging-config.mjs';

const root = new URL('../', import.meta.url);
const origin = 'https://staging.norxcraftingmovement.com';
export const inputs = Object.freeze({
  d1Id: ['11111111','2222','4333','8444','555555555555'].join('-'),
  rateLimitNs: '30000001', accessAud: 'a'.repeat(64), accessOwnerHash: 'b'.repeat(64),
  ownerEmail: 'owner@example.test', notifyFrom: 'alerts@example.test',
});
const base = { compatibility_date: '2026-11-26', workers_dev: false, preview_urls: false };
const vars = { ENVIRONMENT: 'staging', ORDERS_DB_LABEL: 'staging',
  MEDIA_ADMIN_ENABLED: '1', MEDIA_ACCESS_AUD: inputs.accessAud,
  MEDIA_ADMIN_EMAIL_HASH: inputs.accessOwnerHash, WEBSITE_MANAGEMENT_ENABLED: '1',
  ORDERS_ALLOWED_ORIGIN: origin };
const db = { binding: 'ORDERS_DB', database_name: 'norx-orders-staging', database_id: inputs.d1Id };
const bucket = { binding: 'PRODUCT_MEDIA', bucket_name: 'norx-product-content-staging' };
export function expectedConfigs() {
  return {
    'wrangler.orders.jsonc': { ...base, name: 'norx-orders-staging',
      main: '../../src/orders-admin-worker.mjs', vars: { ...vars },
      d1_databases: [{ ...db, migrations_dir: '../../migrations/orders' }], r2_buckets: [{ ...bucket }] },
    'wrangler.orders-public.jsonc': { ...base, name: 'norx-orders-public-staging',
      main: '../../src/orders-public-worker.mjs', vars: { ...vars, ORDERS_PUBLIC_ORIGINS: origin,
        STAGING_REQUIRE_ACCESS: '1', NOTIFY_FROM: inputs.notifyFrom, ORDERS_ADMIN_URL: origin + '/admin/orders/' },
      d1_databases: [{ ...db }], r2_buckets: [{ ...bucket }], triggers: { crons: ['* * * * *'] },
      ratelimits: [{ name: 'ORDERS_LIMITER', namespace_id: inputs.rateLimitNs, simple: { limit: 10, period: 60 } }],
      send_email: [{ name: 'EMAIL', destination_address: inputs.ownerEmail }] },
    'wrangler.staging-storefront.jsonc': { ...base, name: 'norx-staging-storefront',
      assets: { directory: '../../dist-staging', html_handling: 'auto-trailing-slash', not_found_handling: 'none' } },
  };
}
// Deny by default: exact filenames, exact keys, exact fixture values; no dynamic/live input.
export function verifyDryRun(configs) {
  if (!isDeepStrictEqual(configs, expectedConfigs())) throw Error('Dry-run gate rejected config: unexpected worker, binding, identity, runtime option or route');
}
export function verifyEnvironment(env) {
  if (Object.keys(env).some(k => /^(CLOUDFLARE_|CF_|WRANGLER_)/i.test(k))) throw Error('Dry-run refuses Cloudflare or Wrangler environment overrides');
  if (env.GITHUB_ACTIONS === 'true' && env.GITHUB_REF !== 'refs/heads/codex/admin-qa-1222') throw Error('Dry-run refuses unapproved GitHub ref');
}
export function fixtureConfigs() {
  const configs = renderWebsiteStaging(inputs, root);
  verifyDryRun(configs);
  return configs;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv.length !== 2) throw Error('No custom arguments allowed');
  verifyEnvironment(process.env);
  const configs = fixtureConfigs();
  const out = new URL('.staging/ci-dryrun/', root);
  if (existsSync(out)) throw Error('Refusing to overwrite an existing dry-run directory');
  mkdirSync(out, { recursive: true, mode: 0o700 });
  for (const [name, config] of Object.entries(configs)) {
    writeFileSync(new URL(name, out), JSON.stringify(config, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  }
  console.log('PASS: 3 strictly allowlisted synthetic configs; no account ID, no live credentials, no remote operation');
}
