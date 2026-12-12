// Website statistics for the owner's Admin page /admin/stats/ (read-only, counts only, no personal data).
// 1. Visits / page views: Cloudflare Web Analytics (RUM beacon that Cloudflare injects on the live site), read through the
//    GraphQL Analytics API with a read-only token (Account > Account Analytics > Read) kept as the Worker secret
//    CF_ANALYTICS_TOKEN, plus the plain variable CF_ACCOUNT_ID. Optional variable CF_WA_SITE_TAG narrows to one
//    Web Analytics site; without it the query filters on the live host name.
// 2. Shirt orders: ORDERS_DB (already bound). 3. MOVE KIDS sign-ups: EVENTS_DB (norx-events), COUNT only, when bound.
// Every part degrades on its own: a missing token or binding shows "not connected" instead of failing the page.
const BKK = 7 * 3600e3, DAY = 864e5;
const GRAPHQL = "https://api.cloudflare.com/client/v4/graphql";
export const STATS_HOST = "norxcraftingmovement.com";
const HEX32 = /^[0-9a-f]{32}$/, TAG = /^[0-9a-f]{32}$/;

/** Bangkok calendar day "YYYY-MM-DD" of an epoch ms. */
export const bkkDay = (ms) => new Date(ms + BKK).toISOString().slice(0, 10);
/** Range of `days` Bangkok days ending today, plus the same-length period before it. All bounds are UTC ISO strings. */
export function statsRange(days, now = Date.now()) {
  const d = days === 30 ? 30 : 7;
  const todayStart = Date.parse(bkkDay(now) + "T00:00:00Z") - BKK; // Bangkok midnight today, as UTC ms
  const start = todayStart - (d - 1) * DAY, end = now, prevStart = start - d * DAY;
  const list = Array.from({ length: d }, (_, i) => bkkDay(start + i * DAY));
  const iso = (ms) => new Date(ms).toISOString(); // same shape as orders.created_at, so text comparison is exact
  return { days: d, start: iso(start), end: iso(end), prevStart: iso(prevStart), prevEnd: iso(start), list };
}

const memo = new Map(); // per isolate: { at, value } keyed by days. Keeps us far below 300 GraphQL queries / 5 min.
export const _clearStatsCache = () => memo.clear();

export function visitsQuery(env, r) {
  const site = TAG.test(env.CF_WA_SITE_TAG ?? "") ? `{siteTag:"${env.CF_WA_SITE_TAG}"}` : `{requestHost:"${STATS_HOST}"}`;
  const t = (x) => x.replace(/\.\d{3}Z$/, "Z");
  const f = (a, b) => `{AND:[{datetime_geq:"${t(a)}",datetime_leq:"${t(b)}"},{bot:0},${site}]}`;
  const cur = f(r.start, r.end), prev = f(r.prevStart, r.prevEnd);
  return `{viewer{accounts(filter:{accountTag:"${env.CF_ACCOUNT_ID}"}){
total:rumPageloadEventsAdaptiveGroups(limit:1,filter:${cur}){count sum{visits}}
prev:rumPageloadEventsAdaptiveGroups(limit:1,filter:${prev}){count sum{visits}}
hours:rumPageloadEventsAdaptiveGroups(limit:1000,filter:${cur},orderBy:[datetimeHour_ASC]){count sum{visits} dimensions{datetimeHour}}
pages:rumPageloadEventsAdaptiveGroups(limit:20,filter:${cur},orderBy:[count_DESC]){count dimensions{requestPath}}
refs:rumPageloadEventsAdaptiveGroups(limit:12,filter:${cur},orderBy:[count_DESC]){count sum{visits} dimensions{refererHost}}
devices:rumPageloadEventsAdaptiveGroups(limit:5,filter:${cur},orderBy:[count_DESC]){count dimensions{deviceType}}
}}}`;
}

const num = (x) => (Number.isFinite(+x) ? +x : 0);
export function shapeVisits(acc, r) {
  const one = (rows) => ({ views: num(rows?.[0]?.count), visits: num(rows?.[0]?.sum?.visits) });
  const byDay = Object.fromEntries(r.list.map((d) => [d, { views: 0, visits: 0 }]));
  for (const h of acc.hours ?? []) { const d = bkkDay(Date.parse(h.dimensions?.datetimeHour)); if (byDay[d]) { byDay[d].views += num(h.count); byDay[d].visits += num(h.sum?.visits); } }
  const ownHost = (h) => !h || h === STATS_HOST || h.endsWith("." + STATS_HOST) || /(^|\.)(cloudflare|cloudflareaccess)\.com$/.test(h); // our own site and the Cloudflare dashboard / sign-in (that is us)
  return {
    total: one(acc.total), previous: one(acc.prev),
    daily: r.list.map((d) => ({ day: d, ...byDay[d] })),
    pages: (acc.pages ?? []).filter((p) => !String(p.dimensions?.requestPath ?? "").startsWith("/admin")).map((p) => ({ path: String(p.dimensions?.requestPath ?? "").slice(0, 120), views: num(p.count) })),
    referrers: (acc.refs ?? []).filter((x) => !ownHost(x.dimensions?.refererHost) || x.dimensions?.refererHost === "").map((x) => ({ host: String(x.dimensions?.refererHost ?? "").slice(0, 80), views: num(x.count), visits: num(x.sum?.visits) })),
    devices: (acc.devices ?? []).map((x) => ({ type: String(x.dimensions?.deviceType ?? "").slice(0, 20), views: num(x.count) })),
  };
}

/** Cloudflare Web Analytics numbers, or { connected:false } when not set up, or { connected:true, error } on failure. */
export async function webVisits(env, r, { fetchImpl = fetch, now = Date.now() } = {}) {
  if (!env.CF_ANALYTICS_TOKEN || !HEX32.test(env.CF_ACCOUNT_ID ?? "")) return { connected: false };
  const hit = memo.get(r.days);
  if (hit && now - hit.at < 10 * 60e3) return hit.value;
  let value;
  try {
    const res = await fetchImpl(GRAPHQL, { method: "POST", headers: { Authorization: "Bearer " + env.CF_ANALYTICS_TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ query: visitsQuery(env, r) }) });
    const body = await res.json().catch(() => null);
    const acc = body?.data?.viewer?.accounts?.[0];
    if (!res.ok || body?.errors?.length || !acc) {
      // Cloudflare's own error text (no token in it) helps fix a wrong field name or permission; trimmed and never cached long.
      const msg = (body?.errors ?? []).map((e) => String(e?.message ?? "")).join(" | ").slice(0, 300) || "HTTP " + res.status;
      return { connected: true, error: msg };
    }
    value = { connected: true, updatedAt: new Date(now).toISOString(), ...shapeVisits(acc, r) };
  } catch { return { connected: true, error: "ติดต่อ Cloudflare ไม่ได้" }; }
  memo.set(r.days, { at: now, value });
  return value;
}

const between = (col) => `${col} >= ?1 AND ${col} < ?2`;
// Orders: counts, money, channel and best sellers. Test, cancelled and refunded orders are left out.
const LIVE_ORDER = "o.is_test=0 AND o.fulfillment_status!='cancelled' AND o.payment_status NOT IN ('cancelled','refunded')";
const CHANNEL = { web: "web", facebook: "facebook", manual: "manual" }; // google_form and v1_import are retired: shown as "old" only if any fall in range
export async function orderStats(env, r) {
  const db = env.ORDERS_DB;
  const q = (a, b) => db.prepare(`SELECT COUNT(*) orders, COALESCE(SUM(o.total_baht),0) baht,
      COALESCE(SUM(CASE WHEN o.payment_status='confirmed' THEN o.total_baht END),0) paid,
      (SELECT COALESCE(SUM(i.qty),0) FROM order_items i JOIN orders o2 ON o2.id=i.order_id WHERE ${LIVE_ORDER.replaceAll("o.", "o2.")} AND ${between("o2.created_at")}) pieces
    FROM orders o WHERE ${LIVE_ORDER} AND ${between("o.created_at")}`).bind(a, b).first();
  const [cur, prev, ch, top] = await Promise.all([
    q(r.start, r.end), q(r.prevStart, r.prevEnd),
    db.prepare(`SELECT o.source source, COUNT(*) n FROM orders o WHERE ${LIVE_ORDER} AND ${between("o.created_at")} GROUP BY o.source`).bind(r.start, r.end).all(),
    db.prepare(`SELECT i.product_name product, i.sleeve sleeve, i.size size, SUM(i.qty) qty FROM order_items i JOIN orders o ON o.id=i.order_id
      WHERE ${LIVE_ORDER} AND ${between("o.created_at")} GROUP BY i.product_name, i.sleeve, i.size ORDER BY qty DESC, i.product_name LIMIT 10`).bind(r.start, r.end).all(),
  ]);
  const channels = {};
  for (const x of ch?.results ?? []) { const k = CHANNEL[x.source] ?? "old"; channels[k] = (channels[k] || 0) + num(x.n); }
  return {
    orders: num(cur?.orders), pieces: num(cur?.pieces), baht: num(cur?.baht), paidBaht: num(cur?.paid),
    unpaidBaht: Math.max(num(cur?.baht) - num(cur?.paid), 0), previousOrders: num(prev?.orders), previousBaht: num(prev?.baht),
    channels, top: (top?.results ?? []).map((x) => ({ product: String(x.product ?? "").slice(0, 80), sleeve: x.sleeve === "long" ? "long" : "short", size: String(x.size ?? "").slice(0, 10), qty: num(x.qty) })),
  };
}

/** MOVE KIDS sign-ups (rows in norx-events), counts only. created_at is SQLite CURRENT_TIMESTAMP ("YYYY-MM-DD HH:MM:SS", UTC). */
export async function signupStats(env, r) {
  if (!env.EVENTS_DB) return { connected: false };
  const sql = (s) => s.replace("T", " ").replace("Z", "");
  try {
    const q = (a, b) => env.EVENTS_DB.prepare(`SELECT COUNT(*) n FROM move_kids_registrations WHERE ${between("created_at")}`).bind(sql(a), sql(b)).first();
    const [cur, prev, all] = await Promise.all([q(r.start, r.end), q(r.prevStart, r.prevEnd), env.EVENTS_DB.prepare("SELECT COUNT(*) n FROM move_kids_registrations").first()]);
    return { connected: true, count: num(cur?.n), previous: num(prev?.n), allTime: num(all?.n) };
  } catch { return { connected: true, error: "อ่านยอดสมัครไม่ได้" }; }
}

// 4. Button clicks and link tags: the site's own counter (assets/track.js -> /api/events/click) writes to
//    Workers Analytics Engine dataset norx_site_clicks: blob1 = button kind, blob2 = page, blob3 = link tag (?src=).
//    Read with the same CF_ANALYTICS_TOKEN through the Analytics Engine SQL API. Counts are sampled, so weighted.
const AE_SQL = (id) => `https://api.cloudflare.com/client/v4/accounts/${id}/analytics_engine/sql`;
export const CLICK_DATASET = "norx_site_clicks";
const aeTime = (iso) => iso.replace("T", " ").replace(/\.\d{3}Z$|Z$/, "");
export const clicksQuery = (r) => `SELECT blob1 AS k, blob3 AS s, SUM(_sample_interval) AS n FROM ${CLICK_DATASET}
  WHERE timestamp >= toDateTime('${aeTime(r.start)}') AND timestamp < toDateTime('${aeTime(r.end)}')
  GROUP BY k, s ORDER BY n DESC LIMIT 500 FORMAT JSON`;
/** Rows { k, s, n } -> totals per button, and per link tag the visits it brought plus sign-up and order clicks. */
export function shapeClicks(rows) {
  const buttons = {}, tags = {};
  for (const row of rows ?? []) {
    const k = String(row.k ?? ""), s = String(row.s ?? ""), n = Math.round(Number(row.n) || 0);
    if (!k || !n) continue;
    if (k !== "land") buttons[k] = (buttons[k] ?? 0) + n;
    if (!s) continue;
    const t = (tags[s] ??= { tag: s, visits: 0, signup: 0, order: 0, clicks: 0 });
    if (k === "land") t.visits += n;
    else { t.clicks += n; if (k === "signup_submit") t.signup += n; if (k === "order_submit") t.order += n; }
  }
  return {
    buttons: Object.entries(buttons).map(([key, n]) => ({ key, n })).sort((a, b) => b.n - a.n),
    tags: Object.values(tags).sort((a, b) => b.visits - a.visits || b.clicks - a.clicks).slice(0, 15),
  };
}
export async function clickStats(env, r, { fetchImpl = fetch, now = Date.now() } = {}) {
  if (!env.CF_ANALYTICS_TOKEN || !HEX32.test(env.CF_ACCOUNT_ID ?? "")) return { connected: false };
  const key = "clicks:" + r.days, hit = memo.get(key);
  if (hit && now - hit.at < 10 * 60e3) return hit.value;
  let value;
  try {
    const res = await fetchImpl(AE_SQL(env.CF_ACCOUNT_ID), { method: "POST", headers: { Authorization: "Bearer " + env.CF_ANALYTICS_TOKEN }, body: clicksQuery(r) });
    const text = await res.text();
    let body = null; try { body = JSON.parse(text); } catch {}
    if (!res.ok || !Array.isArray(body?.data)) {
      // Before the first click is counted the dataset does not exist yet: show "no data yet", not an error.
      if (/unknown table|does not exist|not found/i.test(text)) return { connected: true, empty: true };
      return { connected: true, error: text.replace(/\s+/g, " ").slice(0, 300) || "HTTP " + res.status };
    }
    value = { connected: true, ...shapeClicks(body.data) };
  } catch { return { connected: true, error: "ติดต่อ Cloudflare ไม่ได้" }; }
  memo.set(key, { at: now, value });
  return value;
}

export async function siteStats(env, days, opts = {}) {
  const r = statsRange(+days, opts.now);
  const [web, orders, signups, clicks] = await Promise.all([webVisits(env, r, opts), orderStats(env, r), signupStats(env, r), clickStats(env, r, opts)]);
  return { range: { days: r.days, from: r.list[0], to: r.list.at(-1) }, web, orders, signups, clicks };
}
