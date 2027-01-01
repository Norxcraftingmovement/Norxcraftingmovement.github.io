// [Claude] 1 Jan 2027. Local QA server for the Journal (list + article pages): this checkout's own journalFetch with an in-memory
// database of 11 published rows (the live slugs, an older-style article text, covers with the owner's crop values as seen on the
// live pages, the PM2.5 one without a cover). Cover pictures are NORX's own community photos from assets/community, standing in
// for the real covers. /journal/?demo=journal shows แมน's 11 new texts over those rows, as the workers.dev preview does.
// Usage: WEB=<checkout> PORT=8799 node tests/browser/journal-server.mjs   (read only; no network)
import http from "node:http";
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { resolve, extname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
const WEB = resolve(process.env.WEB || "."), PORT = +process.env.PORT || 8799;
const { journalFetch } = await import(pathToFileURL(join(WEB, "src/journal-public.mjs")).href);
const { JOURNAL_11 } = await import(pathToFileURL(join(WEB, "src/journal-11.mjs")).href);
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
const ASSETS = { fetch: async (req) => {
  const u = new URL(req.url); let f = join(WEB, decodeURIComponent(u.pathname));
  if (!f.startsWith(WEB)) return new Response("no", { status: 404 });
  if (!existsSync(f) && existsSync(f + ".html")) f += ".html";
  if (!existsSync(f) || !statSync(f).isFile()) return new Response("Not found", { status: 404 });
  return new Response(readFileSync(f), { headers: { "Content-Type": TYPES[extname(f)] || "application/octet-stream" } });
} };
// crop values read from the live article pages on 1 Jan 2027 (style --cx/--cy); null = centred
const CROP = { "chiang-rai-13-trail-training-spots": [0.5, 1], "heatstroke-runners-warning-signs": [0.5, 0.163], "solo-trail-run-safety-plan": [0.844, 0.564],
  "trail-race-info-dplus-cutoff": [0.5, 0.837] };
const PHOTOS = readdirSync(join(WEB, "assets/community")).filter((f) => /-640\.jpg$/.test(f)).sort();
const s = new DatabaseSync(":memory:");
s.exec(readFileSync(join(WEB, "migrations/events/0014_journal.sql"), "utf8"));
JOURNAL_11.forEach((n, i) => {
  const old = { id: n.id, title: "บทความเดิม " + (i + 1), teaser: "คำโปรยเดิมของบทความนี้", summary: "ย่อหน้าเปิดเดิม ที่ไม่ใช่คำโปรย", category: i === 0 ? "routes" : "problems",
    contentType: n.contentType === "safety" ? "safety" : "guide", author: { name: "NORX" }, sections: [{ heading: "หัวข้อเดิม", body: "ย่อหน้าเดิม\n\n- ข้อหนึ่ง\n- ข้อสอง" }],
    takeaways: ["สรุปหนึ่ง", "สรุปสอง", "สรุปสาม"], norxNote: "หมายเหตุเดิมจาก NORX", sources: [{ name: "แหล่งเดิม", url: "https://example.com/" }], checkedAt: "2027-01-01", meetPoint: null, eventSlug: null };
  const c = CROP[n.id];
  const cover = n.id === "running-pm25-haze-season" ? { state: "pending" } : { state: "ok", source: "norx", credit: "NORX : Crafting Movement", key: "qa/" + PHOTOS[i % PHOTOS.length], alt: "ภาพปกทดสอบ", ...(c ? { crop: { x: c[0], y: c[1], z: 1 } } : {}) };
  const at = "2027-01-01T" + String(11 - i).padStart(2, "0") + ":00:00.000Z";
  s.prepare("INSERT INTO journal_articles(id,slug,status,article,cover,received_at,updated_at,published_at) VALUES (?,?,'published',?,?,?,?,?)").run(n.id, n.id, JSON.stringify(old), JSON.stringify(cover), at, at, at);
});
const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), first: async () => s.prepare(sql).get(...a) ?? null, all: async () => ({ results: s.prepare(sql).all(...a) }), run: async () => { throw new Error("read-only"); } });
const env = { EVENTS_DB: { prepare: (sql) => st(sql) }, ASSETS,
  MEDIA_BUCKET: { get: async (k) => (k.startsWith("qa/") ? { body: readFileSync(join(WEB, "assets/community", k.slice(3))), httpMetadata: { contentType: "image/jpeg" } } : null) } };
http.createServer(async (q, res) => {
  try {
    const u = new URL(q.url, "http://localhost:" + PORT);
    const req = new Request(u.toString(), { method: q.method });
    let r = await journalFetch(req, env);
    if (!r) r = await ASSETS.fetch(req);
    const h = {}; r.headers.forEach((v, k) => (h[k] = v));
    res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) { res.writeHead(500); res.end(String(e && e.stack)); }
}).listen(PORT, () => console.log("journal QA", WEB, PORT));
