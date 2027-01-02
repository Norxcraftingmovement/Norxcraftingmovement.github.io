// [Claude] 2 Jan 2027: the secret behind a run sender's private link (Poster Studio handover). The SAME file lives in both
// code lines: the website worker (src/event-manage.mjs, src/event-submit.mjs) and the Orders Admin worker, where NORX issues a
// new link when a sender lost theirs. Table event_manage_links, migration 0017. Only a SHA-256 of the secret is stored.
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
/** A new link for a run. Every older link of the same run stops working at once. Returns the secret (shown once). */
export async function issueLink(db, eventId, content, now = Date.now()) {
  const secret = newSecret(), t = new Date(now).toISOString();
  await db.prepare("UPDATE event_manage_links SET revoked_at=?2 WHERE event_id=?1 AND revoked_at IS NULL").bind(eventId, t).run();
  await db.prepare("INSERT INTO event_manage_links(token_hash,event_id,created_at,expires_at) VALUES (?1,?2,?3,?4)")
    .bind(await sha256(secret), eventId, t, expiresFor(content)).run();
  return secret;
}
/** Stop every link of a run. */
export async function revokeLinks(db, eventId, now = Date.now()) {
  await db.prepare("UPDATE event_manage_links SET revoked_at=?2 WHERE event_id=?1 AND revoked_at IS NULL").bind(eventId, new Date(now).toISOString()).run();
}
