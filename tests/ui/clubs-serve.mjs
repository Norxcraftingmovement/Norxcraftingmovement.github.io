// Local test server: web worktree static files + the real eventPublicFetch for /api/events/clubs on the preview sample,
// with a stub logo. Modes: data (sample), empty, error. Made-up data only.
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname } from "node:path";
const ROOT = process.argv[2], PORT = +process.argv[3], MODE = process.argv[4] || "data";
const { CLUBS_DEMO } = await import(ROOT + "/src/clubs-demo.mjs");
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".mjs": "text/javascript", ".js": "text/javascript", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
createServer((q, s) => {
  const u = new URL(q.url, "http://x");
  if (u.pathname === "/api/events/clubs") {
    if (MODE === "error") { s.writeHead(503, { "Content-Type": "application/json" }); return s.end('{"error":"UNAVAILABLE"}'); }
    s.writeHead(200, { "Content-Type": "application/json" }); return s.end(JSON.stringify({ clubs: MODE === "empty" ? [] : CLUBS_DEMO }));
  }
  if (u.pathname.startsWith("/api/")) { s.writeHead(200, { "Content-Type": "application/json" }); return s.end("{}"); }
  let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
  if (!existsSync(f)) { s.writeHead(404); return s.end("nf"); }
  s.writeHead(200, { "Content-Type": TYPES[extname(f)] || "application/octet-stream" }); s.end(readFileSync(f));
}).listen(PORT, "127.0.0.1");
