// Staging-only bridge; no production publishing or intake endpoints.
// The existing Admin Worker authenticates the owner and checks origin for writes.
import { projectContent } from './cloud-staging/reducer.mjs';
import { attachFeedback, feedbackRows, saveFeedback } from './cloud-staging/feedback.mjs';
export function contentEnabled(env) {
 return env.ENVIRONMENT === 'staging' && env.CONTENT_MANAGEMENT_ENABLED === '1' &&
   !!env.CONTENT_DB && env.CONTENT_DB !== env.ORDERS_DB;
}
export async function contentGuard(env) {
 if (!contentEnabled(env)) return false;
 try {
  const marker = await env.CONTENT_DB.prepare("SELECT environment FROM content_environment").first();
  return marker?.environment === 'staging';
 } catch { return false; }
}
export async function loadContent(env) {
 const db = env.CONTENT_DB;
 const {results} = await db.prepare('SELECT batch_id,kind,sender,received_at,payload FROM content_batches ORDER BY seq LIMIT 1001').all();
 if (results.length > 1000) throw Error('STAGING_CAPACITY_REACHED');
 return attachFeedback(projectContent(results), await feedbackRows(db));
}
export async function reviewContent(request,env) {
 return saveFeedback(env.CONTENT_DB,request,await loadContent(env));
}
