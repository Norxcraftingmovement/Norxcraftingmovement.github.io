// [Claude] Preview only (never on norxcraftingmovement.com): /journal/?demo=journal on workers.dev shows แมน's 11 rewritten
// articles (NORX-Journal-11.md, 1 Jan 2027, src/journal-11.mjs) before release.sql puts them in the database. Each one takes the
// cover, crop and publish date of the live article with the same slug (read only), so the preview looks like the real page.
// On the real site articles come from /admin and D1 only.
import { JOURNAL_11 } from "./journal-11.mjs";
export const JOURNAL_DEMO = JOURNAL_11.map((a, i) => ({ slug: a.id, a, cover: null, publishedAt: "2027-01-01T" + String(11 - i).padStart(2, "0") + ":00:00Z", updatedAt: null }));
/** The 11 new texts with the live covers (live = publicArticles of the database, or []). */
export function demoArticles(live = []) {
  const bySlug = new Map(live.map((x) => [x.slug, x]));
  return JOURNAL_DEMO.map((d) => {
    const x = bySlug.get(d.slug);
    if (!x) return d;
    // a safety article keeps its live category (the new file only says "ความปลอดภัย", which is its kind, not its category)
    const a = d.a.contentType === "safety" && x.a?.category ? { ...d.a, category: x.a.category } : d.a;
    return { ...d, a, cover: x.cover, publishedAt: x.publishedAt, updatedAt: x.updatedAt };
  });
}
export const wantsJournalDemo = (url) => url.searchParams.get("demo") === "journal" && (url.hostname.endsWith(".workers.dev") || url.hostname === "localhost" || url.hostname === "127.0.0.1");
/** Keep the preview on every Journal link of the page. */
export const demoLinks = (html) => html.replace(/href="\/journal\/([^"?]*)(\?[^"]*)?"/g, (m, p, q) => 'href="/journal/' + p + (q ? q + "&amp;" : "?") + 'demo=journal"');
