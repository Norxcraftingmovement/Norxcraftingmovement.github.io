// Portable deterministic staging projection; raw packets are immutable in D1.
// The same source validator as the SQLite importer is reused.
import {cleanRecord,critical,comparable,same,time,id,text,url,date,bangkokDay} from '../race-sync/record.mjs';
import {consumeArticles} from '../content/article-inbox.mjs';
const source={id:'norx-research',mode:'curated'};
export function checkRacePacket(packet,receivedAt){
 if(packet?.schema!=='norx-research-v1'||!time(receivedAt)||!time(packet.generatedAt)||Date.parse(packet.generatedAt)>Date.parse(receivedAt)||Date.parse(receivedAt)-Date.parse(packet.generatedAt)>48*3600*1000||!Array.isArray(packet.events)||!packet.events.length||packet.events.length>50)throw Error('INVALID_OR_STALE_RACE_PACKET');
}
export function projectRaces(batches){
 const events=new Map(),obs=new Map(),identities=new Map(),issues=new Map(),receipts=[];
 const issue=(key,code,evidence,receivedAt)=>{
  const i=JSON.stringify([key,code,evidence.sourceEventId??null,evidence.sourceEventId?null:evidence.row??null]);
  issues.set(i,{eventKey:key,code,evidence,updatedAt:receivedAt,assignedTo:'Data Steward'});
  if(key&&['CRITICAL_CHANGE','IDENTITY_CONFLICT','SOURCE_ID_REUSED','DUPLICATE_FEED_ROW','UNCHANGED_SOURCE_REVISION'].includes(code)&&events.has(key))events.get(key).blocked=true;
 };
 for(const b of batches){
  const now=b.receivedAt,packet=b.packet;checkRacePacket(packet,now);
  const result={read:packet.events.length,added:0,updated:0,unchanged:0,review:0,invalid:0},seen=new Map();
  for(const [index,raw] of packet.events.entries()){
   let r;try{r=cleanRecord(raw,source,now)}catch(e){result.invalid++;issue(null,e.message,{row:index+1,sourceEventId:id(raw?.sourceEventId)?raw.sourceEventId:null,name:text(raw?.name)?raw.name:null,evidenceUrl:url(raw?.evidenceUrl)?.href??null,raceStart:date(raw?.raceStart)?raw.raceStart:null,raceEnd:date(raw?.raceEnd)?raw.raceEnd:null,evidenceNote:text(raw?.evidenceNote,800)?raw.evidenceNote:null},now);continue}
   const {sourceEventId,key,identity,facts}=r;
   if(seen.has(sourceEventId)){const old=seen.get(sourceEventId);if(old.key===key&&same(old.facts,facts)){result.unchanged++;continue}result.review++;issue(old.key,'DUPLICATE_FEED_ROW',{sourceEventId,old:old.facts,proposed:facts},now);continue}seen.set(sourceEventId,r);
   if(obs.has(sourceEventId)&&obs.get(sourceEventId)!==key){result.review++;issue(obs.get(sourceEventId),'SOURCE_ID_REUSED',{sourceEventId,proposedKey:key},now);continue}
   const oldKey=identities.get(identity);
   if(oldKey&&oldKey!==key){result.review++;issue(oldKey,'IDENTITY_CONFLICT',{sourceEventId,proposedKey:key,proposed:facts},now);continue}
   const current=events.get(key);
   if(current){
    const old=current.facts,changed=comparable.filter(k=>!same(old[k],facts[k]));
    if(Date.parse(facts.observedAt)<Date.parse(old.observedAt)){result.review++;issue(key,'STALE_RECORD',{sourceEventId,old:old.observedAt,new:facts.observedAt},now);continue}
    if(changed.some(k=>critical.includes(k))){result.review++;issue(key,'CRITICAL_CHANGE',{sourceEventId,changed,old,proposed:facts},now);continue}
    if(changed.length&&old.observedAt===facts.observedAt){result.review++;issue(key,'UNCHANGED_SOURCE_REVISION',{sourceEventId,changed},now);continue}
    if(current.identity!==identity)identities.delete(current.identity);
    current.facts=facts;current.identity=identity;changed.length?result.updated++:result.unchanged++;
   }else{events.set(key,{facts,identity,blocked:false});result.added++}
   identities.set(identity,key);obs.set(sourceEventId,key);
   for(const [k,x] of issues)if(x.eventKey===null&&x.evidence.sourceEventId===sourceEventId)issues.delete(k);
  }
  receipts.push({batchId:b.batchId,result});
 }
 const ready=[...events].filter(([,r])=>!r.blocked).map(([key,{facts:f}])=>({
  id:key.replace(':','-'),name:f.name,abbr:f.name.split(' ').slice(0,2).join(' '),date:f.raceStart,endDate:f.raceEnd,bibDate:f.bibDate,province:f.province,location:f.location,kind:f.kind==='trail'?'เทรล':'ถนน',distances:f.distances,distanceBasis:f.distanceBasis,url:f.evidenceUrl,source:'NORX · '+f.sourceType,checked:bangkokDay(f.observedAt),eventStatus:f.eventStatus,registrationStatus:f.registrationStatus,registrationStart:f.registrationStart,registrationEnd:f.registrationEnd,note:f.evidenceNote,logo:null,logoRights:'pending',status:'review'
 })).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 return {ready,review:[...issues.values()],receipts,summary:{total:events.size,ready:ready.length,steward:issues.size}};
}
export function projectContent(rows,now=new Date().toISOString()){
 const races=rows.filter(b=>b.kind==='race').map(b=>({batchId:b.batch_id,receivedAt:b.received_at,packet:JSON.parse(b.payload)}));
 const articles=rows.filter(b=>b.kind==='article').map(b=>{const a=JSON.parse(b.payload);return [b.batch_id,b.received_at,b.sender,a.id,b.payload]});
 return {mode:'staging-only',publication:'not-approved',generatedAt:now,races:projectRaces(races),articles:consumeArticles({values:[['batch_id','submitted_at','sender','article_id','draft_json'],...articles]},bangkokDay(now))};
}
