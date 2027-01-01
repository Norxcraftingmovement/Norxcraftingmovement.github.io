// [Claude] Local QA server for Design System V1 (26 Dec 2026): runs this checkout's own Worker (src/events-worker.mjs) with
// synthetic data only (in-memory SQLite from migrations/events, a made-up shop catalog for /api/orders). Refuses every write.
// Usage: WEB=<checkout> PORT=8787 node tests/browser/local-server.mjs ; switch data with GET /__fx?set=clubs|one|norx|norxonly|empty|nodb
import http from "node:http";
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { resolve, extname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
const WEB = resolve(process.env.WEB), PORT = +process.env.PORT || 8787;
const worker = (await import(pathToFileURL(join(WEB, "src/events-worker.mjs")).href)).default;
const cat = await import(pathToFileURL(join(WEB, "src/event-catalog.mjs")).href);
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json", ".txt": "text/plain", ".xml": "application/xml" };
function fileFor(p) {
  let f = join(WEB, decodeURIComponent(p));
  if (!f.startsWith(WEB)) return null;
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
  else if (!existsSync(f) && existsSync(f + ".html")) f += ".html";
  return existsSync(f) && statSync(f).isFile() ? f : null;
}
const ASSETS = { fetch: async (req) => {
  const u = new URL(req.url);
  if (!u.pathname.endsWith("/") && !extname(u.pathname) && existsSync(join(WEB, u.pathname)) && statSync(join(WEB, u.pathname)).isDirectory()) return new Response(null, { status: 307, headers: { Location: u.pathname + "/" + u.search } });
  const f = fileFor(u.pathname);
  if (!f) return new Response("Not found", { status: 404 });
  return new Response(readFileSync(f), { headers: { "Content-Type": TYPES[extname(f)] || "application/octet-stream" } });
} };
const day = (n) => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const CLUB1 = ["fx-club-doitha", { type: "other", source: "post", title: "ซ้อมวิ่งดันเนิน ชมทะเลหมอกดอยทา", organizer: "ทีมพ่อบ้านเมียหน่าย", sourceUrl: "https://www.facebook.com/", kind: "trail", date: day(1), startTime: "06:30", distanceKm: 6, place: "", area: "เทิง", fee: null, checked: day(0) }];
const CLUB2 = ["fx-club-doitung", { type: "other", source: "post", title: "DOITUNG 5K MORNING RUN", organizer: "GOOD 2 RUNN", sourceUrl: "https://www.facebook.com/", kind: "", date: day(15), startTime: "06:30", endTime: "08:15", distanceKm: 5, place: "สวนแม่ฟ้าหลวง ดอยตุง", area: "", fee: 150, checked: day(0) }, true];
const NORX = ["fx-norx-run", { type: "practice", title: "ซ้อมวิ่งเทรลปางขอน", kind: "trail", date: day(20), meetTime: "05:45", startTime: "06:00", distanceKm: 10, fee: 0, place: "จุดนัดทดสอบ", area: "เมืองเชียงราย" }];
// lists (1 Jan 2027, SEO task): Race Calendar + Run Clubs drawn by the Worker. Made-up races and one made-up club.
const RACE = (slug, o, poster) => [slug, { type: "race", raceType: "road", distances: [21.1, 10], registrationUrl: "https://example.com/r", area: "อ.เมือง", province: "เชียงราย", title: "งานทดสอบ", ...o }, poster];
const RACES = [RACE("fx-race-a", { title: "ฮาล์ฟทดสอบ", date: day(12), posterOk: true, posterCredit: "ทีมทดสอบ", priceNote: "500 บาท" }, true),
  RACE("fx-race-b", { title: "เทรลทดสอบ", raceType: "trail", distances: [50, 25], date: day(30), eventStatus: "postponed", previousDate: day(20) }),
  RACE("fx-race-c", { title: "มินิทดสอบ", distances: [5], date: day(45), registrationStatus: "closed" }),
  // Codex audit 1 Jan 2027 #08: the stated last sign-up day has passed, nobody marked it closed.
  RACE("fx-race-d", { title: "ไนท์รันทดสอบ", distances: [10, 5], date: day(50), registrationDeadline: day(-2) })];
const SCEN = { clubs: [CLUB1, CLUB2], one: [CLUB1], norx: [NORX, CLUB1, CLUB2], norxonly: [NORX], empty: [], nodb: null, lists: RACES };
let fx = "clubs", ordersMode = "open";
function db(rows) {
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(join(WEB, "migrations/events")).filter((f) => f.endsWith(".sql") && !f.startsWith("0007")).sort()) s.exec(readFileSync(join(WEB, "migrations/events", f), "utf8"));
  for (const [slug, c, poster] of rows) s.prepare("INSERT INTO events(slug,status,registration_open,starts_at,content,created_at,updated_at" + (poster ? ",poster_key" : "") + ") VALUES (?,'published',0,?,?,?,?" + (poster ? ",?" : "") + ")")
    .run(...[slug, cat.startsAt(c), JSON.stringify(c), "2026-12-01T00:00:00Z", "2026-12-01T00:00:00Z", ...(poster ? ["fx/poster.jpg"] : [])]);
  if (rows === RACES) s.prepare("INSERT INTO run_clubs (slug,name,data,visible,logo_key,sort_name,created_at,updated_at) VALUES (?,?,?,1,NULL,?,'t','t')")
    .run("fx-club", "คลับทดสอบ", JSON.stringify({ district: "เทิง", kinds: ["trail"], beginners: true, schedule: [{ day: "sat", time: "06:00", place: "จุดนัดทดสอบ" }], facebook: "https://www.facebook.com/", checkedOn: day(0) }), "คลับทดสอบ");
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), first: async () => s.prepare(sql).get(...a) ?? null, all: async () => ({ results: s.prepare(sql).all(...a) }), run: async () => { throw new Error("read-only fixture"); } });
  return { prepare: (sql) => st(sql) };
}
const ROUND = { id: "R5", name: "รอบที่ 5", opensAt: "2026-12-20T00:00:00+07:00", closesAt: "2026-12-27T23:59:00+07:00", paymentDue: "2026-12-28T10:00:00+07:00", shipping: 50, deliveries: ["city", "ship"], readyText: "สินค้าพร้อมประมาณ 4 ม.ค. – 12 ม.ค.", eventName: "" };
const ORDERS = () => ({ ok: true, testOnly: false, rolling: true, serverNow: Date.now(), bank: { name: "ธนาคารทดสอบ", account: "000-0-00000-0", holder: "บัญชีทดสอบ" }, chatUrl: "", pageUrl: "", eventName: "",
  products: [
    { id: "drop03", name: "Home Terrain", short: "Home Terrain", fit: "boxy", fitName: "Boxy", sizes: ["XS", "S", "M", "L", "XL", "2XL"], prices: { short: 490, long: 590 } },
    { id: "drop02", name: "Woven Stride", short: "Woven Stride", fit: "regular", fitName: "Regular", sizes: ["XXS", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "6XL"], prices: { short: 490, long: 590 } }],
  round: ordersMode === "open" ? ROUND : null, nextRound: null });
const RWF = [/^\/$/, /^\/events\/$/, /^\/events\/(races|clubs)\/$/, /^\/community\/$/, /^\/api\/events\//, /^\/admin/, /^\/media\/events\//];
http.createServer(async (q, res) => {
  try {
    const u = new URL(q.url, "http://localhost:" + PORT);
    if (u.pathname === "/__fx") { if (u.searchParams.get("set")) fx = u.searchParams.get("set"); if (u.searchParams.get("orders")) ordersMode = u.searchParams.get("orders"); res.end(fx + " " + ordersMode); return; }
    if (u.pathname === "/api/orders") {
      if (q.method !== "GET") { res.writeHead(403); res.end('{"ok":false,"error":"QA server: no writes"}'); return; }
      if (ordersMode === "down") { res.writeHead(503); res.end("{}"); return; }
      res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(ORDERS())); return;
    }
    if (/^\/media\/events\/e\/[a-z0-9-]+\/poster$/.test(u.pathname)) { res.writeHead(200, { "Content-Type": "image/jpeg" }); res.end(readFileSync(join(WEB, "assets/run.jpg"))); return; }
    if (q.method !== "GET" && q.method !== "HEAD") { res.writeHead(403); res.end("QA server: no writes"); return; }
    const req = new Request(u.toString(), { method: q.method, headers: q.headers });
    const env = { ASSETS, EVENTS_REGISTRATION_OPEN: "0", MEDIA_ADMIN_ENABLED: "0", CLICK_TRACKING: "0" };
    if (SCEN[fx]) env.EVENTS_DB = db(SCEN[fx]);
    let r = null;
    if (RWF.some((re) => re.test(u.pathname))) r = await worker.fetch(req, env, { waitUntil() {} });
    else { r = await ASSETS.fetch(req); if (r.status === 404) r = await worker.fetch(req, env, { waitUntil() {} }); }
    const h = {}; r.headers.forEach((v, k) => (h[k] = v));
    res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) { res.writeHead(500); res.end(String(e && e.stack)); }
}).listen(PORT, () => console.log("QA server", WEB, PORT));
