const text=(v,n=12000)=>typeof v==='string'&&v.trim().length>0&&v.length<=n;
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const url=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password}catch{return false}};
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v);
export const header=['batch_id','submitted_at','sender','article_id','draft_json'];
export function validateArticle(a,now){
 const bad=[];
 if(!a||!id(a.id)||!text(a.title,240)||!text(a.summary,1200)||!text(a.teaser,500))bad.push('ชื่อเรื่องและคำสรุป');
 if(!['training','gear','problems','news'].includes(a?.category)||!['guide','current','safety'].includes(a?.contentType))bad.push('หมวดหรือประเภท');
 if(!Array.isArray(a?.sections)||a.sections.length<1||a.sections.length>8||a.sections.some(x=>!Array.isArray(x)||x.length!==2||!text(x[0],240)||!text(x[1])))bad.push('เนื้อหาบทความ');
 if(!Array.isArray(a?.takeaways)||a.takeaways.length<3||a.takeaways.length>5||a.takeaways.some(x=>!text(x,500)))bad.push('ประเด็นสรุป');
 if(!Array.isArray(a?.sources)||!a.sources.length||a.sources.length>12||a.sources.some(x=>!text(x?.name,300)||!url(x?.url)))bad.push('แหล่งต้นทาง');
 if(!date(a?.checkedAt)||a.checkedAt>now||!text(a?.reviewTrigger,1000))bad.push('วันตรวจและเงื่อนไขตรวจซ้ำ');
 if(!text(a?.norxNote)||!text(a?.scope)||!text(a?.rightsStatus,1000))bad.push('ข้อจำกัดและสิทธิ์');
 if(a?.publishStatus!=='draft'||a.publishedAt!==null||a?.image)bad.push('ต้องเป็นร่าง ไม่มีรูปที่ยังไม่ได้อนุมัติ');
 return bad;
}
export function consumeArticles(input,now){
 if(!Array.isArray(input?.values)||JSON.stringify(input.values[0])!==JSON.stringify(header)||input.values.length>1001)throw Error('INVALID_ARTICLE_INBOX');
 const batches=new Map(),drafts=new Map(),issues=[];
 for(const r of input.values.slice(1)){
  if(!Array.isArray(r)||!r.some(Boolean))continue;
  const [batchId,submitted,sender,articleId,raw]=r;
  const reject=(reason)=>issues.push({batchId,articleId,reason,assignedTo:'Writer Agent'});
  if(!id(batchId)||!id(articleId)||!['Codex pilot','Agent นักเขียน NORX'].includes(sender)||!Number.isFinite(Date.parse(submitted))||!text(raw,40000)){reject('INVALID_ROW');continue}
  if(batches.has(batchId)){if(batches.get(batchId)!==raw)reject('BATCH_ID_CONFLICT');continue}batches.set(batchId,raw);
  let a;try{a=JSON.parse(raw)}catch{reject('INVALID_JSON');continue}
  if(a?.id!==articleId){reject('ARTICLE_ID_MISMATCH');continue}
  const bad=validateArticle(a,now);if(bad.length){reject(bad.join(' · '));continue}
  const previous=drafts.get(articleId);
  if(previous&&Date.parse(previous.submittedAt)>=Date.parse(submitted)){if(JSON.stringify(previous.article)!==JSON.stringify(a))reject('REVISION_CONFLICT');continue}
  drafts.set(articleId,{batchId,submittedAt:submitted,sender,article:a,status:'editor-review-pending'});
 }
 return {mode:'private-staging-snapshot',generatedAt:new Date().toISOString(),drafts:[...drafts.values()],issues,publication:'not-approved'};
}
