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
export const MAX_DAYS = 92;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const dayMs = (d) => {
  if (!DAY_RE.test(d ?? "")) return NaN;
  const t = Date.parse(d + "T00:00:00Z");
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === d ? t - BKK : NaN; // rejects 2026-02-30
};
/** A custom range: Bangkok days `from`..`to` (both "YYYY-MM-DD", inclusive), at most MAX_DAYS long, not after today.
 *  Returns null when the dates are not usable, so the caller falls back to 7 days. */
export function customRange(from, to, now = Date.now()) {
  const a = dayMs(from), b = dayMs(to), today = Date.parse(bkkDay(now) + "T00:00:00Z") - BKK;
  if (!Number.isFinite(a) || !Number.isFinite(b) || a > b || a > today) return null;
  const last = Math.min(b, today), d = Math.round((last - a) / DAY) + 1;
  if (d < 1 || d > MAX_DAYS) return null;
  const end = last === today ? now : last + DAY;
  return shape(a, end, d);
}
const iso = (ms) => new Date(ms).toISOString(); // same shape as orders.created_at, so text comparison is exact
function shape(start, end, d, custom = true) {
  const list = Array.from({ length: d }, (_, i) => bkkDay(start + i * DAY));
  return { days: d, custom, key: custom ? list[0] + "_" + list.at(-1) : String(d), start: iso(start), end: iso(end), prevStart: iso(start - d * DAY), prevEnd: iso(start), list };
}
export function statsRange(days, now = Date.now()) {
  const d = days === 30 ? 30 : 7;
  const todayStart = Date.parse(bkkDay(now) + "T00:00:00Z") - BKK; // Bangkok midnight today, as UTC ms
  return shape(todayStart - (d - 1) * DAY, now, d, false);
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
pages:rumPageloadEventsAdaptiveGroups(limit:60,filter:${cur},orderBy:[count_DESC]){count dimensions{requestPath}}
refs:rumPageloadEventsAdaptiveGroups(limit:12,filter:${cur},orderBy:[count_DESC]){count sum{visits} dimensions{refererHost}}
devices:rumPageloadEventsAdaptiveGroups(limit:5,filter:${cur},orderBy:[count_DESC]){count dimensions{deviceType}}
}}}`;
}

const num = (x) => (Number.isFinite(+x) ? +x : 0);
export function shapeVisits(acc, r) {
  const one = (rows) => ({ views: num(rows?.[0]?.count), visits: num(rows?.[0]?.sum?.visits) });
  const byDay = Object.fromEntries(r.list.map((d) => [d, { views: 0, visits: 0 }]));
  for (const h of acc.hours ?? []) { const d = bkkDay(Date.parse(h.dimensions?.datetimeHour)); if (byDay[d]) { byDay[d].views += num(h.count); byDay[d].visits += num(h.sum?.visits); } }
  const ownHost = (h) => !h || h === STATS_HOST || h.endsWith("." + STATS_HOST) || /(^|\.)(cloudflare|cloudflareaccess)\.com$/.test(h) || /\.(workers|pages)\.dev$/.test(h); // our own site, our test sites (25 Dec 2026: they showed up as a source) and the Cloudflare dashboard / sign-in (that is us)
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
  const hit = memo.get("web:" + r.key);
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
  memo.set("web:" + r.key, { at: now, value });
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
export const clicksQuery = (r) => `SELECT blob1 AS k, blob2 AS p, blob3 AS s, SUM(_sample_interval) AS n FROM ${CLICK_DATASET}
  WHERE timestamp >= toDateTime('${aeTime(r.start)}') AND timestamp < toDateTime('${aeTime(r.end)}')
  GROUP BY k, p, s ORDER BY n DESC LIMIT 2000 FORMAT JSON`;
/** Rows { k, s, n } -> totals per button, and per link tag the visits it brought plus sign-up and order clicks. */
export function shapeClicks(rows) {
  const buttons = {}, tags = {}, pages = {};
  for (const row of rows ?? []) {
    const k = String(row.k ?? ""), s = String(row.s ?? ""), p = String(row.p ?? ""), n = Math.round(Number(row.n) || 0);
    if (!k || !n) continue;
    if (k !== "land") buttons[k] = (buttons[k] ?? 0) + n;
    // Per page and tag: sign-up clicks on a run page, so the run summary can say which link brought them (no tag = "")
    if (p && k === "signup_submit") { const pg = (pages[p] ??= {}); pg[s] = (pg[s] ?? 0) + n; }
    if (!s) continue;
    const t = (tags[s] ??= { tag: s, visits: 0, signup: 0, order: 0, clicks: 0 });
    if (k === "land") t.visits += n;
    else { t.clicks += n; if (k === "signup_submit") t.signup += n; if (k === "order_submit") t.order += n; }
  }
  return {
    buttons: Object.entries(buttons).map(([key, n]) => ({ key, n })).sort((a, b) => b.n - a.n),
    tags: Object.values(tags).sort((a, b) => b.visits - a.visits || b.clicks - a.clicks).slice(0, 15),
    signupsByPage: pages,
  };
}
export async function clickStats(env, r, { fetchImpl = fetch, now = Date.now() } = {}) {
  if (!env.CF_ANALYTICS_TOKEN || !HEX32.test(env.CF_ACCOUNT_ID ?? "")) return { connected: false };
  const key = "clicks:" + r.key, hit = memo.get(key);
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

// 5. NORX runs (25 Dec 2026, แมน "ทำให้วัดผลได้"): per run, sign-ups, check-ins and walk-ins from norx-events.
//    Other clubs' Community Runs are left out (they are not ours to measure). Counts only, no names.
const RUN_SQL = `SELECT e.id, e.slug, e.starts_at, e.created_at, e.content,
  (SELECT COUNT(*) FROM event_registrations r WHERE r.event_id=e.id) signups,
  (SELECT COUNT(*) FROM event_checkins c WHERE c.event_id=e.id AND c.checked_in_at IS NOT NULL) checkins,
  (SELECT COUNT(*) FROM event_walkins w WHERE w.event_id=e.id) walkins
  FROM events e WHERE e.status='published'`;
const RUN_SQL_BASIC = `SELECT e.id, e.slug, e.starts_at, e.created_at, e.content,
  (SELECT COUNT(*) FROM event_registrations r WHERE r.event_id=e.id) signups, 0 checkins, 0 walkins
  FROM events e WHERE e.status='published'`;
const runRow = (x) => {
  let c = {}; try { c = JSON.parse(x.content); } catch {}
  if (c.type === "other" || c.type === "race") return null;
  return { id: num(x.id), slug: String(x.slug), title: String(c.title ?? x.slug).slice(0, 120), date: String(c.date ?? String(x.starts_at).slice(0, 10)),
    type: c.type === "practice" ? "practice" : "event", startsAt: String(x.starts_at), createdAt: String(x.created_at),
    signups: num(x.signups), checkins: num(x.checkins), walkins: num(x.walkins) };
};
const countQuery = async (db, sql, ...a) => { try { return (await db.prepare(sql).bind(...a).all()).results ?? []; } catch { return null; } };
export async function runList(env, limit = 8) {
  if (!env.EVENTS_DB) return { connected: false };
  // event_checkins / event_walkins may not exist on an older database: fall back to sign-ups only.
  let rows = await countQuery(env.EVENTS_DB, RUN_SQL + " ORDER BY e.starts_at DESC, e.id DESC LIMIT ?1", 40);
  if (!rows) rows = await countQuery(env.EVENTS_DB, RUN_SQL_BASIC + " ORDER BY e.starts_at DESC, e.id DESC LIMIT ?1", 40);
  if (!rows) return { connected: true, error: "อ่านข้อมูลนัดไม่ได้" };
  return { connected: true, runs: rows.map(runRow).filter(Boolean).slice(0, limit) };
}

export async function siteStats(env, days, opts = {}) {
  const r = (opts.from && customRange(opts.from, opts.to, opts.now)) || statsRange(+days, opts.now);
  const [web, orders, runs, clicks] = await Promise.all([webVisits(env, r, opts), orderStats(env, r), runList(env), clickStats(env, r, opts)]);
  return { range: { days: r.days, custom: r.custom, from: r.list[0], to: r.list.at(-1) }, web, orders, runs, clicks };
}

/** One run: page views of its page and sign-up clicks per link tag, from when it was made until the day after the run
 *  (or today), at most MAX_DAYS back from the end. Sign-ups, check-ins and walk-ins come from norx-events. */
export async function runStats(env, id, opts = {}) {
  const now = opts.now ?? Date.now();
  if (!env.EVENTS_DB) return { connected: false };
  const rows = await countQuery(env.EVENTS_DB, RUN_SQL + " AND e.id=?1", +id);
  if (!rows) return { connected: true, error: "อ่านข้อมูลนัดไม่ได้" };
  const run = rows[0] && runRow(rows[0]);
  if (!run) return { connected: true, missing: true };
  const today = bkkDay(now), made = bkkDay(Date.parse(run.createdAt.replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(run.createdAt) ? "" : "Z")) || now);
  const after = bkkDay(Date.parse(run.date + "T00:00:00Z") + DAY);
  const to = after < today ? after : today;
  const fromMs = Math.max(Date.parse(made + "T00:00:00Z"), Date.parse(to + "T00:00:00Z") - (MAX_DAYS - 1) * DAY);
  const r = customRange(bkkDay(fromMs + BKK), to, now) || statsRange(30, now);
  const path = "/events/" + run.slug + "/";
  const [web, clicks] = await Promise.all([webVisits(env, r, opts), clickStats(env, r, opts)]);
  const views = web.connected && !web.error ? web.pages.filter((p) => p.path === path || p.path === path.slice(0, -1)).reduce((a, p) => a + p.views, 0) : null;
  const bySrc = clicks.connected && !clicks.error && !clicks.empty ? (clicks.signupsByPage?.[path] ?? clicks.signupsByPage?.[path.slice(0, -1)] ?? {}) : null;
  return { connected: true, run, path, range: { from: r.list[0], to: r.list.at(-1) }, views, web: { connected: web.connected, error: web.error },
    sources: bySrc && Object.entries(bySrc).map(([tag, n]) => ({ tag, n })).sort((a, b) => b.n - a.n),
    clicks: { connected: clicks.connected, error: clicks.error, empty: clicks.empty } };
}
