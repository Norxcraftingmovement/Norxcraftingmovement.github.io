import { verifiedCheckinRole, verifiedOwner, verifiedPrintRole } from "./orders-access.mjs";
import * as printApi from "./orders-print-api.mjs";
import { environmentGuard, eventsStagingGuard, eventsProductionGuard } from "./orders-guard.mjs";
import { assets } from "./generated/orders-admin-assets.mjs";
import * as api from "./orders-admin-api.mjs";
import * as svc from "./orders-service.mjs";
import { UserError } from "./orders-core.mjs";
import * as pay from "./payments.mjs";
import { getHome, reviewHome, publishHome } from "./website-home.mjs";
import { saveHomeRequest, websiteJson } from "./website-home-request.mjs";
import { siteStats, runStats, runList } from "./site-stats.mjs";
import * as eventManager from "./event-manager.mjs";
import { checkinEvents, checkinGift, checkinList, checkinSet, walkinAdd, walkinRemove } from "./event-checkin.mjs";
import * as places from "./admin-places.mjs";
import * as routesAdmin from "./routes-admin.mjs";
import { intakeCaller, intakeConfigured, intakeProfile } from "./intake-access.mjs";
import { ensureEventsSchema } from "./events-staging-setup.mjs";
import { runIntake, IntakeError, writerFeedAll } from "./event-intake.mjs";

import { productPublicationState, reviewProduct, publishProduct } from "./product-publication.mjs";
import { saveContentRequest } from "./product-content-request.mjs";
import * as drafts from "./product-drafts.mjs";
import { saveProductRequest, productImage } from "./product-images.mjs";
import { listNotifications, retryNotification, markNotificationReceived, notificationHistory, latencyStats, reportedNotificationReadiness } from "./orders-notify.mjs";
const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
const reply = (error, status) => Response.json({ error }, { status, headers });
const pageCsp = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";

export async function overview(env) {
  const one = async (sql) => (await env.ORDERS_DB.prepare(sql).first())?.n ?? 0;
  return {
    awaitingPayment: await one("SELECT COUNT(*) n FROM orders WHERE is_test=0 AND payment_status IN ('pending','slip_received') AND fulfillment_status!='cancelled'"),
    readyForProduction: await one("SELECT COUNT(*) n FROM orders WHERE is_test=0 AND payment_status='confirmed' AND fulfillment_status='received'"),
    awaitingShipment: await one("SELECT COUNT(*) n FROM orders WHERE is_test=0 AND fulfillment_status='ready_ship'"),
  };
}

const csvResponse = (csv, name) => new Response(csv, { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name.replace(/[^A-Za-z0-9._-]/g, "_")}"` } });
const decoded = new Map();
const bytes = (name) => { if (!decoded.has(name)) decoded.set(name, Uint8Array.from(atob(assets[name].base64), (c) => c.charCodeAt(0))); return decoded.get(name); };
const page = (name) => new Response(assets[name].text, { headers: { ...headers, "Content-Type": assets[name].type, "Content-Security-Policy": pageCsp + (["products.html", "product-content.html", "website.html"].includes(name) ? "; frame-src 'self'" : "") } });
const asset = (name) => {
  const a = assets[name];
  // Scripts and styles are re-checked on every load: a cached old script after a deploy would run against the new API.
  // (Hand-edited ?v= tags are not enough.) Fonts and images never change, so they stay cached.
  const cache = a.text === undefined ? "private, max-age=3600" : "private, no-cache";
  return new Response(a.text ?? bytes(name), { headers: { ...headers, "Cache-Control": cache, "Content-Type": a.type } });
};

// [method, pattern, kind, handler]. kind: "page" | "asset" (no DB) | "api" (guarded) | "write" (guarded + same-origin required)
const routes = [
  ["GET", /^\/admin\/website\/?$/, "page", () => page("website.html")],
  ["GET", /^\/api\/admin\/website\/home$/, "api", async(r,env)=>api.json({ok:true,...await getHome(env)})],
  ["PUT", /^\/api\/admin\/website\/home$/, "write", async(r,env,a)=>api.json({ok:true,...await saveHomeRequest(r,env,a)})],
  ["POST", /^\/api\/admin\/website\/home\/review$/, "write", async(r,env,a)=>api.json({ok:true,...await reviewHome(env,a,await websiteJson(r))})],
  ["POST", /^\/api\/admin\/website\/home\/publish$/, "write", async(r,env,a)=>api.json({ok:true,...await publishHome(env,a,await websiteJson(r))})],
  ["GET", /^\/admin\/stats\/?$/, "page", () => page("stats.html")],
  ["GET", /^\/admin\/stats\/run\/?$/, "page", () => page("stats-run.html")],
  ["GET", /^\/admin\/stats\/link\/?$/, "page", () => page("stats-link.html")],
  // Event system round 1 (test setup). Deliberately NOT /admin/events* — that path belongs to the older admin worker.
  ["GET", /^\/admin\/event-manager\/?$/, "page", () => page("event-manager.html")],
  ["GET", /^\/admin\/event-manager\/clubs\/?$/, "page", () => page("clubs.html")],
  // Routes pages on the website (2 Jan 2027): route facts, host clubs and eat/stay places per area.
  ["GET", /^\/admin\/event-manager\/routes\/?$/, "page", () => page("routes.html")],
  ["GET", /^\/api\/admin\/event-manager\/routes$/, "api", routesAdmin.list],
  ["PUT", /^\/api\/admin\/event-manager\/routes\/([a-z0-9][a-z0-9-]{1,59})$/, "write", routesAdmin.saveRoute],
  ["PUT", /^\/api\/admin\/event-manager\/route-areas\/([a-z0-9][a-z0-9-]{1,59})$/, "write", routesAdmin.saveArea],
  // Review inbox (30 Dec 2026, แมน "ผ่าน"): everything that came in by itself, waiting for the owner.
  ["GET", /^\/admin\/inbox\/?$/, "page", () => page("inbox.html")],
  ["GET", /^\/admin\/inbox\/ideas\/?$/, "page", () => page("journal-ideas.html")],
  ["GET", /^\/admin\/inbox\/articles\/?$/, "page", () => page("journal-articles.html")],
  // NORX place library (18 Dec 2026): list comes from the site's /api/events/places, the hide switch is here.
  ["GET", /^\/admin\/places\/?$/, "page", () => page("places.html")],
  ["GET", /^\/api\/admin\/places\/hidden$/, "api", places.hidden],
  ["POST", /^\/api\/admin\/places\/hide$/, "write", places.hide],
  ["GET", /^\/admin\/places\/add\/?$/, "page", () => page("place-add.html")],
  ["GET", /^\/api\/admin\/places\/added$/, "api", places.added],
  ["POST", /^\/api\/admin\/places\/read$/, "write", places.readLink],
  ["POST", /^\/api\/admin\/places\/add$/, "write", places.add],
  ["POST", /^\/api\/admin\/places\/remove$/, "write", places.remove],
  ["GET", /^\/api\/admin\/event-manager$/, "api", eventManager.list],
  ["POST", /^\/api\/admin\/event-manager$/, "write", eventManager.create],
  ["POST", /^\/api\/admin\/event-manager\/move-kids$/, "write", eventManager.addMoveKids],
  ["POST", /^\/api\/admin\/event-manager\/scout\/preview$/, "write", eventManager.scoutPreview],
  ["POST", /^\/api\/admin\/event-manager\/scout\/commit$/, "write", eventManager.scoutCommit],
  ["GET", /^\/api\/admin\/event-manager\/inbox$/, "api", eventManager.inbox],
  ["POST", /^\/api\/admin\/event-manager\/import$/, "write", eventManager.fileImport],
  ["POST", /^\/api\/admin\/event-manager\/(\d{1,12})\/scout-apply$/, "write", eventManager.applyNews],
  ["POST", /^\/api\/admin\/event-manager\/(\d{1,12})\/scout-dismiss$/, "write", eventManager.skipNews],
  ["POST", /^\/api\/admin\/event-manager\/held\/dismiss$/, "write", eventManager.dismissHeld],
  // Journal articles (1 Jan 2027): list for the owner, the owner's buttons, and the cover preview.
  ["GET", /^\/api\/admin\/journal$/, "api", eventManager.articleList],
  ["GET", /^\/api\/admin\/journal\/ideas$/, "api", eventManager.ideaList],
  ["POST", /^\/api\/admin\/journal\/ideas$/, "write", eventManager.ideaAdd],
  ["POST", /^\/api\/admin\/journal\/ideas\/(idea-[a-z0-9]{10,32})$/, "write", eventManager.ideaEdit],
  ["POST", /^\/api\/admin\/journal\/ideas\/(idea-[a-z0-9]{10,32})\/remove$/, "write", eventManager.ideaRemove],
  ["POST", /^\/api\/admin\/journal\/([a-zA-Z0-9_-]{1,100})\/(publish|return|reject|hide|show)$/, "write", eventManager.articleMove],
  ["GET", /^\/api\/admin\/journal\/([a-zA-Z0-9_-]{1,100})\/cover$/, "api", eventManager.articleCover],
  ["POST", /^\/api\/admin\/journal\/([a-zA-Z0-9_-]{1,100})\/cover\/check$/, "write", eventManager.coverCheck],
  ["POST", /^\/api\/admin\/journal\/([a-zA-Z0-9_-]{1,100})\/cover$/, "write", eventManager.coverSet],
  ["POST", /^\/api\/admin\/journal\/([a-zA-Z0-9_-]{1,100})\/edit$/, "write", eventManager.articleEdit],
  ["POST", /^\/api\/admin\/journal\/([a-zA-Z0-9_-]{1,100})\/cover\/photo$/, "write", eventManager.coverUpload],
  ["POST", /^\/api\/admin\/journal\/([a-zA-Z0-9_-]{1,100})\/cover\/share$/, "write", eventManager.coverShare],
  ["GET", /^\/api\/admin\/event-manager\/clubs$/, "api", eventManager.clubList],
  ["POST", /^\/api\/admin\/event-manager\/clubs$/, "write", eventManager.clubCreate],
  ["PUT", /^\/api\/admin\/event-manager\/clubs\/([a-z0-9][a-z0-9-]{1,59})$/, "write", eventManager.clubUpdate],
  ["GET", /^\/api\/admin\/event-manager\/clubs\/([a-z0-9][a-z0-9-]{1,59})\/logo$/, "api", eventManager.clubLogo],
  ["POST", /^\/api\/admin\/event-manager\/clubs\/([a-z0-9][a-z0-9-]{1,59})\/logo$/, "write", eventManager.clubLogoUpload],
  ["DELETE", /^\/api\/admin\/event-manager\/clubs\/([a-z0-9][a-z0-9-]{1,59})\/logo$/, "write", eventManager.clubLogoRemove],
  ["GET", /^\/api\/admin\/event-manager\/(\d{1,12})$/, "api", eventManager.get],
  ["PUT", /^\/api\/admin\/event-manager\/(\d{1,12})$/, "write", eventManager.update],
  ["POST", /^\/api\/admin\/event-manager\/(\d{1,12})\/status$/, "write", eventManager.status],
  ["GET", /^\/api\/admin\/event-manager\/(\d{1,12})\/registrations$/, "api", eventManager.registrations],
  ["POST", /^\/api\/admin\/event-manager\/(\d{1,12})\/sender-review$/, "write", eventManager.senderReview],
  ["POST", /^\/api\/admin\/event-manager\/(\d{1,12})\/sender-link$/, "write", eventManager.senderLink],
  ["GET", /^\/api\/admin\/event-manager\/(\d{1,12})\/poster$/, "api", eventManager.poster],
  ["POST", /^\/api\/admin\/event-manager\/(\d{1,12})\/poster$/, "write", eventManager.uploadPoster],
  ["POST", /^\/api\/admin\/event-manager\/(\d{1,12})\/studio-poster$/, "write", eventManager.studioPoster],
  ["DELETE", /^\/api\/admin\/event-manager\/(\d{1,12})\/poster$/, "write", eventManager.removePoster],
  ["GET", /^\/api\/admin\/event-manager\/(\d{1,12})\/cover$/, "api", eventManager.cover],
  ["POST", /^\/api\/admin\/event-manager\/(\d{1,12})\/cover$/, "write", eventManager.uploadCover],
  ["PUT", /^\/api\/admin\/event-manager\/(\d{1,12})\/after$/, "write", eventManager.saveAfter],
  ["POST", /^\/api\/admin\/event-manager\/(\d{1,12})\/after\/photos$/, "write", eventManager.uploadAfterPhoto],
  ["GET", /^\/api\/admin\/event-manager\/(\d{1,12})\/after\/photos\/([a-f0-9]{32})$/, "api", eventManager.afterPhoto],
  ["GET", /^\/api\/admin\/stats$/, "api", async (r, env) => { const q = new URL(r.url).searchParams; return api.json({ ok: true, ...(await siteStats(env, q.get("days") === "30" ? 30 : 7, { from: q.get("from") || undefined, to: q.get("to") || undefined })) }); }],
  ["GET", /^\/api\/admin\/stats\/run$/, "api", async (r, env) => { const id = +new URL(r.url).searchParams.get("id"); if (!Number.isInteger(id) || id < 1) throw new UserError("ไม่พบนัดนี้"); return api.json({ ok: true, ...(await runStats(env, id)) }); }],
  ["GET", /^\/api\/admin\/stats\/runs$/, "api", async (r, env) => api.json({ ok: true, ...(await runList(env, 20)) })],
  ["GET", /^\/api\/admin\/overview$/, "api", async (r, env) => api.json(await overview(env))],
  ["GET", /^\/api\/admin\/settings\/sender$/, "api", (r, env) => api.senderResponse(env)],
  ["PUT", /^\/api\/admin\/settings\/sender$/, "write", (r, env, a) => api.putSender(r, env, a)],
  ["GET", /^\/api\/admin\/labels\/orders$/, "api", (r, env) => api.labelOrders(new URL(r.url), env)],
  ["POST", /^\/api\/admin\/labels\/data$/, "write", (r, env) => api.labelData(r, env)],
  ["POST", /^\/api\/admin\/labels\/printed$/, "write", (r, env, a) => api.markPrinted(r, env, a)],
  ["PUT", /^\/api\/admin\/orders\/(\d{1,12})\/address$/, "write", (r, env, a, m) => api.putAddress(r, env, a, +m[1])],
  ["PUT", /^\/api\/admin\/orders\/(\d{1,12})\/shipment$/, "write", (r, env, a, m) => api.putShipment(r, env, a, +m[1])],
  ["POST", /^\/api\/admin\/shipments\/batch$/, "write", (r, env, a) => api.shipBatch(r, env, a)],
  ["GET", /^\/api\/admin\/production\/receipts$/, "api", async (r, env) => {
    const q = new URL(r.url).searchParams;
    return api.json({ ok: true, ...(await svc.receiptLines(env, q.get("round"), q.get("includeTest") === "1")) });
  }],
  ["POST", /^\/api\/admin\/production\/receipts$/, "write", async (r, env, a) => {
    const b = await r.json().catch(() => null);
    if (!b) return api.json({ ok: false, error: "BAD_REQUEST" }, 400);
    return api.json({ ok: true, ...(await svc.receivePartial(env, a, { round: b.round, lines: b.lines, includeTest: b.includeTest === true })) });
  }],
  ["GET", /^\/api\/admin\/orders$/, "api", async (r, env) => {
    const q = new URL(r.url).searchParams;
    // Codex audit #11: filters apply before the page limit; `total` says how many match so the page can say "เห็น 200 จาก 350".
    const filters = {
      round: q.get("round") || undefined,
      status: q.get("status") || undefined,
      q: (q.get("q") || "").slice(0, 60) || undefined,
      queue: q.get("queue"),
      step: q.get("step") || undefined,
      includeTest: q.get("includeTest") !== "0",
    };
    const limit = Math.min(Math.max(Number(q.get("limit")) || 200, 1), 500), offset = Math.max(Number(q.get("offset")) || 0, 0);
    return api.json({ ok: true, orders: await svc.listOrders(env, { ...filters, limit, offset }), total: await svc.countOrders(env, filters), limit, offset });
  }],
  ["POST", /^\/api\/admin\/orders\/((?:NORX|TEST)-[A-Za-z0-9-]{1,60})\/status$/, "write", async (r, env, a, m) => { const b = await r.json().catch(() => null); if (!b || typeof b.from !== "string" || typeof b.to !== "string") return api.json({ ok: false, error: "BAD_REQUEST" }, 400); return api.json({ ok: true, ...(await svc.changeStatus(env, a, { orderNo: m[1], from: b.from, to: b.to, amount: b.amount, bankTxnRef: b.bankTxnRef })) }); }],
  ["POST", /^\/api\/admin\/orders\/((?:NORX|TEST)-[A-Za-z0-9-]{1,60})\/items\/size$/, "write", async (r, env, a, m) => { const b = await r.json().catch(() => null); if (!b || !Number.isSafeInteger(b.itemId) || typeof b.from !== "string" || typeof b.to !== "string") return api.json({ ok: false, error: "BAD_REQUEST" }, 400); return api.json({ ok: true, ...(await svc.changeItemSize(env, a, { orderNo: m[1], itemId: b.itemId, from: b.from, to: b.to, qty: b.qty })) }); }],
  ["GET", /^\/api\/admin\/rounds$/, "api", async (r, env) => api.json({ ok: true, ...(await svc.roundsWithSummary(env, Date.now())) })],
  ["POST", /^\/api\/admin\/rounds$/, "write", async (r, env, a) => api.json({ ok: true, ...(await svc.saveRound(env, a, await r.json().catch(() => ({})))) })],
  ["POST", /^\/api\/admin\/rounds\/(ROUND-\d{3,})\/(open|close|cancel-unpaid|send-to-shop)$/, "write", async (r, env, a, m) => {
    const b = await r.json().catch(() => ({}));
    const out = m[2] === "open" ? await svc.openRound(env, a, m[1]) : m[2] === "close" ? await svc.closeRound(env, a, m[1]) : m[2] === "cancel-unpaid" ? await svc.cancelUnpaid(env, a, m[1], b.expected) : await svc.sendToShop(env, a, m[1], b.expectedPieces);
    return api.json({ ok: true, ...(out ?? {}) });
  }],
  ["GET", /^\/api\/admin\/dashboard$/, "api", async (r, env) => api.json({ ok: true, ...(await svc.dashboard(env, { includeTest: new URL(r.url).searchParams.get("includeTest") === "1" })) })],
  // Receive by count across lots, the packing list and the step-bar counts (receive → pack → ship / pick-up).
  ["GET", /^\/api\/admin\/receive\/pool$/, "api", async (r, env) => api.json({ ok: true, ...(await svc.receivePool(env, new URL(r.url).searchParams.get("includeTest") === "1")) })],
  ["POST", /^\/api\/admin\/receive\/counted$/, "write", async (r, env, a) => {
    const b = await r.json().catch(() => null); if (!b) return api.json({ ok: false, error: "BAD_REQUEST" }, 400);
    return api.json({ ok: true, ...(await svc.receiveCounted(env, a, { lines: b.lines, includeTest: b.includeTest === true })) });
  }],
  ["GET", /^\/api\/admin\/packing$/, "api", async (r, env) => api.json({ ok: true, ...(await svc.packingList(env, { includeTest: new URL(r.url).searchParams.get("includeTest") === "1" })) })],
  ["POST", /^\/api\/admin\/packing\/packed$/, "write", async (r, env, a) => {
    const b = await r.json().catch(() => null); if (!b) return api.json({ ok: false, error: "BAD_REQUEST" }, 400);
    return api.json({ ok: true, ...(await svc.setPacked(env, a, { orderNos: b.orderNos, packed: b.packed })) });
  }],
  ["GET", /^\/api\/admin\/workflow\/counts$/, "api", async (r, env) => api.json({ ok: true, ...(await svc.workflowCounts(env, { includeTest: new URL(r.url).searchParams.get("includeTest") === "1" })) })],
  ["GET", /^\/api\/admin\/production\/summary$/, "api", async (r, env) => { const q = new URL(r.url).searchParams; return api.json({ ok: true, ...(await svc.productionSummary(env, { round: q.get("round") || "", includeTest: q.get("includeTest") === "1" })) }); }],
  ["GET", /^\/api\/admin\/production\/summary\.csv$/, "api", async (r, env) => { const q = new URL(r.url).searchParams; const csv = svc.productionCsv(await svc.productionSummary(env, { round: q.get("round") || "", includeTest: q.get("includeTest") === "1" })); return csvResponse(csv, "NORX-production-" + (q.get("round") || "all") + ".csv"); }],
  ["POST", /^\/api\/admin\/production\/items-status$/, "write", async (r, env, a) => { const b = await r.json().catch(() => null); if (!b) return api.json({ ok: false, error: "BAD_REQUEST" }, 400); return api.json({ ok: true, ...(await svc.setItemsStatus(env, a, { round: String(b.round || ""), from: b.from, to: b.to, product: b.product || null, sleeve: b.sleeve || null, size: b.size || null, expected: b.expected, includeTest: b.includeTest !== false })) }); }],
  ["GET", /^\/api\/admin\/orders\/export\.csv$/, "api", async (r, env) => { const q = new URL(r.url).searchParams; return csvResponse(await svc.ordersCsv(env, env.MEDIA_ADMIN_EMAIL_HASH, { round: q.get("round") || undefined, status: q.get("status") || undefined, q: (q.get("q") || "").slice(0, 60) || undefined, step: q.get("step") || undefined, queue: q.get("queue") || undefined, includeTest: q.get("includeTest") !== "0" }), "NORX-orders-" + (q.get("round") || "all") + ".csv"); }],
  ["GET", /^\/admin\/?$/, "page", () => page("overview.html")],
  ["GET", /^\/admin\/production\/?$/, "page", () => page("production.html")],
  ["GET", /^\/admin\/products\/?$/, "page", () => page("products.html")],
  ["GET", /^\/api\/admin\/product-images\/([0-9a-f-]{36}\.(?:jpg|png|webp))$/, "api", (r, env, a, m) => productImage(env, m[1])],
  ["GET", /^\/admin\/products\/\d{1,12}\/content\/?$/, "page", () => page("product-content.html")],
  ["GET", /^\/api\/admin\/products\/(\d{1,12})\/content$/, "api", async (r,env,a,m) => api.json({ok:true,...(await productPublicationState(env,+m[1]))})],
  ["PUT", /^\/api\/admin\/products\/(\d{1,12})\/content$/, "write", async (r,env,a,m) => api.json({ok:true,...(await productPublicationState(env,+m[1],await saveContentRequest(r,env,a,+m[1])))})],
  ["POST", /^\/api\/admin\/products\/(\d{1,12})\/content\/review$/, "write", async (r,env,a,m) => api.json({ok:true,...(await reviewProduct(env,a,+m[1],await websiteJson(r)))})],
  ["POST", /^\/api\/admin\/products\/(\d{1,12})\/content\/publish$/, "write", async (r,env,a,m) => api.json({ok:true,...(await publishProduct(env,a,+m[1],await websiteJson(r)))})],
  ["GET", /^\/api\/admin\/products$/, "api", async (r, env) => api.json({ ok: true, ...(await drafts.listProducts(env)) })],
  ["POST", /^\/api\/admin\/products$/, "write", async (r, env, a) => api.json({ ok: true, product: await saveProductRequest(r, env, a) })],
  ["PUT", /^\/api\/admin\/products\/(\d{1,12})$/, "write", async (r, env, a, m) => api.json({ ok: true, product: await saveProductRequest(r, env, a, +m[1]) })],
  ["GET", /^\/api\/admin\/settings\/payment$/, "api", async (r, env) => api.json({ ok: true, payment: pay.publicPaymentSettings(await pay.getPaymentSettings(env), await pay.outstandingRequests(env)) })],
  ["POST", /^\/api\/admin\/payments\/revoke-outstanding$/, "write", async (r, env, a) => api.json({ ok: true, ...(await pay.revokeOutstanding(env, a, await r.json().catch(() => ({})))) })],
  ["PUT", /^\/api\/admin\/settings\/payment$/, "write", async (r, env, a) => api.json({ ok: true, payment: await pay.putPaymentSettings(env, a, await r.json().catch(() => ({}))) })],
  ["POST", /^\/api\/admin\/settings\/payment\/verify$/, "write", async (r, env, a) => api.json({ ok: true, payment: await pay.verifyPaymentSettings(env, a, await r.json().catch(() => ({}))) })],
  ["GET", /^\/api\/admin\/settings\/payment\/preview\.svg$/, "api", async (r, env) => { const svg = await pay.previewSvg(env); return svg ? new Response(svg, { headers: { ...headers, "Content-Type": "image/svg+xml; charset=utf-8" } }) : api.json({ ok: false, error: "NOT_CONFIGURED" }, 404); }],
  ["GET", /^\/api\/admin\/integrity$/, "api", async (r, env) => api.json({ ok: true, violations: await svc.paymentIntegrity(env) })],
  ["GET", /^\/api\/admin\/pulse$/, "api", async (r, env) => api.json({ ok: true, ...(await svc.pulse(env)) })],
  ["GET", /^\/api\/admin\/notifications$/, "api", async (r, env) => api.json({ ok: true, notifications: await listNotifications(env), readiness: await reportedNotificationReadiness(env, async () => (await svc.getSetting(env, "storefront"))?.notifyTo ?? null) })],
  ["GET", /^\/api\/admin\/notifications\/(\d{1,12})\/history$/, "api", async (r, env, a, m) => api.json({ ok: true, ...(await notificationHistory(env, +m[1])) })],
  ["POST", /^\/api\/admin\/notifications\/(\d{1,12})\/received$/, "write", async (r, env, a, m) => api.json({ ok: true, marked: await markNotificationReceived(env, +m[1]) })],
  ["POST", /^\/api\/admin\/notifications\/(\d{1,12})\/retry$/, "write", async (r, env, a, m) => api.json({ ok: true, retried: await retryNotification(env, +m[1]) })],
  ["GET", /^\/api\/admin\/metrics\/latency$/, "api", async (r, env) => api.json({ ok: true, latency: await latencyStats(env) })],
  ["GET", /^\/api\/admin\/settings\/storefront$/, "api", async (r, env) => api.json({ ok: true, storefront: await api.getStorefront(env) })],
  ["PUT", /^\/api\/admin\/settings\/storefront$/, "write", (r, env, a) => api.putStorefront(r, env, a)],
  ["PUT", /^\/api\/admin\/settings\/rolling$/, "write", (r, env, a) => api.putRolling(r, env, a)],
  ["GET", /^\/admin\/orders\/?$/, "page", () => page("orders.html")],
  ["GET", /^\/admin\/shipping\/?$/, "page", () => page("shipping.html")],
  ["GET", /^\/admin\/packing\/?$/, "page", () => page("packing.html")],
  ["GET", /^\/admin\/pickup\/?$/, "page", () => page("pickup.html")],
  ["GET", /^\/admin\/settings\/?$/, "page", () => page("settings.html")],
  ["GET", /^\/admin\/assets\/([A-Za-z0-9._-]+)$/, "asset", (r, env, a, m) => (m[1] in assets && !m[1].endsWith(".html") ? asset(m[1]) : reply("NOT_FOUND", 404))],
];

// Print-only surface (helper who prints labels). Separate paths so a dedicated, narrower Cloudflare Access app can
// cover exactly these; its assets live under /admin/print/assets/ for the same reason (the owner app covers /admin/assets/).
const PRINT_ASSETS = new Set(["print-app.mjs", "common.mjs", "back-close.mjs", "label-canvas.mjs", "label-layout.mjs", "pdf-writer.mjs", "png-meta.mjs", "style.css", "theme.css", "norx-logo.png"]);
const printAsset = (name) => {
  if (!(name in assets) || !(PRINT_ASSETS.has(name) || /^sarabun-[a-z]+-\d{3}-normal\.woff2$/.test(name))) return reply("NOT_FOUND", 404);
  const a = assets[name];
  if (a.text === undefined) return asset(name);
  return new Response(a.text.replaceAll("/admin/assets/", "/admin/print/assets/"), { headers: { ...headers, "Cache-Control": "private, no-cache", "Content-Type": a.type } });
};
// Check-in desk (owner, or a check-in helper on their own phone). Separate paths and assets, same idea as printing.
const CHECKIN_ASSETS = new Set(["checkin-app.mjs", "back-close.mjs", "checkin.css", "style.css", "theme.css"]);
const checkinAsset = (name) => {
  if (!(name in assets) || !(CHECKIN_ASSETS.has(name) || /^sarabun-[a-z]+-\d{3}-normal\.woff2$/.test(name))) return reply("NOT_FOUND", 404);
  const a = assets[name];
  if (a.text === undefined) return asset(name);
  return new Response(a.text.replaceAll("/admin/assets/", "/admin/checkin/assets/"), { headers: { ...headers, "Cache-Control": "private, no-cache", "Content-Type": a.type } });
};
const checkinPage = () => new Response(assets["checkin.html"].text.replaceAll("/admin/assets/", "/admin/checkin/assets/"), { headers: { ...headers, "Content-Type": assets["checkin.html"].type, "Content-Security-Policy": pageCsp } });
// Offline copy of the desk (pressed "เตรียมใช้ออฟไลน์" on a phone). Served inside /admin/checkin/ so its scope stays there.
const checkinWorker = () => new Response(assets["checkin-sw.mjs"].text, { headers: { ...headers, "Cache-Control": "no-cache", "Content-Type": "text/javascript; charset=utf-8" } });
const checkinRoutes = [
  ["GET", /^\/admin\/checkin\/?$/, "page", checkinPage],
  ["GET", /^\/admin\/checkin\/sw\.js$/, "asset", checkinWorker],
  ["GET", /^\/admin\/checkin\/assets\/([A-Za-z0-9._-]+)$/, "asset", (r, env, a, m) => checkinAsset(m[1])],
  ["GET", /^\/api\/admin\/checkin$/, "api", (r, env) => checkinEvents(env)],
  ["GET", /^\/api\/admin\/checkin\/e\/([a-z0-9-]{3,60})$/, "api", (r, env, a, m) => checkinList(env, m[1])],
  ["POST", /^\/api\/admin\/checkin\/e\/([a-z0-9-]{3,60})$/, "write", (r, env, a, m) => checkinSet(r, env, m[1])],
  ["POST", /^\/api\/admin\/checkin\/e\/([a-z0-9-]{3,60})\/gift$/, "write", (r, env, a, m) => checkinGift(r, env, m[1])],
  ["POST", /^\/api\/admin\/checkin\/e\/([a-z0-9-]{3,60})\/walkin$/, "write", (r, env, a, m) => walkinAdd(r, env, m[1])],
  ["POST", /^\/api\/admin\/checkin\/e\/([a-z0-9-]{3,60})\/walkin-remove$/, "write", (r, env, a, m) => walkinRemove(r, env, m[1])],
];
const printRoutes = [
  ["GET", /^\/admin\/print\/?$/, "page", () => page("print.html")],
  ["GET", /^\/admin\/print\/assets\/([A-Za-z0-9._-]+)$/, "asset", (r, env, a, m) => printAsset(m[1])],
  ["GET", /^\/api\/admin\/print\/orders$/, "api", (r, env) => printApi.printOrders(new URL(r.url), env)],
  ["POST", /^\/api\/admin\/print\/labels$/, "write", (r, env) => printApi.printLabels(r, env)],
  ["POST", /^\/api\/admin\/print\/printed$/, "write", (r, env, a) => printApi.printMarked(r, env, a)],
];
const intakeHits = new Map();
async function intakeRoute(request, env) {
  const feedOnly = new URL(request.url).searchParams.get("feed") === "1";
  const profile = intakeProfile(env);
  if (!profile) return reply("NOT_FOUND", 404);
  if (!(await intakeCaller(request, env, undefined, undefined, { readOnly: feedOnly }))) return reply("ACCESS_REQUIRED", 403);
  if (request.method !== "POST") return reply("METHOD", 405);
  if (!env.EVENTS_DB) return reply("NOT_CONFIGURED", 503);
  const live = profile.mode === "writer";
  // Review P0 (30 Dec 2026): prove which database this is before anything is read, made or written.
  // Test system: the staging marker. Live Journal writer (1 Jan 2027): the production marker.
  if (!(await (live ? eventsProductionGuard(env) : eventsStagingGuard(env)))) return reply("ENVIRONMENT_MISMATCH", 503);
  // At most 30 batches a minute per Worker instance: enough for a daily job, small enough to stop a loop.
  const minute = Math.floor(Date.now() / 60000);
  for (const k of intakeHits.keys()) if (k !== minute) intakeHits.delete(k);
  const n = (intakeHits.get(minute) || 0) + 1; intakeHits.set(minute, n);
  if (n > 30) return reply("RATE_LIMITED", 429);
  // ?feed=1: read only. What the writer needs before it writes (ideas typed in /admin, articles sent back), with no batch.
  // It answers before the schema setup, so it never writes (Codex #124 P2); a missing table reads as an empty list.
  if (feedOnly) {
    try { return Response.json({ ok: true, ...(await writerFeedAll(env.EVENTS_DB)) }, { headers }); }
    catch { return reply("SERVER_ERROR", 500); }
  }
  // The live database's tables are made by hand at release; the live path never runs the schema setup.
  if (!live) { try { await ensureEventsSchema(env.EVENTS_DB); } catch { return reply("SETUP_FAILED", 503); } }
  try {
    const body = await eventManager.readJson(request);
    // Live: Journal articles only. One item of any other kind and nothing in the batch is read or written.
    if (live && !(Array.isArray(body?.items) && body.items.length && body.items.every((it) => it && typeof it === "object" && it.kind === "article"))) return reply("ARTICLES_ONLY", 400);
    const dryRun = new URL(request.url).searchParams.get("dry") === "1";
    return Response.json({ ok: true, ...(await runIntake(env.EVENTS_DB, body, { actor: live ? "intake:github-writer" : "intake:github", dryRun, via: "api", media: env.EVENT_MEDIA || null, withFeed: !live })) }, { headers });
  } catch (e) {
    if (e instanceof IntakeError) return Response.json({ ok: false, error: e.code }, { status: e.status, headers });
    return reply("SERVER_ERROR", 500);
  }
}
// Read-only description of both tables for tests (method, pattern, kind).
export const ROUTE_TABLE = { owner: routes.map(([m, p, k]) => [m, p, k]), print: printRoutes.map(([m, p, k]) => [m, p, k]), checkin: checkinRoutes.map(([m, p, k]) => [m, p, k]) };

// Every route: allowlist -> host -> method -> identity (owner routes: owner only; print routes: owner or printer;
// check-in routes: owner or check-in helper)
// -> (api) environment guard -> (write) same-origin -> handler.
export default {
  async fetch(request, env, ctx) {
    const u = new URL(request.url);
    if (u.origin !== env.ORDERS_ALLOWED_ORIGIN) return reply("NOT_FOUND", 404);
    // Machine intake (test system, 30 Dec 2026; live Journal writer, articles only, 1 Jan 2027): its own Access app
    // (Bypass on that one path) and GitHub's signed token, never the owner's sign-in. Answers 404 wherever it is not switched on.
    if (u.pathname === "/api/admin/event-manager/intake") return intakeRoute(request, env);
    const print = printRoutes.some((r) => r[1].test(u.pathname)), desk = !print && checkinRoutes.some((r) => r[1].test(u.pathname));
    const hits = (print ? printRoutes : desk ? checkinRoutes : routes).map((r) => [r, u.pathname.match(r[1])]).filter(([, m]) => m);
    if (!hits.length) return reply("NOT_FOUND", 404);
    const hit = hits.find(([r]) => r[0] === request.method || (r[0] === "GET" && request.method === "HEAD"));
    if (!hit) return reply("METHOD", 405);
    let actor;
    if (print || desk) {
      const who = await (print ? verifiedPrintRole : verifiedCheckinRole)(ctx, env);
      if (!who) return reply("ACCESS_REQUIRED", 403);
      actor = who.actor;
    } else {
      if (!(await verifiedOwner(ctx, env))) return reply("ACCESS_REQUIRED", 403);
      actor = env.MEDIA_ADMIN_EMAIL_HASH;
    }
    const [[, , kind, handler], m] = hit;
    if (kind === "api" || kind === "write") {
      if (!(await environmentGuard(env))) return reply("ENVIRONMENT_MISMATCH", 503);
      if (kind === "write" && request.headers.get("Origin") !== env.ORDERS_ALLOWED_ORIGIN) return reply("CROSS_ORIGIN", 403);
      // Staging with an events database (review round 2, P0): every api/write route proves the events database is the
      // staging one first, whether or not the machine intake is on. The tables are made on first use only on the test system.
      if (env.ENVIRONMENT === "staging" && env.EVENTS_DB) {
        if (!(await eventsStagingGuard(env))) return reply("ENVIRONMENT_MISMATCH", 503);
        if (intakeConfigured(env)) { try { await ensureEventsSchema(env.EVENTS_DB); } catch { return reply("SETUP_FAILED", 503); } }
      }
    }
    try { return await handler(request, env, actor, m); } catch (e) { return e instanceof UserError ? Response.json({ ok: false, error: e.code || "USER_ERROR", message: e.message }, { status: e.status || 400, headers }) : reply("SERVER_ERROR", 500); }
  },
};
