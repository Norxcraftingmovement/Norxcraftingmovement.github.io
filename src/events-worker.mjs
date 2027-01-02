import { registrationState, slug } from "./event-registration-control.mjs";
import { eventAdminFetch } from "./event-admin-worker.mjs";
import { sitemapFetch } from "./event-sitemap.mjs";
import { mediaFetch } from "./media-worker.mjs";
import { adminEntry, consolePath } from "./admin-console.mjs";
import { clickFetch } from "./site-clicks.mjs";
import { eventPublicFetch } from "./event-public.mjs";
import { journalFetch } from "./journal-public.mjs";
import { routesFetch } from "./routes-public.mjs";
import { listPageFetch } from "./list-pages.mjs";
import { livePageFetch } from "./home-next-run.mjs";
import { draftDemoFetch } from "./event-draft.mjs";
import { shareMediaFetch } from "./event-share-image.mjs";
import { submitFetch } from "./event-submit.mjs";
import { manageFetch } from "./event-manage.mjs";
const route = "/api/events/move-kids-2026/registration";
const qaRoute = "/api/events/move-kids-2026/qa";
const qaOrigin = "https://feature-move-kids-qa-norx-crafting-movement.norx-craftingmovement.workers.dev";
const qaPayload = Object.freeze({
  key: "00000000-0000-4000-8000-000000000001",
  fullName: "QA SYNTHETIC ONLY", nickname: "QA",
  phone: "0000000000", emergencyName: "QA SYNTHETIC CONTACT",
  emergencyPhone: "0000000001", emergencyRelationship: "test",
  age: 30, experience: "new", termsAccepted: true, safetyAccepted: true,
  equipmentAccepted: true, mediaConsent: false,
});
const fields = {
  fullName: 120, nickname: 60, phone: 25, emergencyName: 120,
  emergencyPhone: 25, emergencyRelationship: 60,
};
const acknowledgements = ["termsAccepted", "safetyAccepted", "equipmentAccepted"];
const experiences = new Set(["regular", "some", "new"]);

function reply(body, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function validate(body) {
  if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.key !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.key)) return null;
  const allowed = new Set([...Object.keys(fields), "key", "age", "experience", ...acknowledgements, "mediaConsent"]);
  if (Object.keys(body).some(name => !allowed.has(name)) || typeof body.mediaConsent !== "boolean") return null;
  const data = {};
  for (const [name, limit] of Object.entries(fields)) {
    if (typeof body[name] !== "string") return null;
    data[name] = body[name].trim();
    if (!data[name] || data[name].length > limit) return null;
  }
  for (const name of ["phone", "emergencyPhone"]) {
    data[name] = data[name].replace(/[\s().-]/g, "");
    if (!/^\+?[0-9]{7,15}$/.test(data[name])) return null;
  }
  if (!Number.isInteger(body.age) || body.age < 0 || body.age > 120) return null;
  if (!experiences.has(body.experience) || acknowledgements.some(name => body[name] !== true)) return null;
  return { ...data, age: body.age, experience: body.experience, mediaConsent: body.mediaConsent, ...Object.fromEntries(acknowledgements.map(name => [name, true])) };
}

async function register(request, db, test, controlled=false) {
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return reply({ error: "INVALID" }, 415);
  }
  if (!request.body) return reply({ error: "INVALID" }, 400);
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let raw = "", size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 4096) {
      await reader.cancel();
      return reply({ error: "INVALID" }, 413);
    }
    raw += decoder.decode(value, { stream: true });
  }
  raw += decoder.decode();
  let body;
  try { body = JSON.parse(raw); } catch { return reply({ error: "INVALID" }, 400); }
  const data = validate(body);
  if (!data) return reply({ error: "INVALID" }, 400);

  const reference = "MK-" + crypto.randomUUID().slice(0, 13).replace("-", "").toUpperCase();
  const payload = JSON.stringify(data);
  if(controlled){
    // Recheck the switch inside the atomic INSERT so a concurrent close
    // cannot accept a new registration after the switch has closed.
    await db.prepare(`
      INSERT INTO move_kids_registrations (request_key, reference, payload)
      SELECT ?1, ?2, ?3 WHERE EXISTS (
        SELECT 1 FROM event_registration_control WHERE slug=?4 AND registration_open=1
      ) ON CONFLICT (request_key) DO NOTHING
    `).bind(body.key.toLowerCase(),reference,payload,slug).run();
  }else{
    await db.prepare(`
      INSERT INTO move_kids_registrations (request_key, reference, payload)
      VALUES (?1, ?2, ?3)
      ON CONFLICT (request_key) DO NOTHING
    `).bind(body.key.toLowerCase(), reference, payload).run();
  }
  const saved = await db.prepare(`
    SELECT reference, payload FROM move_kids_registrations WHERE request_key = ?1
  `).bind(body.key.toLowerCase()).first();
  if (!saved && controlled) return reply({ error: "CLOSED" },403);
  if (!saved || saved.payload !== payload) return reply({ error: "RETRY_CONFLICT" }, 409);
  return reply({ reference: saved.reference, test });
}

// This endpoint cannot accept participant data. It only writes a fixed fixture
// to an explicitly separate preview binding and is not enabled in production.
async function runQA(request, env, url) {
  if (url.origin !== qaOrigin || env.EVENTS_QA_MODE !== "1" ||
      env.EVENTS_REGISTRATION_OPEN !== "0" || !env.EVENTS_QA_DB || env.EVENTS_DB) {
    return reply({ error: "NOT_FOUND" }, 404);
  }
  if (request.method === "GET") {
    return new Response(`<!doctype html><html lang="en"><meta charset="utf-8">
<title>NORX — staging QA</title><meta name="robots" content="noindex,nofollow">
<h1>MOVE KIDS — staging QA</h1><p>Fixed synthetic fixture only. Never enter participant information here.</p>
<button id="run">Run synthetic registration twice</button><pre id="result" role="status"></pre>
<script>document.querySelector("#run").onclick=async()=>{const b=document.querySelector("#run"),o=document.querySelector("#result");b.disabled=true;try{const r=await fetch(location.pathname,{method:"POST"});o.textContent=JSON.stringify(await r.json(),null,2)}catch{o.textContent="QA failed"}finally{b.disabled=false}};</script></html>`,
    {headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow"}});
  }
  if (request.method !== "POST") return reply({error:"METHOD"},405);
  if (request.headers.get("Origin") !== url.origin) return reply({error:"ORIGIN"},403);
  // Some runtimes represent a zero-byte POST as a non-null stream.
  if (request.body) {
    const reader = request.body.getReader();
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      if (value.byteLength > 0) {
        await reader.cancel();
        return reply({error:"INVALID"},400);
      }
    }
  }
  if (!env.QA_LIMITER) return reply({error:"UNAVAILABLE"},503);
  try {
    const ip = request.headers.get("CF-Connecting-IP");
    if (!ip || !(await env.QA_LIMITER.limit({key:ip})).success) return reply({error:"RATE_LIMIT"},429);
    const send = () => register(new Request(url.origin + route, {
      method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify(qaPayload)
    }), env.EVENTS_QA_DB, true);
    const first = await send();
    const a = await first.json();
    const second = await send();
    const b = await second.json();
    const row = await env.EVENTS_QA_DB.prepare("SELECT COUNT(*) AS n FROM move_kids_registrations WHERE request_key = ?1").bind(qaPayload.key).first();
    const total = await env.EVENTS_QA_DB.prepare("SELECT COUNT(*) AS n FROM move_kids_registrations").first();
    const pass = first.ok && second.ok && a.reference === b.reference && row?.n === 1 && total?.n === 1;
    return reply({pass, firstStatus:first.status, secondStatus:second.status,
      reference:a.reference, sameReference:a.reference===b.reference, fixtureRows:row?.n, totalRows:total?.n},pass?200:500);
  } catch {
    return reply({error:"UNAVAILABLE"},503);
  }
}

export default {
  async fetch(request, env) {
    const entry = adminEntry(request);
    if (entry) return entry;
    if (new URL(request.url).pathname === consolePath) return reply({error:"ACCESS_REQUIRED"},403);
    const draftDemo = await draftDemoFetch(request, env); // preview sites only: sample of the owner's draft page
    if (draftDemo) return draftDemo;
    const eventAdmin = await eventAdminFetch(request, env);
    if (eventAdmin) return eventAdmin;
    const media = await mediaFetch(request, env);
    if (media) return media;
    const click = await clickFetch(request, env);
    if (click) return click;
    const sitemap = await sitemapFetch(request, env); // /sitemap.xml: site pages + published NORX meetup pages
    if (sitemap) return sitemap;
    const live = await livePageFetch(request, env); // "/", "/events/" and "/community/": first HTML shows the current run, past runs and the cards from /admin
    if (live) return live;
    const lists = await listPageFetch(request, env); // /events/races/ and /events/clubs/: list and schema.org data in the first HTML (1 Jan 2027)
    if (lists) return lists;
    const shareImage = await shareMediaFetch(request, env); // link picture of a meetup page (25 Dec 2026)
    if (shareImage) return shareImage;
    const sent = await submitFetch(request, env); // "ส่งนัดวิ่ง" form: a run sent in becomes a Community Run draft (26 Dec 2026)
    if (sent) return sent;
    const managed = await manageFetch(request, env); // the sender's private link to their run (Poster Studio, 2 Jan 2027)
    if (managed) return managed;
    const routes = await routesFetch(request, env); // Routes (2 Jan 2027): /routes/ and /routes/<slug>/
    if (routes) return routes;
    const journal = await journalFetch(request, env); // Journal articles (1 Jan 2027): /journal/, /journal/<slug>/, their covers
    if (journal) return journal;
    const central = await eventPublicFetch(request, env); // event system round 1 (central events table)
    if (central) return central;
    const url = new URL(request.url);
    if (url.pathname === qaRoute) return runQA(request, env, url);
    if (url.pathname !== route) return env.ASSETS.fetch(request);
    const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    const test = isLocal && env.EVENTS_TEST_MODE === "1";
    const isProduction = url.origin === "https://norxcraftingmovement.com";
    let production=false;
    if(isProduction){
      try{production=(await registrationState(env)).open;}
      catch{return reply({open:false,ready:false},request.method==="GET"?503:403);}
    }
    // While registration is disabled, the production GET can confirm readiness
    // without revealing row counts, personal data, or accepting any writes.
    if (isProduction && !production && request.method === "GET") {
      try {
        if (!env.EVENTS_DB || !env.REGISTRATION_LIMITER) return reply({open:false,ready:false},503);
        await env.EVENTS_DB.prepare("SELECT 1 FROM move_kids_registrations LIMIT 1").first();
        return reply({open:false,ready:true});
      } catch {
        return reply({open:false,ready:false},503);
      }
    }
    if ((!test && !production) || !env.EVENTS_DB || (!test && !env.REGISTRATION_LIMITER)) {
      return reply({ open: false }, request.method === "GET" ? 200 : 403);
    }
    if (request.method === "GET") {
      try {
        await env.EVENTS_DB.prepare("SELECT 1 FROM move_kids_registrations LIMIT 1").first();
        return reply({ open: true, test });
      } catch {
        return reply({ open: false }, 503);
      }
    }
    if (request.method !== "POST") return reply({ error: "METHOD" }, 405);
    if (request.headers.get("Origin") !== url.origin) return reply({ error: "ORIGIN" }, 403);
    try {
      if (!test) {
        const ip = request.headers.get("CF-Connecting-IP");
        if (!ip) return reply({ error: "UNAVAILABLE" }, 503);
        const { success } = await env.REGISTRATION_LIMITER.limit({ key: "move-kids:" + ip });
        if (!success) return reply({ error: "RATE_LIMIT" }, 429);
      }
      return await register(request, env.EVENTS_DB, test, production && env.EVENTS_REGISTRATION_OPEN==="admin");
    } catch {
      return reply({ error: "UNAVAILABLE" }, 503);
    }
  },
};
