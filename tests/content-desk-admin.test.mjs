import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/orders-admin-worker.mjs';
import { call } from './helpers/orders-env.mjs';
import { fixture } from './helpers/content-desk-env.mjs';
const feedback={articleId:'sample-guide',batchId:'batch-a',decision:'revise',note:'Please clarify'};
const submit=(f,body=feedback,headers)=>f.req('/api/admin/content/feedback',{method:'POST',body,headers});
test('owner Admin menu and staging content route use existing shell and CSP',async()=>{
 const f=await fixture();
 for(const path of ['/admin/','/admin/website/','/admin/orders/','/admin/content/']){
  const r=await f.req(path);assert.equal(r.status,200);const html=await r.text();
  assert.equal((html.match(/href="\/admin\/content\/"/g)||[]).length,2);assert.match(r.headers.get('content-security-policy'),/script-src 'self'/);
  if(path.endsWith('/content/')){assert.match(html,/href="\/admin\/content\/" aria-current="page"/);assert.match(html,/content-desk\.mjs/);}
 }
 const script=await f.req('/admin/assets/content-desk.mjs');assert.equal(script.status,200);assert.match(await script.text(),/api\/admin\/content/);
 assert.doesNotMatch(await (await f.req('/admin/print/')).text(),/href="\/admin\/content\/"/);
});
test('existing owner authentication and origin checks protect reads and writes',async()=>{
 const f=await fixture();
 for(const path of ['/admin/content/','/api/admin/content'])assert.equal((await call(worker,f.env,{},path)).status,403);
 assert.equal((await call(worker,f.env,{},'/api/admin/content/feedback',{method:'POST',body:feedback})).status,403);
 assert.equal((await submit(f,feedback,{Origin:'https://other.test'})).status,403);
 assert.equal((await worker.fetch(new Request('https://other.test/admin/content/'),f.env,f.ctx)).status,404);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM editor_feedback').get().n,0);
});
test('disabled or production rejects page and API and hides navigation',async()=>{
 const f=await fixture();
 for(const change of [{CONTENT_MANAGEMENT_ENABLED:'0'},{ENVIRONMENT:'production',ORDERS_DB_LABEL:'production'},{CONTENT_DB:undefined},{CONTENT_DB:f.env.ORDERS_DB}]){
  const env={...f.env,...change};
  if(change.ENVIRONMENT==='production')f.sqlite.exec("UPDATE meta SET value='production' WHERE key='environment'");
  else f.sqlite.exec("UPDATE meta SET value='staging' WHERE key='environment'");
  assert.doesNotMatch(await (await call(worker,env,f.ctx,'/admin/')).text(),/href="\/admin\/content\/"/);
  for(const path of ['/admin/content/','/api/admin/content'])assert.equal((await call(worker,env,f.ctx,path)).status,404);
  assert.equal((await call(worker,env,f.ctx,'/api/admin/content/feedback',{method:'POST',body:feedback})).status,404);
 }
});
test('separate DB marker required and existing Orders DB guard remains',async()=>{
 const f=await fixture();f.db.exec('DELETE FROM content_environment');
 assert.equal((await f.req('/admin/content/')).status,404);assert.equal((await f.req('/api/admin/content')).status,404);
 assert.equal((await submit(f)).status,404);
 f.db.exec("INSERT INTO content_environment VALUES ('staging')");
 f.sqlite.exec("UPDATE meta SET value='production' WHERE key='environment'");
 assert.equal((await f.req('/api/admin/content')).status,503);
 assert.equal((await submit(f)).status,503);
});
test('agent content reads from independent staging DB; dates and sources preserved',async()=>{
 const f=await fixture();const r=await f.req('/api/admin/content');assert.equal(r.status,200);
 const s=await r.json();assert.equal(s.publication,'not-approved');assert.equal(s.races.ready[0].bibDate,'2027-01-09');assert.equal(s.races.ready[0].date,'2027-01-10');
 assert.equal(s.articles.drafts[0].article.title,'Synthetic guide');assert.equal(s.articles.drafts[0].feedback,null);
});
test('revision feedback persists, newest draft clears prior feedback; never publishes or writes orders',async()=>{
 const f=await fixture(),before=f.sqlite.prepare('SELECT total_changes() n').get().n;
 assert.equal((await submit(f,{...feedback,decision:'publish'})).status,400);
 assert.equal((await submit(f,{...feedback,note:' '})).status,400);
 assert.equal((await submit(f)).status,200);
 let s=await (await f.req('/api/admin/content')).json();assert.equal(s.articles.drafts[0].feedback.note,feedback.note);
 assert.equal((await submit(f,{...feedback,decision:'reviewed',note:''})).status,200);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM editor_feedback').get().n,1);
 f.append('batch-b','article','Codex pilot','2026-01-02T00:00:00Z',{...f.article,title:'Revised synthetic guide'});
 assert.equal((await submit(f)).status,409);
 s=await (await f.req('/api/admin/content')).json();assert.equal(s.articles.drafts[0].feedback,null);
 assert.equal((await f.req('/api/admin/content/publish',{method:'POST',body:{}})).status,404);
 assert.equal(f.sqlite.prepare('SELECT total_changes() n').get().n,before);
});
