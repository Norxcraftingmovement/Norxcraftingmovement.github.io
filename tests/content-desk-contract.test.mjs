import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { fixture } from './helpers/content-desk-env.mjs';

// Optional contract test against the actual private intake source checkout.
// No network, credentials, real rows or external writes: both workers use
// the same in-memory content DB (different from Orders). Not a hosted binding test.
const pilotRoot=process.env.NORX_CONTENT_PILOT_ROOT;
const service=pilotRoot ? (await import(pathToFileURL(resolve(pilotRoot,'scripts/cloud-staging/service.mjs')))).default : null;
const skip=service ? false : 'Set NORX_CONTENT_PILOT_ROOT to the existing intake source checkout';
async function desk(f) {
 const r=await f.req('/api/admin/content');assert.equal(r.status,200);return r.json();
}
async function mcp(f,name,args={}) {
 const r=await service.fetch(new Request('https://pilot.test/mcp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})}),{DB:f.env.CONTENT_DB});
 assert.equal(r.status,200);const result=(await r.json()).result;
 assert.ok(!result.isError,JSON.stringify(result.content));return result.structuredContent;
}
test('actual intake → owner Admin → Writer revision round trip, one store and no publish',{skip},async()=>{
 const f=await fixture({seedContent:false});
 const original=f.sqlite.prepare('SELECT total_changes() n').get().n;
 const submit=(batch,draft)=>mcp(f,'submit_norx_article_draft',{batch_id:batch,draft});
 const review=(batch,decision,note)=>f.req('/api/admin/content/feedback',{method:'POST',body:{articleId:f.article.id,batchId:batch,decision,note}});
 assert.equal((await submit('contract-a',f.article)).status,'processed');
 assert.equal((await submit('contract-a',f.article)).status,'already-processed');
 let s=await desk(f);assert.equal(s.articles.drafts.length,1);assert.equal(s.articles.drafts[0].feedback,null);
 assert.equal((await review('contract-a','revise','Clarify the sample paragraph')).status,200);
 let writer=await mcp(f,'read_norx_staging');
 const d=writer.articles.drafts[0];assert.equal(d.feedback.decision,'revise');assert.equal(d.feedback.note,'Clarify the sample paragraph');
 assert.deepEqual(d.revisionDraft,f.article);
 // Enforce distinct UTC submission times, not a clock-dependent revision race.
 await sleep(5);
 const next={...d.revisionDraft,summary:'Clarified sample paragraph'};
 assert.equal((await submit('contract-b',next)).status,'processed');
 s=await desk(f);assert.equal(s.articles.drafts[0].batchId,'contract-b');assert.equal(s.articles.drafts[0].feedback,null);
 assert.equal((await review('contract-a','reviewed','')).status,409);
 assert.equal((await review('contract-b','publish','')).status,400);
 assert.equal((await review('contract-b','reviewed','')).status,200);
 writer=await mcp(f,'read_norx_staging');assert.equal(writer.articles.drafts[0].feedback.decision,'reviewed');
 assert.equal(writer.articles.drafts[0].revisionDraft,undefined);
 assert.equal(writer.publication,'not-approved');
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM content_batches').get().n,2);
 assert.equal(f.sqlite.prepare('SELECT total_changes() n').get().n,original);
});
test('actual Steward intake → Admin race readback → repair incomplete data, no duplicate or hidden critical change',{skip},async()=>{
 const f=await fixture({seedContent:false});
 const race={sourceEventId:'contract-race',organizerId:'contract-organizer',edition:'2030',name:'Synthetic contract race',raceStart:'2030-01-10',raceEnd:'2030-01-10',bibDate:'2030-01-09',province:'Test',location:'Test',kind:'trail',distances:[],distanceBasis:'category',eventStatus:'scheduled',registrationStatus:'unknown',sourceType:'organizer-website',evidenceUrl:'https://example.test/race',evidenceNote:'Synthetic example only'};
 const original=f.sqlite.prepare('SELECT total_changes() n').get().n;
 async function send(id,record){const now=new Date().toISOString();return mcp(f,'submit_norx_race_batch',{batch_id:id,packet:{schema:'norx-research-v1',generatedAt:now,events:[{...record,checkedAt:now}]}})}
 await send('contract-incomplete',race);
 let s=await desk(f);assert.equal(s.races.ready.length,0);assert.equal(s.races.review[0].code,'INVALID_DISTANCE');
 let steward=await mcp(f,'read_norx_staging');assert.equal(steward.races.review[0].assignedTo,'Data Steward');
 await send('contract-repaired',{...race,distances:[10,20]});
 s=await desk(f);assert.equal(s.races.ready.length,1);assert.equal(s.races.review.length,0);
 assert.equal(s.races.ready[0].date,'2030-01-10');assert.equal(s.races.ready[0].bibDate,'2030-01-09');
 steward=await mcp(f,'read_norx_staging');assert.deepEqual(steward.races.ready,s.races.ready);
 await send('contract-critical',{...race,distances:[10,20],raceStart:'2030-01-11',raceEnd:'2030-01-11'});
 s=await desk(f);assert.equal(s.races.ready.length,0);assert.equal(s.races.review[0].code,'CRITICAL_CHANGE');
 assert.equal(s.races.review[0].assignedTo,'Data Steward');
 assert.equal(f.sqlite.prepare('SELECT total_changes() n').get().n,original);
});
