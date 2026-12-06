export async function feedbackRows(db){
 const r=await db.prepare('SELECT article_id,batch_id,decision,note,updated_at FROM editor_feedback ORDER BY updated_at DESC LIMIT 1001').all();
 if(r.results.length>1000)throw Error('FEEDBACK_CAPACITY_REACHED');
 return r.results;
}
export function attachFeedback(s,records){
 const mapped=new Map(records.map(r=>[r.article_id+'|'+r.batch_id,r]));
 for(const d of s.articles.drafts){
  const f=mapped.get(d.article.id+'|'+d.batchId);
  d.feedback=f?{decision:f.decision,note:f.note,updatedAt:f.updated_at}:null;
 }
 return s;
}
export async function saveFeedback(db,request,s){
 // Internal only: the Admin Worker checks verifiedOwner, environment and same-origin before calling.
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return {status:415,error:'INVALID_CONTENT_TYPE'};
 let q;
 try{const body=await request.text();if(body.length>4000)throw Error();q=JSON.parse(body)}catch{return {status:400,error:'INVALID_REQUEST'}}
 if(!q||typeof q.articleId!=='string'||typeof q.batchId!=='string'||!['reviewed','revise'].includes(q.decision)||typeof q.note!=='string'||q.note.length>1000||(q.decision==='revise'&&!q.note.trim()))return {status:400,error:'INVALID_FEEDBACK'};
 if(!s.articles.drafts.some(d=>d.article.id===q.articleId&&d.batchId===q.batchId))return {status:409,error:'DRAFT_CHANGED'};
 await db.prepare('INSERT INTO editor_feedback(article_id,batch_id,decision,note,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(article_id,batch_id) DO UPDATE SET decision=excluded.decision,note=excluded.note,updated_at=excluded.updated_at').bind(q.articleId,q.batchId,q.decision,q.note.trim(),new Date().toISOString()).run();
 return {status:200,ok:true};
}
