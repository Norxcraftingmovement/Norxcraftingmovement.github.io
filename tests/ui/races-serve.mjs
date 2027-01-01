// Local test server: the web worktree's static files plus a stub race list. Made-up data, not the real calendar.
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname } from "node:path";
const ROOT = process.argv[2], PORT = +process.argv[3], MODE = process.argv[4] || "data";
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".mjs": "text/javascript", ".js": "text/javascript", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
const svg = (w, h, t) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#2f5d50"/><text x="50%" y="50%" fill="#fff" font-size="40" text-anchor="middle" font-family="Arial">${t}</text></svg>`;
const R = (o) => ({ organizer: "", raceType: "road", endDate: "", startTime: "", distanceBasis: "exact", place: "", area: "", province: "เชียงราย", registrationStatus: "unknown", registrationDeadline: "", priceNote: "", eventStatus: "scheduled", previousDate: "", poster: null, posterCredit: "", source: "official-registration", checkedAt: "2026-12-30T03:00:00Z", ...o });
const races = [
  R({ slug: "nakhon-chiangrai-run-2027", title: "Nakhon Chiangrai Run 2027", organizer: "ทีมงานทดสอบ A", date: "2027-01-17", startTime: "05:00", distances: [21.1, 10.5, 5.5], area: "อ.เมืองเชียงราย", registrationUrl: "https://example.com/a", registrationStatus: "closed", poster: "/media/events/e/nakhon-chiangrai-run-2027/poster", posterCredit: "ทีมงานทดสอบ A" }),
  R({ slug: "acm-2027", title: "Amazing Chiang Rai Marathon 2027", date: "2027-01-31", distances: [42.195, 21.1, 10, 5], place: "ศาลากลางหลังเก่า", area: "อ.เมืองเชียงราย", registrationUrl: "https://example.com/b", source: "organizer-page" }),
  R({ slug: "mfu-night-run-2027", title: "MFU Night Run 2027", date: "2027-02-13", startTime: "17:30", distances: [10, 5], area: "อ.เมืองเชียงราย", registrationUrl: "https://example.com/c", registrationStatus: "open", registrationDeadline: "2027-02-01", priceNote: "450 บาท", poster: "/media/events/e/mfu-night-run-2027/poster", posterCredit: "ทีมงานทดสอบ B" }),
  R({ slug: "trail-postponed", title: "เทรลทดสอบที่เลื่อนวัน ชื่อยาวมากเพื่อดูการตัดบรรทัดบนจอแคบ", raceType: "trail", date: "2027-02-21", previousDate: "2027-02-14", eventStatus: "postponed", distances: [50, 25, 12], place: "ดอยทดสอบ", area: "อ.เทิง", registrationUrl: "https://example.com/d" }),
  R({ slug: "road-cancelled", title: "งานถนนทดสอบที่ยกเลิก", date: "2027-02-28", eventStatus: "cancelled", distances: [21], registrationUrl: "https://example.com/e", sourceUrl: "https://example.com/e-news" }),
  R({ slug: "two-day", title: "งานสองวันทดสอบ", raceType: "trail", date: "2027-03-06", endDate: "2027-03-07", distances: [100, 70], registrationUrl: "https://example.com/f", checkedAt: "2026-12-29" }),
];
createServer((q, s) => {
  const u = new URL(q.url, "http://x");
  if (u.pathname === "/api/events/races") {
    if (MODE === "error") { s.writeHead(503, { "Content-Type": "application/json" }); return s.end('{"error":"UNAVAILABLE"}'); }
    s.writeHead(200, { "Content-Type": "application/json" }); return s.end(JSON.stringify({ races: MODE === "empty" ? [] : races }));
  }
  if (u.pathname.startsWith("/api/orders")) { s.writeHead(200, { "Content-Type": "application/json" }); return s.end("{}"); }
  const m = /^\/media\/events\/e\/([a-z0-9-]+)\/poster$/.exec(u.pathname);
  if (m) { s.writeHead(200, { "Content-Type": "image/svg+xml" }); return s.end(m[1].startsWith("mfu") ? svg(1080, 1080, "SQUARE") : svg(900, 1200, "PORTRAIT")); }
  let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
  if (!existsSync(f)) { s.writeHead(404); return s.end("nf"); }
  s.writeHead(200, { "Content-Type": TYPES[extname(f)] || "application/octet-stream" }); s.end(readFileSync(f));
}).listen(PORT, "127.0.0.1");
