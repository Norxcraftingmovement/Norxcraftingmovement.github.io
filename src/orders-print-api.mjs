// Print-only API for a helper who prints shipping labels (role "printer") and for the owner on the same page.
// Called only after verifiedPrintRole() and the environment guard (see orders-admin-worker.mjs).
// Data minimisation: only paid, not-yet-shipped, non-cancelled shipping orders are visible, and only the fields a
// label needs. No money, payment references, tracking numbers, notes, settings or customer e-mail are ever returned.
// The only write is the reprint counter (shipments.label_printed_count), never an order or payment status.
import { json } from "./orders-admin-api.mjs";

export const PRINT_SCOPE = "o.delivery='ship' AND o.payment_status='confirmed' AND o.fulfillment_status IN ('received','in_production','qc','ready_ship') AND s.shipped_at IS NULL";
const bad = (code, status = 400) => json({ ok: false, error: code }, status);
const clean = (v, max) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max) : "");
const like = (s) => "%" + s.replace(/[\\%_]/g, (c) => "\\" + c) + "%";
const ids = (v) => Array.isArray(v) && v.length > 0 && v.length <= 50 && v.every((n) => Number.isSafeInteger(n) && n > 0) ? [...new Set(v)] : null;
const marks = (n) => n.map(() => "?").join(",");

async function body(request) {
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return null;
  const text = await request.text();
  if (text.length > 8192) return null;
  try { const v = JSON.parse(text); return v && typeof v === "object" && !Array.isArray(v) ? v : null; } catch { return null; }
}

async function inScope(env, list) {
  const { results } = await env.ORDERS_DB.prepare(
    `SELECT o.id FROM orders o JOIN shipping_addresses a ON a.order_id=o.id LEFT JOIN shipments s ON s.order_id=o.id
     WHERE ${PRINT_SCOPE} AND o.id IN (${marks(list)})`).bind(...list).all();
  return new Set(results.map((r) => r.id));
}

export async function printOrders(url, env) {
  const q = clean(url.searchParams.get("q") ?? "", 60), printed = url.searchParams.get("printed");
  const where = [PRINT_SCOPE], args = [];
  if (q) { where.push("(o.order_no LIKE ? ESCAPE '\\' OR a.recipient LIKE ? ESCAPE '\\')"); args.push(like(q), like(q)); }
  if (printed === "0") where.push("COALESCE(s.label_printed_count,0)=0");
  if (printed === "1") where.push("COALESCE(s.label_printed_count,0)>0");
  const { results } = await env.ORDERS_DB.prepare(
    `SELECT o.id, o.order_no AS orderNo, o.is_test AS isTest, a.recipient, COALESCE(s.label_printed_count,0) AS printedCount,
            CASE WHEN o.fulfillment_status='ready_ship' THEN 1 ELSE 0 END AS ready,
            (SELECT COALESCE(SUM(qty),0) FROM order_items i WHERE i.order_id=o.id) AS itemCount
     FROM orders o JOIN shipping_addresses a ON a.order_id=o.id LEFT JOIN shipments s ON s.order_id=o.id
     WHERE ${where.join(" AND ")} ORDER BY ready DESC, o.id ASC LIMIT 100`).bind(...args).all();
  return json({ ok: true, orders: results.map((r) => ({ ...r, isTest: !!r.isTest, ready: !!r.ready })) });
}

export async function printLabels(request, env) {
  const b = await body(request), list = ids(b?.ids); if (!list) return bad("BAD_REQUEST");
  const allowed = [...(await inScope(env, list))];
  let labels = [];
  if (allowed.length) {
    const { results } = await env.ORDERS_DB.prepare(
      `SELECT o.id, o.order_no AS orderNo, a.recipient, a.phone, a.address, a.postal_code AS postalCode,
              (SELECT SUM(qty) FROM order_items i WHERE i.order_id=o.id) AS itemCount
       FROM orders o JOIN shipping_addresses a ON a.order_id=o.id WHERE o.id IN (${marks(allowed)})`).bind(...allowed).all();
    // Purchased snapshots, never today's catalog names or prices.
    const { results: items } = await env.ORDERS_DB.prepare(
      `SELECT order_id AS orderId, product_name AS productName, fit_name AS fitName, sleeve, size, qty
       FROM order_items WHERE order_id IN (${marks(allowed)}) ORDER BY order_id, id`).bind(...allowed).all();
    const byId = new Map(results.map((r) => [r.id, { ...r, items: [] }]));
    for (const { orderId, ...item } of items) byId.get(orderId)?.items.push(item);
    labels = list.filter((i) => byId.has(i)).map((i) => byId.get(i));
  }
  const row = await env.ORDERS_DB.prepare("SELECT value FROM settings WHERE key='sender'").first();
  return json({ ok: true, sender: row ? JSON.parse(row.value) : null, labels, missing: list.filter((i) => !labels.some((l) => l.id === i)) });
}

// "Mark as printed": all-or-nothing, only for orders in the print scope; records WHO printed (e-mail digest) in the audit log.
export async function printMarked(request, env, actor) {
  const b = await body(request), list = ids(b?.ids); if (!list) return bad("BAD_REQUEST");
  const allowed = await inScope(env, list);
  if (list.some((i) => !allowed.has(i))) return bad("OUT_OF_SCOPE");
  const now = new Date().toISOString();
  await env.ORDERS_DB.batch(list.map((id) => env.ORDERS_DB.prepare(
    `INSERT INTO shipments(order_id,label_printed_count,last_label_at) VALUES (?1,1,?2)
     ON CONFLICT(order_id) DO UPDATE SET label_printed_count=label_printed_count+1, last_label_at=excluded.last_label_at`).bind(id, now)));
  await env.ORDERS_DB.prepare("INSERT INTO audit_log(actor_hash,action,entity,entity_id,before,after) VALUES (?1,'label.printed','orders',?2,NULL,?3)")
    .bind(actor, list.join(","), JSON.stringify({ count: list.length, via: "print" })).run();
  return json({ ok: true, marked: list.length });
}
