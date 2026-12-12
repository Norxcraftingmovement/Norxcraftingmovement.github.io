// [Claude] Own button-click counter for the NORX site (12 Dec 2026).
// The page script assets/track.js sends one tiny beacon per tracked click:
//   {k: what was clicked, p: page path, s: tag from the link (?src=...)}.
// No names, phones, cookies or IP addresses are stored. Counts go to
// Workers Analytics Engine (dataset norx_site_clicks), which the Orders Admin
// reads with the same read-only analytics key it uses for page visits.
export const clickRoute = "/api/events/click";
const origin = "https://norxcraftingmovement.com";
export const CLICK_KEYS = new Set([
  "land", "signup_open", "signup_submit", "size_pick", "add",
  "checkout", "order_submit", "chat", "facebook", "instagram",
]);
const PATH = /^\/[a-z0-9\/_.-]{0,80}$/;
const TAG = /^[a-z0-9_-]{0,32}$/;
const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

export function parseClick(raw) {
  let body;
  try { body = JSON.parse(raw); } catch { return null; }
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const { k, p, s = "" } = body;
  if (!CLICK_KEYS.has(k) || typeof p !== "string" || !PATH.test(p) || typeof s !== "string" || !TAG.test(s)) return null;
  return { k, p: p.replace(/index\.html$/, ""), s };
}

export async function clickFetch(request, env) {
  const url = new URL(request.url);
  if (url.pathname !== clickRoute) return null;
  if (request.method !== "POST") return Response.json({ error: "METHOD" }, { status: 405 });
  // Only the real site counts; preview sites answer the same way but store nothing.
  if (url.origin !== origin || env.CLICK_TRACKING !== "1" || !env.CLICKS) return done();
  const from = request.headers.get("Origin");
  if (from && from !== origin) return done();
  const raw = await request.text().catch(() => "");
  if (!raw || raw.length > 400) return done();
  const click = parseClick(raw);
  if (!click) return done();
  try {
    env.CLICKS.writeDataPoint({ blobs: [click.k, click.p, click.s], doubles: [1], indexes: [click.k] });
  } catch { /* counting must never break the page */ }
  return done();
}
