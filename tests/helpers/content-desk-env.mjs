import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../../src/orders-admin-worker.mjs';
import { setup, d1, call, origin } from './orders-env.mjs';

export async function fixture({seedContent=true}={}) {
 const f=await setup(), db=new DatabaseSync(':memory:');
 db.exec(readFileSync(new URL('../../src/content-staging/schema.sql',import.meta.url),'utf8'));
 f.env.CONTENT_DB=d1(db);f.env.CONTENT_MANAGEMENT_ENABLED='1';
 const stamp='2026-01-01T00:00:00Z';
 const article={id:'sample-guide',title:'Synthetic guide',summary:'Example summary',teaser:'Example teaser',category:'gear',contentType:'guide',sections:[['Choose equipment','Example content']],takeaways:['One','Two','Three'],sources:[{name:'Example',url:'https://example.test/guide'}],checkedAt:'2026-01-01',reviewTrigger:'Review yearly',norxNote:'Example',scope:'Synthetic only',rightsStatus:'Original',publishStatus:'draft',publishedAt:null};
 const append=(id,kind,sender,received,payload)=>db.prepare('INSERT INTO content_batches(batch_id,kind,sender,received_at,payload,digest) VALUES (?,?,?,?,?,?)').run(id,kind,sender,received,JSON.stringify(payload),'synthetic');
 if(seedContent) append('batch-a','article','Codex pilot',stamp,article);
 if(seedContent) append('batch-r','race','Codex pilot',stamp,{schema:'norx-research-v1',generatedAt:stamp,events:[{sourceEventId:'demo-event',organizerId:'demo-org',edition:'2027',name:'Synthetic Trail',province:'Test',location:'Test',kind:'trail',raceStart:'2027-01-10',raceEnd:'2027-01-10',bibDate:'2027-01-09',distances:[10,20],eventStatus:'scheduled',registrationStatus:'unknown',evidenceUrl:'https://example.test/race',sourceType:'organizer-website',checkedAt:stamp,evidenceNote:'Example primary facts',distanceBasis:'category'}]});
 return {...f,db,article,append,req:(path,opts)=>call(worker,f.env,f.ctx,path,opts)};
}
