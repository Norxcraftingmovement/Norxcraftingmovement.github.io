import test from 'node:test';
import assert from 'node:assert/strict';
import { fixtureConfigs, verifyDryRun, verifyEnvironment } from '../scripts/staging-ci-dryrun.mjs';
const a = 'wrangler.orders.jsonc', p = 'wrangler.orders-public.jsonc', s = 'wrangler.staging-storefront.jsonc';
test('existing renderer matches independent exact fixture allowlist', () => assert.doesNotThrow(() => verifyDryRun(fixtureConfigs())));
const cases = {
  'production Worker': c => c[a].name = 'norx-orders',
  'production DB name': c => c[a].d1_databases[0].database_name = 'norx-orders-production',
  'non-fixture DB ID': c => c[a].d1_databases[0].database_id = 'not-approved',
  'production bucket': c => c[a].r2_buckets[0].bucket_name = 'norx-event-media',
  'Events binding': c => c[a].d1_databases.push({ binding:'EVENTS_DB', database_name:'norx-events-staging' }),
  'unknown service binding': c => c[a].services = [{ binding:'BAD', service:'norx-orders' }],
  'public worker URL': c => c[a].workers_dev = true,
  'preview URL': c => c[a].preview_urls = true,
  'production route': c => c[a].routes = ['norxcraftingmovement.com/*'],
  'extra env section': c => c[a].env = { production: {} },
  'Access disabled': c => c[p].vars.STAGING_REQUIRE_ACCESS = '0',
  'wrong owner hash': c => c[a].vars.MEDIA_ADMIN_EMAIL_HASH = 'f'.repeat(64),
  'production origin': c => c[p].vars.ORDERS_PUBLIC_ORIGINS = 'https://norxcraftingmovement.com',
  'unapproved email destination': c => c[p].send_email[0].destination_address = 'other@example.test',
  'wrong rate limit': c => c[p].ratelimits[0].simple.limit = 999,
  'wrong cron': c => c[p].triggers.crons = ['0 * * * *'],
  'real account ID override': c => c[a].account_id = 'e'.repeat(32),
  'wrong source entry': c => c[a].main = '../../src/events-worker.mjs',
  'wrong assets directory': c => c[s].assets.directory = '../../dist',
  'missing config': c => delete c[s],
  'extra config': c => c['other.jsonc'] = {},
};
for (const [name, mutate] of Object.entries(cases)) test('reject: ' + name, () => {
  const c = fixtureConfigs(); mutate(c); assert.throws(() => verifyDryRun(c), /gate rejected/);
});
test('allow only candidate dry-run refs in CI', () => assert.doesNotThrow(() => verifyEnvironment({GITHUB_ACTIONS:'true',GITHUB_REF:'refs/heads/codex/admin-qa-1222'})));
for (const ref of ['refs/heads/main','refs/heads/codex/staging-dryrun-1223','refs/heads/deploy/orders-admin','refs/heads/feature/cloudflare-migration','refs/pull/1/merge']) test('reject ref: ' + ref, () => assert.throws(() => verifyEnvironment({GITHUB_ACTIONS:'true',GITHUB_REF:ref})));
for (const name of ['CLOUDFLARE_API_TOKEN','CLOUDFLARE_ACCOUNT_ID','CF_API_TOKEN','WRANGLER_CONFIG']) test('reject credential/override: '+name, () => assert.throws(() => verifyEnvironment({[name]:'fixture'})));
