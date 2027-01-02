// [Claude] Dynamic sitemap (Master Blueprint sequence 5; consistency report item 14, 23 Dec 2026).
// GET/HEAD /sitemap.xml: the site's own pages plus every published NORX meetup page from the central events table, so a
// new run made in /admin can be found on Google without anyone editing a file (แมน: every NORX page findable on Google).
// The static sitemap.xml was taken out of the build, so this path reaches the Worker (no change to wrangler.jsonc).
// Data Contract P0-02: when the events table can't be read, the sitemap answers 503 with Retry-After instead of a list
// without the meetups, so a search engine keeps the last good copy instead of reading the runs as gone.
import { publicSitemap } from "./event-catalog.mjs";
import { journalSitemap } from "./journal-public.mjs";
import { routesSitemap } from "./routes-public.mjs";

const PROD = "https://norxcraftingmovement.com";
// Same pages as the old static sitemap.xml, minus /events/move-kids-2026/ (now a meetup page from the events table).
// Cart and payment pages stay out on purpose.
export const SITE_PAGES = ["/", "/story/", "/help/", "/community/", "/events/", "/events/races/", "/events/clubs/", "/routes/", "/journal/", "/home-terrain/", "/woven-stride/"]; // races: Race Calendar, clubs: Run Clubs (30 Dec 2026)
const xml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function renderSitemap(runs, articles = [], routes = []) {
  const url = (path, lastmod) => "  <url><loc>" + xml(PROD + path) + "</loc>" + (lastmod ? "<lastmod>" + xml(lastmod) + "</lastmod>" : "") + "</url>";
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + [...SITE_PAGES.map((p) => url(p)), ...runs.map((r) => url("/events/" + r.slug + "/", r.lastmod)), ...articles.map((a) => url("/journal/" + a.slug + "/", a.lastmod)), ...routes.map((r) => url("/routes/" + r.slug + "/", r.lastmod))].join("\n") + "\n</urlset>\n";
}

export async function sitemapFetch(request, env) {
  if (new URL(request.url).pathname !== "/sitemap.xml") return null;
  if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  let runs = null, articles = [], routes = [];
  if (env.EVENTS_DB) { try { [runs, articles, routes] = await Promise.all([publicSitemap(env.EVENTS_DB), journalSitemap(env.EVENTS_DB), routesSitemap(env.EVENTS_DB)]); } catch { runs = null; } }
  if (!runs) return new Response("Sitemap temporarily unavailable\n", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "3600", "Cache-Control": "no-store" } });
  const body = renderSitemap(runs, articles, routes);
  return new Response(request.method === "HEAD" ? null : body, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
