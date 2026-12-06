import { $, api, el, notice } from './common.mjs';
const append = (parent,tag,text,cls) => {const n=el(tag,cls,text);parent.append(n);return n;};
function source(parent,label,url) {
 try {
  const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password)return;
  const a=append(parent,'a',label);a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';
 } catch {}
}
function draft(parent,d) {
 const a=d.article, box=append(parent,'details',undefined,'panel mt2');
 append(box,'summary',a.title + (d.feedback ? (d.feedback.decision==='reviewed'?' · ตรวจแล้ว':' · ส่งแก้') : ''));
 append(box,'p',a.summary);
 for(const [heading,body] of a.sections){append(box,'h3',heading);append(box,'p',body);}
 append(box,'h3','สิ่งที่นักวิ่งนำไปใช้ได้');
 const points=append(box,'ul');for(const t of a.takeaways)append(points,'li',t);
 append(box,'p',a.norxNote);append(box,'p','ข้อจำกัด: '+a.scope,'field-help');
 append(box,'p','ตรวจข้อมูล '+a.checkedAt+' · '+a.reviewTrigger,'field-help');
 append(box,'p','สิทธิ์: '+a.rightsStatus,'field-help');
 append(box,'h3','แหล่งต้นทาง');const refs=append(box,'ul');
 for(const s of a.sources)source(append(refs,'li'),s.name,s.url);
 const label=append(box,'label','สิ่งที่ต้องการให้ Agent แก้','f');
 const note=append(label,'textarea');note.maxLength=1000;note.rows=3;note.value=d.feedback?.note??'';
 const row=append(box,'div',undefined,'row mt2'), reviewed=append(row,'button','ตรวจแล้ว','secondary'), revise=append(row,'button','ส่งแก้','secondary');
 const msg=append(box,'p','','field-help');msg.setAttribute('role','status');
 async function send(decision) {
  if(decision==='revise'&&!note.value.trim()){msg.textContent='ระบุสิ่งที่ต้องการแก้ก่อน';note.focus();return;}
  reviewed.disabled=revise.disabled=true;
  try {
   await api('/api/admin/content/feedback',{method:'POST',body:{articleId:a.id,batchId:d.batchId,decision,note:note.value}});
   notice($('deskNotice'),'บันทึกผลตรวจในระบบทดสอบแล้ว');await load();
  } catch {msg.textContent='บันทึกไม่ได้ กรุณาโหลดฉบับล่าสุดแล้วลองอีกครั้ง';reviewed.disabled=revise.disabled=false;}
 }
 reviewed.type=revise.type='button';reviewed.onclick=()=>send('reviewed');revise.onclick=()=>send('revise');
}
function empty(parent,txt){if(!parent.children.length)append(parent,'p',txt,'field-help');}
function render(s) {
 for(const id of ['draftList','raceList','issueList','doneList'])$(id).replaceChildren();
 const drafts=s.articles.drafts, pending=drafts.filter(d=>!d.feedback);
 $('draftCount').textContent='('+pending.length+')';$('raceCount').textContent='('+s.races.ready.length+')';
 $('issueCount').textContent='('+ (s.races.review.length+s.articles.issues.length+drafts.filter(d=>d.feedback?.decision==='revise').length)+')';
 for(const d of drafts)draft($(d.feedback?'doneList':'draftList'),d);
 for(const e of s.races.ready){
  const box=append($('raceList'),'div',undefined,'panel mt2');append(box,'h3',e.name);
  append(box,'p',[e.date+(e.endDate!==e.date?' – '+e.endDate:''),e.province,e.kind].filter(Boolean).join(' · '));
  if(e.bibDate)append(box,'p','รับบิบ: '+e.bibDate,'field-help');
  append(box,'p',e.location+' · '+e.distances.join(' / ')+' กม.','field-help');
  append(box,'p','ตรวจล่าสุด '+e.checked,'field-help');source(box,'ประกาศต้นทาง',e.url);
 }
 for(const i of s.races.review)append($('issueList'),'p',(i.evidence?.name||i.eventKey||'ข้อมูลแข่ง')+' · '+i.code+' · Data Steward');
 for(const i of s.articles.issues)append($('issueList'),'p',i.reason+' · Writer Agent');
 for(const d of drafts.filter(d=>d.feedback?.decision==='revise'))append($('issueList'),'p',d.article.title+' · รอ Writer แก้');
 empty($('draftList'),'ไม่มีบทความรอตรวจ');empty($('raceList'),'ยังไม่มีงานแข่ง');empty($('issueList'),'ไม่มีรายการที่ต้องแก้');empty($('doneList'),'ยังไม่มีผลตรวจ');
}
async function load(){
 $('refreshDesk').disabled=true;notice($('deskError'),'');
 try{render(await api('/api/admin/content'));}
 catch{notice($('deskError'),'โหลดคลังเนื้อหาไม่ได้ กรุณาลองใหม่',true);}
 finally{$('refreshDesk').disabled=false;}
}
$('refreshDesk').onclick=load;load();
