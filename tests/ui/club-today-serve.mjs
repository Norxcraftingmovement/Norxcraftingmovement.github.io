// [Claude] 2 Jan 2027. Local test server for "วิ่งประจำวันนี้" on /events/: static files, the clubs preview sample for
// /api/events/clubs, and an empty events list. Made-up data only.
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname } from "node:path";
const ROOT = process.argv[2], PORT = +process.argv[3], MODE = process.argv[4] || "ok"; // listfail: the events list answers 503
const { CLUBS_DEMO } = await import(ROOT + "/src/clubs-demo.mjs");
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".mjs": "text/javascript", ".js": "text/javascript", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
createServer((q, s) => {
  const u = new URL(q.url, "http://x");
  const json = (o) => { s.writeHead(200, { "Content-Type": "application/json" }); s.end(JSON.stringify(o)); };
  if (u.pathname === "/api/events/clubs") return json({ clubs: CLUBS_DEMO });
  if (u.pathname === "/api/events/list") { if (MODE === "listfail") { s.writeHead(503, { "Content-Type": "application/json" }); return s.end("{}"); } return json({ events: [] }); }
  if (u.pathname.startsWith("/api/")) return json({});
  let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
  if (!existsSync(f)) { s.writeHead(404); return s.end("nf"); }
  s.writeHead(200, { "Content-Type": TYPES[extname(f)] || "application/octet-stream" }); s.end(readFileSync(f));
}).listen(PORT, "127.0.0.1");
