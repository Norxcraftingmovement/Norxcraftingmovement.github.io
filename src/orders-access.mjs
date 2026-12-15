// Owner check for the Orders Workers (copy of the logic in admin-access-worker.mjs, kept separate on purpose:
// importing that module would bundle the Events/Media admin code into the Orders Workers. A differential test keeps both identical).
// Only Cloudflare-provided invocation identity is trusted, never user-supplied headers. Fails closed on any misconfiguration.
export async function verifiedOwner(ctx, env) {
  try {
    if (env.MEDIA_ADMIN_ENABLED !== "1" || !ctx?.access || ctx.access.aud !== env.MEDIA_ACCESS_AUD || !env.MEDIA_ACCESS_AUD || !/^[a-f0-9]{64}$/.test(env.MEDIA_ADMIN_EMAIL_HASH ?? "")) return false;
    const identity = await ctx.access.getIdentity();
    if (typeof identity?.email !== "string") return false;
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity.email.toLowerCase()));
    return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("") === env.MEDIA_ADMIN_EMAIL_HASH;
  } catch { return false; }
}

// Print-only helper role, used ONLY by the /admin/print* and /api/admin/print/* routes (never by owner routes).
// Returns { role: "owner" | "printer", actor: <sha256 of the e-mail> } or null. Same trust rules as verifiedOwner:
// Cloudflare-provided identity only, exact audience, e-mail digest; any misconfiguration fails closed.
// - owner: the owner digest via the owner Access app audience OR the dedicated print Access app audience.
// - printer: a digest listed in ORDERS_PRINTER_EMAIL_HASHES, and ONLY via the dedicated print Access app audience
//   (ORDERS_PRINT_ACCESS_AUD, which must differ from the owner app's). The print Access app covers only the print
//   paths, so Cloudflare itself keeps a printer away from every owner path even before this check runs.
const HEX64 = /^[a-f0-9]{64}$/;
export function printerDigests(env) {
  const list = typeof env.ORDERS_PRINTER_EMAIL_HASHES === "string" ? env.ORDERS_PRINTER_EMAIL_HASHES.split(",").map((s) => s.trim()) : [];
  return list.length <= 5 && list.every((h) => HEX64.test(h)) ? list.filter((h) => h !== env.MEDIA_ADMIN_EMAIL_HASH) : [];
}
export async function verifiedPrintRole(ctx, env) {
  try {
    const ownerAud = env.MEDIA_ACCESS_AUD, printAud = env.ORDERS_PRINT_ACCESS_AUD;
    if (env.MEDIA_ADMIN_ENABLED !== "1" || !ctx?.access || typeof ownerAud !== "string" || !ownerAud || !HEX64.test(env.MEDIA_ADMIN_EMAIL_HASH ?? "")) return null;
    const printAudOk = typeof printAud === "string" && HEX64.test(printAud) && printAud !== ownerAud; // Access AUD tags are 64 hex; placeholders fail closed
    const aud = ctx.access.aud;
    if (aud !== ownerAud && !(printAudOk && aud === printAud)) return null;
    const identity = await ctx.access.getIdentity();
    if (typeof identity?.email !== "string") return null;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity.email.toLowerCase()));
    const actor = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    if (actor === env.MEDIA_ADMIN_EMAIL_HASH) return { role: "owner", actor };
    if (printAudOk && aud === printAud && printerDigests(env).includes(actor)) return { role: "printer", actor };
    return null;
  } catch { return null; }
}

// Check-in helper role: same design as the print helper, for the arrivals check-in desk only (/admin/checkin* and
// /api/admin/checkin/*). Lets a few volunteers open the same check-in list on their own phones without reaching
// anything else in the Admin. Needs its own Cloudflare Access app (ORDERS_CHECKIN_ACCESS_AUD) covering just those
// paths, and the helpers' e-mail digests in ORDERS_CHECKIN_EMAIL_HASHES (at most ten). Fails closed like the others.
export function checkinDigests(env) {
  const list = typeof env.ORDERS_CHECKIN_EMAIL_HASHES === "string" ? env.ORDERS_CHECKIN_EMAIL_HASHES.split(",").map((s) => s.trim()) : [];
  return list.length <= 10 && list.every((h) => HEX64.test(h)) ? list.filter((h) => h !== env.MEDIA_ADMIN_EMAIL_HASH) : [];
}
export async function verifiedCheckinRole(ctx, env) {
  try {
    const ownerAud = env.MEDIA_ACCESS_AUD, deskAud = env.ORDERS_CHECKIN_ACCESS_AUD;
    if (env.MEDIA_ADMIN_ENABLED !== "1" || !ctx?.access || typeof ownerAud !== "string" || !ownerAud || !HEX64.test(env.MEDIA_ADMIN_EMAIL_HASH ?? "")) return null;
    const deskAudOk = typeof deskAud === "string" && HEX64.test(deskAud) && deskAud !== ownerAud && deskAud !== env.ORDERS_PRINT_ACCESS_AUD;
    const aud = ctx.access.aud;
    if (aud !== ownerAud && !(deskAudOk && aud === deskAud)) return null;
    const identity = await ctx.access.getIdentity();
    if (typeof identity?.email !== "string") return null;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity.email.toLowerCase()));
    const actor = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    if (actor === env.MEDIA_ADMIN_EMAIL_HASH) return { role: "owner", actor };
    if (deskAudOk && aud === deskAud && checkinDigests(env).includes(actor)) return { role: "checkin", actor };
    return null;
  } catch { return null; }
}
