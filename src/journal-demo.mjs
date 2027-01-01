// [Claude] Preview only (never on norxcraftingmovement.com): /journal/?demo=journal on workers.dev shows แมน's 11 rewritten
// articles (NORX-Journal-11.md, 1 Jan 2027, src/journal-11.mjs) before release.sql puts them in the database. Each one takes the
// cover, crop and publish date of the live article with the same slug (read only), so the preview looks like the real page.
// On the real site articles come from /admin and D1 only.
import { JOURNAL_11 } from "./journal-11.mjs";
export const JOURNAL_DEMO = JOURNAL_11.map((a, i) => ({ slug: a.id, a, cover: null, publishedAt: "2027-01-01T" + String(11 - i).padStart(2, "0") + ":00:00Z", updatedAt: null }));
// The workers.dev preview has no access to the live database (its /journal/ answers 503, checked 1 Jan 2027), so the preview
// shows each live cover from norxcraftingmovement.com itself, with the crop, alt text and credit read from the live article
// pages on 1 Jan 2027 (PM2.5 has no cover). Preview only; the real pages read all of this from D1.
const PROD_MEDIA = "https://norxcraftingmovement.com/media/journal/";
const N = (alt, x = 0.5, y = 0.5) => ({ state: "ok", source: "norx", credit: "NORX : Crafting Movement", alt, crop: { x, y, z: 1 } });
export const LIVE_COVERS = Object.freeze({
  "chiang-rai-13-trail-training-spots": N("แนวเขาและหมู่บ้านในจังหวัดเชียงราย", 0.5, 1),
  "heatstroke-runners-warning-signs": N("นักวิ่งเทรลร้อนมีเหงื่อ", 0.5, 0.163),
  "solo-trail-run-safety-plan": N("ทางเดินเล็ก ๆ ผ่านป่าบนภูเขา", 0.844, 0.564),
  "trail-etiquette-trash-toilet-passing": N("กลุ่มคนเดินป่าเก็บขยะบนเส้นทางเดินป่า"),
  "trail-running-vs-hiking": N("คนเดินป่าบนเส้นทางเดินท่ามกลางภูเขา"),
  "trail-race-info-dplus-cutoff": N("อ่านข้อมูลงานเทรลให้เป็น: D+ คัตออฟ อุปกรณ์บังคับ จุดบริการ", 0.5, 0.837),
  "lightning-on-trail": { state: "ok", alt: "สายฟ้าฟาดเหนือแนวเขาในพายุฝนฟ้าคะนอง", author: "Ken", license: "CC BY 2.0", licenseUrl: "https://creativecommons.org/licenses/by/2.0/", pageUrl: "https://commons.wikimedia.org/wiki/File:Lightning_over_Short_Hill_Mountain.jpg" },
  "first-trail-running-gear": N("นักวิ่งเทรลวิ่งบนเส้นทางภูเขา"),
  "first-trail-race-by-elevation": N("นักวิ่งเทรลไต่ขึ้นเนินจากหุบเขา", 0.5, 0.646),
  "running-cold-wind-wet-weather": N("นักวิ่งกลุ่มเล็กวิ่งผ่านหมอกในสวนตอนเช้ามืด"),
});
/** The 11 new texts with the live covers (live = publicArticles of the database, or [] when the preview cannot read it). */
export function demoArticles(live = []) {
  const bySlug = new Map(live.map((x) => [x.slug, x]));
  return JOURNAL_DEMO.map((d) => {
    const x = bySlug.get(d.slug);
    if (!x) return LIVE_COVERS[d.slug] ? { ...d, cover: LIVE_COVERS[d.slug], coverSrc: PROD_MEDIA + d.slug + "/cover" } : d;
    // a safety article keeps its live category (the new file only says "ความปลอดภัย", which is its kind, not its category)
    const a = d.a.contentType === "safety" && x.a?.category ? { ...d.a, category: x.a.category } : d.a;
    return { ...d, a, cover: x.cover, publishedAt: x.publishedAt, updatedAt: x.updatedAt };
  });
}
export const wantsJournalDemo = (url) => url.searchParams.get("demo") === "journal" && (url.hostname.endsWith(".workers.dev") || url.hostname === "localhost" || url.hostname === "127.0.0.1");
/** Keep the preview on every Journal link of the page. */
export const demoLinks = (html) => html.replace(/href="\/journal\/([^"?]*)(\?[^"]*)?"/g, (m, p, q) => 'href="/journal/' + p + (q ? q + "&amp;" : "?") + 'demo=journal"');
