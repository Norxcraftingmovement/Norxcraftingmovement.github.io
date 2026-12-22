import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{verifiedOwner} from '../src/admin-access-worker.mjs';
const hash=async email=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(email))).toString('hex');
const owner='owner@example.com';
const env={MEDIA_ADMIN_ENABLED:'1',MEDIA_ACCESS_AUD:'aud',MEDIA_ADMIN_EMAIL_HASH:await hash(owner)};
const context=(email=owner,aud='aud')=>({access:{aud,getIdentity:async()=>({email})}});
const origin='https://norxcraftingmovement.com';
const req=(path,options={},base=origin)=>new Request(base+path,options);
test('requires trusted runtime context, exact audience, owner hash; fail closed',async()=>{
 assert.equal(await verifiedOwner(context(),env),true);
 assert.equal(await verifiedOwner(context('OWNER@example.com'),env),true);
 for(const ctx of [undefined,{},context('other@example.com'),context(owner,'wrong'),{access:{aud:'aud',getIdentity:async()=>{throw Error('unavailable')}}}])assert.equal(await verifiedOwner(ctx,env),false);
 assert.equal(await verifiedOwner(context(),{...env,MEDIA_ADMIN_ENABLED:'0'}),false);
 assert.equal(await verifiedOwner(context(),{...env,MEDIA_ACCESS_AUD:undefined}),false);
 const forged=req('/admin/events/',{headers:{'CF-Access-Authenticated-User-Email':owner,'CF-Access-Jwt-Assertion':'forged'}});
 assert.equal((await worker.fetch(forged,env,{})).status,403);
});
// [Claude] 22 Dec 2026, แมน: "เก็บเป็นไฟล์ เอาหน้าเก่าออก": old MOVE KIDS admin pages now send the owner to /admin/event-manager/.
const manager=origin+'/admin/event-manager/';
test('only exact admin routes and production host allowed; no writes without auth',async()=>{
 for(const p of ['/','/media/events/move-kids-2026/poster','/api/events/move-kids-2026/registration','/admin/anything'])assert.equal((await worker.fetch(req(p),env,context())).status,404);
 assert.equal((await worker.fetch(req('/admin/events/',{},'https://norx-admin-access.workers.dev'),env,context())).status,404);
 assert.equal((await worker.fetch(req('/admin/events/registration',{method:'POST',body:'{}'}),env,{})).status,403);
 const r=await worker.fetch(req('/admin/events/'),env,context());
 assert.equal(r.status,302);assert.equal(r.headers.get('Location'),manager);assert.equal(r.headers.get('X-NORX-Admin-Auth'),'access-context');
 assert.equal((await worker.fetch(req('/admin/media/'),env,context())).headers.get('Location'),manager);
 for(const p of ['/admin/events/qr','/admin/events/registration','/admin/events/roster','/admin/events/checkin','/admin/media/poster'])assert.equal((await worker.fetch(req(p,{method:'POST'}),env,context())).status,404);
});
test('old console requires verified owner and now sends them to the new events manager',async()=>{
  const {adminEntry}=await import('../src/admin-console.mjs');
  const entry=adminEntry(req('/admin/'));
  assert.equal(entry.status,302);
  assert.equal(entry.headers.get('location'),manager);
  assert.equal(await entry.text(),'');
  assert.equal(adminEntry(req('/admin/',{method:'POST'})).status,405);
  assert.equal(adminEntry(req('/admin/',{},'https://example.com')).status,404);
  assert.equal((await worker.fetch(req('/admin/events/console'),env,{})).status,403);
  assert.equal((await worker.fetch(req('/admin/events/console'),env,context('other@example.com'))).status,403);
  const r=await worker.fetch(req('/admin/events/console'),env,context());
  assert.equal(r.status,302);assert.equal(r.headers.get('location'),manager);
  assert.equal((await worker.fetch(req('/admin/events/console',{method:'POST'}),env,context())).status,405);
});
test('public worker entry redirects but never serves the private console',async()=>{
  const {default:publicWorker}=await import('../src/events-worker.mjs');
  const r=await publicWorker.fetch(req('/admin'),{});
  assert.equal(r.status,302);assert.equal(r.headers.get('location'),manager);
  assert.equal((await publicWorker.fetch(req('/admin/events/console'),{})).status,403);
  assert.equal((await publicWorker.fetch(req('/admin/events/console',{},'https://preview.example.com'),{})).status,403);
});
