// [Claude] 2 Jan 2027: the secret behind a run sender's private link (Poster Studio handover). The SAME file lives in both
// code lines: the website worker (src/event-manage.mjs, src/event-submit.mjs) and the Orders Admin worker, where NORX issues a
// new link when a sender lost theirs. Table event_manage_links, migration 0017. Only a SHA-256 of the secret is stored.
//
// Luna review, 2 Jan 2027 (round 2):
// - One working link per run, always: the old link is revoked and the new one inserted in ONE batch (a D1 transaction),
//   and the unique index event_manage_links_one_active refuses a second working link even if two calls meet.
// - A retry of the first send (its answer was lost) may replace only the link that send handed out (event_submit_keys
//   .link_hash). Once NORX issues a new link, the old send can no longer take the run's link away.
// - A link ends 30 days after the run's CURRENT date (linkEnds), so moving the run later or earlier moves the end too.
export const LINK_DAYS_AFTER = 30;
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** 32 random bytes from crypto.getRandomValues, as 43 base64url characters. */
export const newSecret = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
export async function sha256(s) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}
/** The address the sender keeps. The secret sits after "#", which browsers never send to a server. */
export const manageUrl = (origin, secret) => origin + "/events/manage/#k=" + secret;
/** A link ends 30 days after the end of the run's day (Thai time). */
export const expiresFor = (content) => new Date(Date.parse(content.date + "T23:59:59+07:00") + LINK_DAYS_AFTER * 86400e3).toISOString();
/** When a link stops working: 30 days after the run's current date. expires_at (set when issued) only if the date is unreadable. */
export function linkEnds(content, storedExpiresAt) {
  const t = Date.parse(content?.date + "T23:59:59+07:00");
  return Number.isFinite(t) ? t + LINK_DAYS_AFTER * 86400e3 : Date.parse(storedExpiresAt);
}
/** D1 runs a batch as one transaction. (A database without batch runs the steps in order; the unique index still holds.) */
export async function runBatch(db, stmts) {
  if (typeof db.batch === "function") return db.batch(stmts);
  const out = []; for (const s of stmts) out.push(await s.run()); return out;
}
const revokeAll = (db, eventId, t) => db.prepare("UPDATE event_manage_links SET revoked_at=?2 WHERE event_id=?1 AND revoked_at IS NULL").bind(eventId, t);
const insert = (db, hash, eventId, t, exp) => db.prepare("INSERT INTO event_manage_links(token_hash,event_id,created_at,expires_at) VALUES (?1,?2,?3,?4)").bind(hash, eventId, t, exp);
/** A new link for a run. Every older link of the same run stops working in the same transaction. Returns the secret
 *  (shown once). bindKey: the send key hash that handed this link out (first send only), so only it may replace it. */
export async function issueLink(db, eventId, content, now = Date.now(), { bindKey = null } = {}) {
  const secret = newSecret(), hash = await sha256(secret), t = new Date(now).toISOString();
  const stmts = [revokeAll(db, eventId, t), insert(db, hash, eventId, t, expiresFor(content))];
  if (bindKey) stmts.push(db.prepare("UPDATE event_submit_keys SET link_hash=?2 WHERE key_hash=?1").bind(bindKey, hash));
  await runBatch(db, stmts);
  return secret;
}
/** Retry of a send whose answer was lost: replace the link that send handed out, and nothing else. In one transaction:
 *  revoke that link if it still works; insert a new one only if the run then has no working link (so a link NORX issued
 *  later is never touched); move the send's binding to the new link. Returns the secret, or null when NORX has since
 *  given the run another link (the sender then gets no new link from the old send). */
export async function retryLink(db, keyHash, eventId, boundHash, content, now = Date.now()) {
  const secret = newSecret(), hash = await sha256(secret), t = new Date(now).toISOString();
  await runBatch(db, [
    db.prepare("UPDATE event_manage_links SET revoked_at=?3 WHERE event_id=?1 AND token_hash=?2 AND revoked_at IS NULL").bind(eventId, boundHash || "", t),
    db.prepare(`INSERT INTO event_manage_links(token_hash,event_id,created_at,expires_at) SELECT ?1,?2,?3,?4
      WHERE NOT EXISTS (SELECT 1 FROM event_manage_links WHERE event_id=?2 AND revoked_at IS NULL)
        AND (?5 IS NULL OR EXISTS (SELECT 1 FROM event_manage_links WHERE token_hash=?5 AND event_id=?2 AND revoked_at=?3))`)
      .bind(hash, eventId, t, expiresFor(content), boundHash || null),
    db.prepare("UPDATE event_submit_keys SET link_hash=?2 WHERE key_hash=?1 AND EXISTS (SELECT 1 FROM event_manage_links WHERE token_hash=?2)").bind(keyHash, hash),
  ]);
  const ok = await db.prepare("SELECT 1 AS ok FROM event_manage_links WHERE token_hash=?1 AND revoked_at IS NULL").bind(hash).first();
  return ok ? secret : null;
}
/** Stop every link of a run. */
export async function revokeLinks(db, eventId, now = Date.now()) {
  await revokeAll(db, eventId, new Date(now).toISOString()).run();
}
