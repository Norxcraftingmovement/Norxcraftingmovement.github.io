// [ChatGPT] Cross-ref integration, synthetic-only; no Cloudflare service, network, or production credentials.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const root = (key) => {
  assert.ok(process.env[key], key + " is required");
  return resolve(process.env[key]);
};
const webRoot = root("NORX_WEB_FIXTURE"), adminRoot = root("NORX_ADMIN_FIXTURE");
const imp = (base, path) => import(pathToFileURL(resolve(base, path)).href);
const origin = "http://localhost:8787";
const NOW = Date.parse("2027-01-01T08:00:00+07:00");
const realNow = Date.now, realFetch = globalThis.fetch;
let attempts = 0;
Date.now = () => NOW;
globalThis.fetch = async () => { attempts++; throw Error("Network forbidden in synthetic integration"); };
test.after(() => { Date.now = realNow; globalThis.fetch = realFetch; assert.equal(attempts, 0, "No external network calls"); });
const { default: web } = await imp(webRoot, "src/events-worker.mjs");
const { default: admin } = await imp(adminRoot, "src/orders-admin-worker.mjs");
const { default: orders } = await imp(adminRoot, "src/orders-public-worker.mjs");
const { setupV1, d1, orderInput, NOW: ORDER_NOW } = await imp(adminRoot, "tests/helpers/orders-env.mjs");
const dir = resolve(adminRoot, "migrations/events");
const pages = ["/", "/events/", "/community/", "/help/", "/story/", "/home-terrain/", "/woven-stride/", "/cart/", "/pay/"];
async function fixture(t) {
  const { sqlite, env, ctx } = await setupV1();
  const events = new DatabaseSync(":memory:");
  t.after(() => { events.close(); sqlite.close(); });
  events.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(dir).filter(f => f.endsWith(".sql") && !f.startsWith("0007")).sort()) events.exec(readFileSync(resolve(dir,f),"utf8"));
  const objects = new Map();
  const bucket = { put: async(k,v,o)=>objects.set(k,{body:v,httpMetadata:o?.httpMetadata}), get:async k=>objects.get(k)??null, delete:async k=>objects.delete(k) };
  Object.assign(env,{ORDERS_ALLOWED_ORIGIN:origin,ORDERS_PUBLIC_ORIGINS:origin,STAGING_REQUIRE_ACCESS:"1",EVENTS_DB:d1(events),EVENT_MEDIA:bucket});
  const E = { EVENTS_DB:env.EVENTS_DB, EVENTS_TEST_MODE:"1", EVENTS_REGISTRATION_OPEN:"0", CLICK_TRACKING:"0",
    MEDIA_BUCKET:bucket, ASSETS:{fetch:async r=>{
      const path = new URL(r.url).pathname;
      if(!pages.includes(path)) return new Response("not found",{status:404});
      const html=readFileSync(resolve(webRoot,"."+path+"index.html"),"utf8");
      return new Response(html,{headers:{"Content-Type":"text/html"}});
    }} };
  const request=(worker,e,c,path,method="GET",body,host=origin,headers={})=>worker.fetch(new Request(host+path,{method,headers:{...(body===undefined?{}:{"Content-Type":"application/json",Origin:host}),...headers},body:body===undefined?undefined:JSON.stringify(body)}),e,c);
  const A=(p,m,b,c=ctx)=>request(admin,env,c,p,m,b);
  const W=(p,m,b,h)=>request(web,E,{},p,m,b,h);
  const O=(p,m,b,c=ctx)=>request(orders,env,c,p,m,b);
  return {events,sqlite,env,E,ctx,A,W,O,objects};
}
const content = (extra={})=>({type:"event",title:"Synthetic NORX integration",kind:"trail",date:"2027-01-10",meetTime:"05:45",startTime:"06:00",distanceKm:10,fee:0,place:"Fixture meeting",...extra});
const base = "/api/admin/event-manager";
const slug="synthetic-contract-run";
const detail="/api/events/e/"+slug;
const signup=detail+"/registration";
async function json(response, status=200){assert.equal(response.status,status,await response.clone().text());return response.json();}
async function create(f, c=content(), s=slug, publish=true){
  const {event}=await json(await f.A(base,"POST",{slug:s,content:c,capacity:3}));
  if(publish) await json(await f.A(base+"/"+event.id+"/status","POST",{status:"published",registrationOpen:c.date >= "2027-01-01"}));
  return event;
}
const person=()=>({key:crypto.randomUUID(),fullName:"SYNTHETIC PRIVATE PERSON",phone:"0800000000",emergencyName:"SYNTHETIC PRIVATE CONTACT",emergencyPhone:"0800000001",age:30,experience:"new",termsAccepted:true,safetyAccepted:true,mediaConsent:false});
test("Admin draft → publish → public list/detail/Home/Events use one slug; draft private",async t=>{
  const f=await fixture(t); const ev=await create(f,content(),slug,false);
  assert.equal((await f.W(detail)).status,404);
  assert.equal((await json(await f.W("/api/events/list"))).events.length,0);
  await json(await f.A(base+"/"+ev.id+"/status","POST",{status:"published",registrationOpen:true}));
  const rows=(await json(await f.W("/api/events/list"))).events;
  assert.equal(rows.length,1);assert.equal(rows[0].slug,slug);
  assert.equal((await json(await f.W(detail))).event.content.title,content().title);
  for(const path of ["/","/events/","/events/"+slug+"/"]){
    const r=await f.W(path);assert.equal(r.status,200,path);assert.match(await r.text(),/Synthetic NORX integration/);
  }
  assert.equal(f.events.prepare("SELECT count(*) n FROM events").get().n,1);
  const poster=new Uint8Array([255,216,255,224,0,16,1,2,255,217]);
  const up=await admin.fetch(new Request(origin+base+"/"+ev.id+"/poster",{method:"POST",headers:{Origin:origin,"Content-Type":"image/jpeg"},body:poster}),f.env,f.ctx);
  assert.equal(up.status,200);
  const img=await f.W("/media/events/e/"+slug+"/poster");assert.equal(img.status,200);assert.deepEqual(new Uint8Array(await img.arrayBuffer()),poster);
});
test("Local signup retry → Admin check-in retry → same ID and private participant data",async t=>{
  const f=await fixture(t);const ev=await create(f);
  const p=person();const first=await json(await f.W(signup,"POST",p),201);
  const again=await json(await f.W(signup,"POST",p));assert.equal(first.reference,again.reference);
  const desk="/api/admin/checkin/e/"+slug;
  await json(await f.A(desk,"POST",{ref:first.reference,arrived:true}));
  await json(await f.A(desk,"POST",{ref:first.reference,arrived:true}));
  const data=await json(await f.A(desk));assert.equal(data.stats.registered,1);assert.equal(data.stats.arrived,1);
  assert.equal(f.events.prepare("SELECT event_id FROM event_registrations").get().event_id,ev.id);
  assert.equal(f.events.prepare("SELECT count(*) n FROM event_checkins").get().n,1);
  for(const path of [detail,"/api/events/list","/events/"+slug+"/"]){
    const r=await f.W(path);assert.doesNotMatch(await r.text(),/SYNTHETIC PRIVATE|0800000000|0800000001/);
  }
  assert.equal((await f.W(signup,"POST",person(),"https://preview.example.test")).status,403);
});
test("External organizer CTA not NORX signup or Home Next Run",async t=>{
  const f=await fixture(t);await create(f,{type:"other",title:"External fixture club run",organizer:"Fixture Club",sourceUrl:"https://example.test/organizer",date:"2027-01-02"},"external-fixture");
  const rows=(await json(await f.W("/api/events/list"))).events;
  assert.equal(rows[0].url,"https://example.test/organizer");assert.equal(rows[0].registration.open,false);
  assert.equal((await f.W("/events/external-fixture/")).status,404);
  assert.equal((await f.W("/api/events/e/external-fixture/registration","POST",person())).status,409);
  assert.equal(f.events.prepare("SELECT count(*) n FROM event_registrations").get().n,0);
  const html=await (await f.W("/")).text();const next=html.slice(html.indexOf('<section id="next"'),html.indexOf("</section>",html.indexOf('<section id="next"')));
  assert.doesNotMatch(next,/External fixture club run/);
});
test("Admin after-story projects into Community only after event; one canonical slug",async t=>{
  const f=await fixture(t);const ev=await create(f,content({date:"2026-12-30"}));
  const jpeg=new Uint8Array([255,216,255,224,0,16,1,2,255,217]);
  const up=await admin.fetch(new Request(origin+base+"/"+ev.id+"/after/photos",{method:"POST",headers:{Origin:origin,"Content-Type":"image/jpeg"},body:jpeg}),f.env,f.ctx);
  assert.equal(up.status,200,await up.clone().text());
  await json(await f.A(base+"/"+ev.id+"/after","PUT",{story:"Synthetic story only",shown:true,credit:"Fixture credit"}));
  const page=await f.W("/community/");const html=await page.text();assert.match(html,/Synthetic story only/);assert.match(html,/run-synthetic-contract-run/);
  assert.match(await (await f.W("/events/")).text(),/Synthetic NORX integration/);
  assert.equal((await json(await f.W("/api/events/list"))).events.length,0);
});
test("Orders same-origin owner access, synthetic quote/submit, separate Events data; static page coverage",async t=>{
  const f=await fixture(t);await create(f);
  for(const path of pages) assert.equal((await f.W(path)).status,200,path);
  assert.equal((await f.A(base,"GET",undefined,{})).status,403);
  assert.equal((await f.O("/api/orders","GET",undefined,{})).status,403);
  Date.now=()=>ORDER_NOW;
  try {
    const cfg=await json(await f.O("/api/orders"));assert.equal(cfg.round.id,"ROUND-001");
    const res=await json(await f.O("/api/orders","POST",{action:"submit",order:orderInput()}));assert.equal(res.ok,true,JSON.stringify(res));
    assert.equal(f.sqlite.prepare("SELECT count(*) n FROM orders").get().n,1);
    assert.equal(f.events.prepare("SELECT count(*) n FROM event_registrations").get().n,0);
  } finally {Date.now=()=>NOW;}
});
test("Places hide is shared; admin rejects cross-origin and mismatched Orders marker",async t=>{
  const f=await fixture(t);
  const places=(await json(await f.W("/api/events/places"))).places;
  assert.ok(places.length);
  const id=places[0].id;
  await json(await f.A("/api/admin/places/hide","POST",{id,hidden:true}));
  assert.equal((await json(await f.W("/api/events/places"))).places.find(p=>p.id===id).hidden,true);
  const denied=await admin.fetch(new Request(origin+"/api/admin/places/hide",{method:"POST",headers:{Origin:"https://example.test","Content-Type":"application/json"},body:JSON.stringify({id,hidden:false})}),f.env,f.ctx);
  assert.equal(denied.status,403);
  f.sqlite.exec("UPDATE meta SET value='production' WHERE key='environment'");
  assert.equal((await f.A(base)).status,503);
});
test("Data Contract: upcoming survives 50 earlier published records",async t=>{
  const f=await fixture(t);await create(f);
  const add=f.events.prepare("INSERT INTO events(slug,status,registration_open,starts_at,content,created_at,updated_at) VALUES (?,'published',0,?,?,?,?)");
  for(let i=0;i<50;i++)add.run("old-fixture-"+i,"2026-12-01T06:00:00+07:00",JSON.stringify(content({date:"2026-12-01"})),"2026-12-01","2026-12-01");
  assert.ok((await json(await f.W("/api/events/list"))).events.some(e=>e.slug===slug),"Upcoming lost behind past rows");
});
test("Data Contract: unavailable Events binding must not look like legitimate empty",async t=>{
  const f=await fixture(t);delete f.E.EVENTS_DB;
  assert.equal((await f.W("/api/events/list")).status,503,"Missing binding returned a healthy empty catalog");
});
