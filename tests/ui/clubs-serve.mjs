// Local harness for the admin clubs page: real Admin Worker, synthetic in-memory D1, owner signed in. Made-up data only.
import http from "node:http";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
const R = process.argv[2], PORT = +process.argv[3] || 8793;
const worker = (await import(R + "/src/orders-admin-worker.mjs")).default;
const { setup, d1, markStagingEvents } = await import(R + "/tests/helpers/orders-env.mjs");
const { env, ctx } = await setup();
const s = new DatabaseSync(":memory:");
for (const f of readdirSync(R + "/migrations/events/").filter((f) => f.endsWith(".sql")).sort()) if (!f.startsWith("0007")) s.exec(readFileSync(R + "/migrations/events/" + f, "utf8"));
markStagingEvents(s);
env.EVENTS_DB = d1(s);
const mem = new Map(); env.EVENT_MEDIA = { put: async (k, v, o) => { mem.set(k, { v: new Uint8Array(await new Response(v).arrayBuffer()), o }); }, get: async (k) => mem.has(k) ? { body: mem.get(k).v, httpMetadata: mem.get(k).o.httpMetadata } : null, delete: async (k) => { mem.delete(k); } };
const ORIGIN = "http://127.0.0.1:" + PORT; env.ORDERS_ALLOWED_ORIGIN = ORIGIN;
const now = new Date().toISOString();
const put = (slug, name, data, vis) => s.prepare("INSERT INTO run_clubs (slug,name,data,visible,sort_name,created_at,updated_at) VALUES (?,?,?,?,?,?,?)").run(slug, name, JSON.stringify(data), vis, name, now, now);
put("club-a", "คลับตัวอย่าง A", { district: "เมืองเชียงราย", kinds: ["road"], beginners: true, schedule: [{ day: "tue", time: "18:00", place: "สนามตัวอย่าง" }, { day: "sun", time: "05:30", place: "สวนตัวอย่าง" }], facebook: "https://www.facebook.com/example", instagram: "", checkedOn: "2026-12-28", logoOk: false }, 1);
put("club-b", "คลับตัวอย่าง B ชื่อยาวมากเพื่อดูการตัดบรรทัดบนจอมือถือแคบ", { district: "เทิง", kinds: ["trail"], beginners: false, schedule: [], facebook: "", instagram: "", checkedOn: "", logoOk: false }, 0);
http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const headers = { ...req.headers }; if (!headers.origin && headers["sec-fetch-site"] === "same-origin") headers.origin = ORIGIN;
  const r = await worker.fetch(new Request(ORIGIN + req.url, { method: req.method, headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : body }), env, ctx);
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, "127.0.0.1", () => console.log("up " + PORT));
