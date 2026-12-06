const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const time=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(x)&&Number.isFinite(Date.parse(x))&&date(x.slice(0,10));
const text=(x,max=240)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=max;
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(x);
const url=x=>{try{const u=new URL(x);return u.protocol==='https:'&&!u.username&&!u.password&&!u.hash?u:null}catch{return null}};
const norm=x=>x.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]+/gu,'');
const aggregatorHosts=['runlah.com','taodoi.com','patrunning.com','ahotu.com','asiaruncalendar.com','runsea.run'];
const isAggregator=host=>aggregatorHosts.some(x=>host===x||host.endsWith('.'+x));
const eventStatuses=['scheduled','postponed','cancelled','unknown'], registrations=['open','closed','unknown'];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const bangkokDay=value=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
export function cleanRecord(r,s,now){
 if(!r||typeof r!=='object'||Array.isArray(r))throw Error('INVALID_RECORD');
 const e=r.evidenceUrl&&url(r.evidenceUrl),curated=s.mode==='curated';
 if(curated&&(!e||isAggregator(e.hostname)||!['organizer-website','official-registration','organizer-announcement'].includes(r.sourceType)||!time(r.checkedAt)||Date.parse(r.checkedAt)>Date.parse(now)||Date.parse(now)-Date.parse(r.checkedAt)>48*3600*1000||!text(r.evidenceNote,800)||!['category','approximate','measured'].includes(r.distanceBasis)))throw Error('PRIMARY_EVIDENCE_REQUIRED');
 if(!id(r.sourceEventId)||!id(r.organizerId)||!id(r.edition)||!text(r.name)||!text(r.province,100)||!text(r.location)||!['road','trail'].includes(r.kind)||!e||(!curated&&(!s.evidenceHosts.includes(e.hostname)||!time(r.updatedAt)||Date.parse(r.updatedAt)>Date.parse(now))))throw Error('MISSING_IDENTITY_OR_EVIDENCE');
 if(!date(r.raceStart)||!date(r.raceEnd)||r.raceEnd<r.raceStart||(r.bibDate!=null&&!date(r.bibDate))||(r.bibDate!=null&&r.bibDate>r.raceEnd))throw Error('INVALID_RACE_OR_BIB_DATE');
 if(!Array.isArray(r.distances)||!r.distances.length||r.distances.length>30||r.distances.some(x=>typeof x!=='number'||!Number.isFinite(x)||x<=0||x>1000))throw Error('INVALID_DISTANCE');
 if(!eventStatuses.includes(r.eventStatus)||!registrations.includes(r.registrationStatus)||(r.eventStatus==='cancelled'&&r.registrationStatus==='open'))throw Error('INVALID_STATUS');
 for(const k of ['registrationStart','registrationEnd'])if(r[k]!=null&&!date(r[k]))throw Error('INVALID_REGISTRATION_DATE');
 if(r.registrationStart&&r.registrationEnd&&r.registrationEnd<r.registrationStart)throw Error('INVALID_REGISTRATION_PERIOD');
 const facts={name:r.name.trim(),organizerId:r.organizerId,edition:r.edition,raceStart:r.raceStart,raceEnd:r.raceEnd,bibDate:r.bibDate??null,province:r.province.trim(),location:r.location.trim(),kind:r.kind,distances:[...new Set(r.distances)].sort((a,b)=>a-b),eventStatus:r.eventStatus,registrationStatus:r.registrationStatus,registrationStart:r.registrationStart??null,registrationEnd:r.registrationEnd??null,evidenceUrl:e.href,sourceUpdatedAt:curated?null:r.updatedAt};
 if(curated)Object.assign(facts,{sourceType:r.sourceType,observedAt:r.checkedAt,evidenceNote:r.evidenceNote,distanceBasis:r.distanceBasis});
 return {sourceEventId:r.sourceEventId,key:r.organizerId+':'+r.edition,identity:norm(facts.name)+'|'+norm(facts.province)+'|'+facts.raceStart.slice(0,4),facts};
}
export const critical=['raceStart','raceEnd','eventStatus','organizerId','edition','province','location','kind','distances','bibDate','distanceBasis'];
export const comparable=[...critical,'name','registrationStatus','registrationStart','registrationEnd'];

export {date,time,text,id,url,norm,same,bangkokDay};
