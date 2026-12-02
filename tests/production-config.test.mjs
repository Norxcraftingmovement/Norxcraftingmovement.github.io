import test from 'node:test';
import assert from 'node:assert/strict';
import {renderProduction,productionRoutePlan,PRESERVED_ADMIN_ROUTES,PRODUCTION_DB} from '../scripts/production-config.mjs';
import {productionIdentifiers} from '../scripts/staging-lib.mjs';
const stage={d1Id:'11111111-2222-4333-8444-555555555555',accessAud:'a'.repeat(64),rateLimitNs:'30000001'}; // Synthetic fixture. preflight-allow
const input={accountId:'c'.repeat(32),d1Id:'66666666-7777-4888-8999-000000000000',accessAud:'b'.repeat(64),accessOwnerHash:'d'.repeat(64),rateLimitNs:'30000002',notifyTo:'owner@example.test',notifyFrom:['alerts','norxcraftingmovement.com'].join('@')}; // Synthetic fixture. preflight-allow
test('production candidates are isolated, private-admin/public-commerce, restricted mail, no automatic exposure or CMS/storage activation',()=>{
 const c=renderProduction(input,stage),a=c['wrangler.orders.jsonc'],p=c['wrangler.orders-public.jsonc'];
 for(const w of [a,p]){assert.equal(w.vars.ENVIRONMENT,'production');assert.equal(w.vars.ORDERS_DB_LABEL,'production');assert.equal(w.d1_databases[0].database_name,PRODUCTION_DB);assert.equal(w.vars.MEDIA_ADMIN_EMAIL_HASH,input.accessOwnerHash);assert.equal(w.vars.WEBSITE_MANAGEMENT_ENABLED,'0');assert.equal(w.workers_dev,false);assert.equal(w.preview_urls,false);for(const key of ['routes','route','assets','r2_buckets','env'])assert.ok(!(key in w));assert.ok(!('STAGING_REQUIRE_ACCESS' in w.vars));}
 assert.deepEqual(p.send_email,[{name:'EMAIL',destination_address:input.notifyTo}]);assert.deepEqual(p.ratelimits[0].simple,{limit:10,period:60});assert.equal(p.vars.ORDERS_PUBLIC_ORIGINS,'https://norxcraftingmovement.com');assert.ok(!('send_email' in a));assert.equal(a.main,'../../src/orders-admin-worker.mjs');
});
test('production preparation rejects missing verified staging baseline, wrong identity, shared DB/audience/rate limit and unrestricted sender',()=>{
 assert.throws(()=>renderProduction(input,null));for(const patch of [{d1Id:stage.d1Id},{accessAud:stage.accessAud},{rateLimitNs:stage.rateLimitNs},{accountId:''},{accessOwnerHash:''},{notifyTo:''},{notifyFrom:'alerts@example.test'}])assert.throws(()=>renderProduction({...input,...patch},stage));
 for(const id of productionIdentifiers(new URL('../',import.meta.url))){if(/^[a-f0-9-]{36}$/.test(id))assert.throws(()=>renderProduction({...input,d1Id:id},stage));if(/^\d{6,12}$/.test(id))assert.throws(()=>renderProduction({...input,rateLimitNs:id},stage));}
});
test('route proposal preserves legacy Events/Media and all other routes; additions are idempotent and conflicts stop',()=>{
 const original=PRESERVED_ADMIN_ROUTES.map(pattern=>({pattern,script:'norx-admin-access'})),before=structuredClone(original),plan=productionRoutePlan(original);assert.deepEqual(original,before);assert.deepEqual(plan.preserve,before);assert.equal(plan.add.length,3);assert.equal(productionRoutePlan([...original,...plan.add]).add.length,0);assert.throws(()=>productionRoutePlan(original.slice(1)));assert.throws(()=>productionRoutePlan([...original,{pattern:'norxcraftingmovement.com/admin*',script:'other-worker'}]));
});
test('print helper role is opt-in, Admin-only, needs its own Access audience and 1-5 non-owner digests',()=>{
 const base=renderProduction(input,stage)['wrangler.orders.jsonc'];assert.ok(!('ORDERS_PRINT_ACCESS_AUD' in base.vars)&&!('ORDERS_PRINTER_EMAIL_HASHES' in base.vars),'off unless asked');
 const on={...input,printAccessAud:'e'.repeat(64),printerHashes:['f'.repeat(64)]},c=renderProduction(on,stage);
 assert.equal(c['wrangler.orders.jsonc'].vars.ORDERS_PRINT_ACCESS_AUD,'e'.repeat(64));assert.equal(c['wrangler.orders.jsonc'].vars.ORDERS_PRINTER_EMAIL_HASHES,'f'.repeat(64));
 assert.ok(!('ORDERS_PRINT_ACCESS_AUD' in c['wrangler.orders-public.jsonc'].vars)&&!('ORDERS_PRINTER_EMAIL_HASHES' in c['wrangler.orders-public.jsonc'].vars),'public Worker never gets it');
 for(const patch of [{printAccessAud:undefined},{printerHashes:undefined},{printAccessAud:input.accessAud},{printAccessAud:stage.accessAud},{printAccessAud:'REPLACE'},{printerHashes:[]},{printerHashes:['x']},{printerHashes:[input.accessOwnerHash]},{printerHashes:Array(6).fill(0).map((_,i)=>String(i).repeat(64))},{printerHashes:['f'.repeat(64),'f'.repeat(64)]}])assert.throws(()=>renderProduction({...on,...patch},stage),JSON.stringify(Object.keys(patch)));
});
