import {test} from 'node:test';
import assert from 'node:assert/strict';
import {authorized,mediaFetch} from '../src/media-worker.mjs';
const domain='https://norxcraftingmovement.com', admin='/admin/media/', upload=admin+'poster', image='/media/events/move-kids-2026/poster';
const preview='https://feature-media-manager-norx-crafting-movement.norx-craftingmovement.workers.dev';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+kvZkAAAAASUVORK5CYII=','base64');
const req=(path,init={},host=domain)=>new Request(host+path,init);
const permit=async()=>true, deny=async()=>false;
function storage(){
 const map=new Map();
 return {map,async put(key,body,meta){map.set(key,{body,size:body.length,httpMetadata:meta.httpMetadata})},async get(key){return map.get(key)}};
}
function send(body=png,type='image/png',origin=domain){return req(upload,{method:'PUT',headers:{'Content-Type':type,Origin:origin},body});}
test('JWT requires valid signature, issuer, audience, time, email, and enabled flag',async()=>{
 const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
 const jwk=await crypto.subtle.exportKey('jwk',keys.publicKey);jwk.kid='test-key';
 const env={MEDIA_ADMIN_ENABLED:'1',MEDIA_ACCESS_ISSUER:'https://test-team.cloudflareaccess.com',MEDIA_ACCESS_AUD:'test-aud',MEDIA_ADMIN_EMAIL_HASH:'c8cd3c6427301eaf6665bccacd65ddb614527acc843a15463e3faba57124c351'};
 const fetchKeys=async url=>{assert.equal(url,env.MEDIA_ACCESS_ISSUER+'/cdn-cgi/access/certs');return Response.json({keys:[jwk]})};
 const claims={iss:env.MEDIA_ACCESS_ISSUER,aud:['test-aud'],email:'owner@example.com',exp:Math.floor(Date.now()/1000)+60};
 const enc=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
 async function token(overrides={},forged=false){
  const content=enc({alg:'RS256',kid:'test-key'})+'.'+enc({...claims,...overrides});
  const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(content));
  return content+'.'+(forged?Buffer.alloc(256):Buffer.from(signature)).toString('base64url');
 }
 const check=async(t,e=env)=>authorized(req(admin,{headers:{'CF-Access-Jwt-Assertion':t}}),e,fetchKeys);
 assert.equal(await check(await token()),true);
 assert.equal(await authorized(req(admin,{headers:{Cookie:'other=1; CF_Authorization='+await token()}}),env,fetchKeys),true);
 assert.equal(await authorized(req(admin,{headers:{Cookie:'CF_Authorization='+await token({},true)}}),env,fetchKeys),false);
 assert.equal(await authorized(req(admin,{headers:{'CF-Access-Jwt-Assertion':'bad',Cookie:'CF_Authorization='+await token()}}),env,fetchKeys),false);
 for(const data of [{aud:['wrong']},{iss:'https://fake.cloudflareaccess.com'},{email:'other@example.com'},{exp:0},{nbf:Math.floor(Date.now()/1000)+100}])assert.equal(await check(await token(data)),false);
 assert.equal(await check(await token({},true)),false);
 assert.equal(await check(await token(),{...env,MEDIA_ADMIN_ENABLED:'0'}),false);
 assert.equal(await authorized(req(admin),env,fetchKeys),false);
 const fallbackIssuer='https://fallback-team.cloudflareaccess.com';
 const fallbackToken=await token({iss:fallbackIssuer});
 const fallbackRequest=req(admin,{headers:{'CF-Access-Jwt-Assertion':fallbackToken}});
 const failedFetch=async()=>{throw Error('transport')};
 const opts={...env,MEDIA_ACCESS_ISSUER:fallbackIssuer};
 const makeFallback=expires=>JSON.stringify({issuer:fallbackIssuer,expires,keys:[jwk]});
 assert.equal(await authorized(fallbackRequest,{...opts,MEDIA_ACCESS_KEY_FALLBACK:makeFallback(new Date(Date.now()-1000).toISOString())},failedFetch),false);
 const validFallback={...opts,MEDIA_ACCESS_KEY_FALLBACK:makeFallback(new Date(Date.now()+60000).toISOString())};
 assert.equal(await authorized(fallbackRequest,validFallback,async()=>new Response(null,{status:503})),false);
 assert.equal(await authorized(fallbackRequest,validFallback,failedFetch),true);
 assert.equal(await authorized(req(admin,{headers:{'CF-Access-Jwt-Assertion':await token({iss:fallbackIssuer},true)}}),validFallback,failedFetch),false);
});
// [Claude] 22 Dec 2026, แมน: "เก็บเป็นไฟล์ เอาหน้าเก่าออก". The old Media Manager page is retired; the public MOVE KIDS poster stays.
test('old media page needs the owner login, then sends them to the new events manager; upload is gone',async()=>{
 assert.equal((await mediaFetch(req(admin),{},deny)).status,403);
 assert.equal(await mediaFetch(req('/cart/'),{},deny),null);
 assert.equal((await mediaFetch(req(admin,{},preview),{},permit)).status,403);
 const r=await mediaFetch(req(admin),{},permit);assert.equal(r.status,302);assert.equal(r.headers.get('Location'),domain+'/admin/event-manager/');
 assert.equal((await mediaFetch(req('/admin/media'),{},permit)).headers.get('Location'),domain+'/admin/event-manager/');
 assert.equal(await mediaFetch(send(),{MEDIA_BUCKET:storage()},permit),null,'upload route removed');
 assert.equal((await mediaFetch(req(admin,{method:'POST'}),{},permit)).status,405);
});
test('public MOVE KIDS poster still served: GET/HEAD, no cache, missing storage fails closed',async()=>{
 const env={MEDIA_BUCKET:storage()};
 assert.equal((await mediaFetch(req(image),env)).status,404);
 await env.MEDIA_BUCKET.put('events/move-kids-2026/poster',png,{httpMetadata:{contentType:'image/png'}});
 const r=await mediaFetch(req(image),env);assert.equal(r.status,200);assert.equal(r.headers.get('Content-Type'),'image/png');assert.equal(r.headers.get('Cache-Control'),'no-store');
 const h=await mediaFetch(req(image,{method:'HEAD'}),env);assert.equal(h.status,200);assert.equal(await h.text(),'');
 assert.equal((await mediaFetch(req(image,{method:'PUT'}),env)).status,405);
 assert.equal((await mediaFetch(req(image),{})).status,404);
});
