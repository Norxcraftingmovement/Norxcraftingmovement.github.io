const origin = "https://norxcraftingmovement.com";
const admin = "/admin/media/";
const poster = "/media/events/move-kids-2026/poster";
const key = "events/move-kids-2026/poster";
const allowed = new Set(["image/jpeg", "image/png", "image/webp"]);
const noStore = {"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const json = (body,status=200) => Response.json(body,{status,headers:noStore});
const base = s => {
  if (!/^[A-Za-z0-9_-]+$/.test(s)) throw Error("invalid");
  return Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(s.length/4)*4,"=")),c=>c.charCodeAt(0));
};
const parse = s => JSON.parse(new TextDecoder().decode(base(s)));
let jwksCache;
// Validate the signed Access token; static-asset routing does not propagate ctx.access.
export async function authorized(request,env,fetchKeys=(...args)=>globalThis.fetch(...args),report=()=>{}) {
  const reject=reason=>{report(reason);return false;};
  try {
    const issuer = env.MEDIA_ACCESS_ISSUER;
    if (env.MEDIA_ADMIN_ENABLED !== "1" || !env.MEDIA_ACCESS_AUD || !/^[a-f0-9]{64}$/.test(env.MEDIA_ADMIN_EMAIL_HASH??"") ||
        !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer??"")) return reject("CONFIG");
    // Prefer the assertion injected by Access. The application cookie is an
    // equivalent signed JWT, accepted only when the header is absent.
    const cookie=(request.headers.get("Cookie")??"").split(";").map(x=>x.trim()).find(x=>x.startsWith("CF_Authorization="));
    const token = request.headers.get("CF-Access-Jwt-Assertion") || cookie?.slice("CF_Authorization=".length);
    if (!token || token.length>8192) return reject("TOKEN_MISSING");
    const parts=token.split("."); if(parts.length!==3)return reject("TOKEN_FORMAT");
    const [h,p,s]=parts, header=parse(h), claims=parse(p), now=Math.floor(Date.now()/1000);
    if(header.alg!=="RS256" || typeof header.kid!=="string")return reject("TOKEN_ALG");
    if(claims.iss!==issuer)return reject("ISSUER");
    if(!(Array.isArray(claims.aud)?claims.aud:[claims.aud]).includes(env.MEDIA_ACCESS_AUD))return reject("AUDIENCE");
    if(!Number.isFinite(claims.exp) || claims.exp<=now ||
       (claims.nbf!==undefined && (!Number.isFinite(claims.nbf)||claims.nbf>now)))return reject("TOKEN_TIME");
    if(typeof claims.email!=="string")return reject("IDENTITY");
    const emailDigest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(claims.email.toLowerCase()));
    const emailHash=Array.from(new Uint8Array(emailDigest),b=>b.toString(16).padStart(2,"0")).join("");
    if(emailHash!==env.MEDIA_ADMIN_EMAIL_HASH)return reject("IDENTITY");
    if(!jwksCache || jwksCache.issuer!==issuer || jwksCache.until<Date.now() || !jwksCache.keys.some(k=>k.kid===header.kid)){
      let response, transportFailure=false;
      try{response=await fetchKeys(issuer+"/cdn-cgi/access/certs",{redirect:"error"});}catch{transportFailure=true;}
      if(transportFailure){
        // Time-bounded trust in keys retrieved from this exact official issuer.
        // Live HTTP errors and key mismatches never activate this fallback.
        const fallback=JSON.parse(env.MEDIA_ACCESS_KEY_FALLBACK??"null");
        if(!fallback||fallback.issuer!==issuer||!(Date.parse(fallback.expires)>Date.now())||!Array.isArray(fallback.keys))return reject("KEYS_FETCH");
        jwksCache={issuer,keys:fallback.keys,until:Math.min(Date.now()+60000,Date.parse(fallback.expires))};
      }else{
        if(!response.ok)return reject("KEYS_HTTP");
        const data=await response.json(); if(!Array.isArray(data.keys))return reject("KEYS_FORMAT");
        jwksCache={issuer,keys:data.keys,until:Date.now()+300000};
      }
    }
    const jwk=jwksCache.keys.find(k=>k.kid===header.kid&&k.kty==="RSA");
    if(!jwk)return reject("KEY_NOT_FOUND");
    const publicKey=await crypto.subtle.importKey("jwk",jwk,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5",publicKey,base(s),new TextEncoder().encode(h+"."+p)) || reject("SIGNATURE");
  }catch{return reject("AUTH_ERROR");}
}
// [Claude] 22 Dec 2026, แมน: "เก็บเป็นไฟล์ เอาหน้าเก่าออก". The MOVE KIDS-only Media Manager page (/admin/media/)
// is retired: it sends the owner to /admin/event-manager/, where posters are uploaded now. The public MOVE KIDS
// poster below still serves the old MOVE KIDS page, and the stored poster is not deleted.
export async function mediaFetch(request,env,verify=authorized) {
  const u=new URL(request.url);
  if(u.pathname!==poster && u.pathname!==admin && u.pathname!==admin.slice(0,-1))return null;
  if(u.pathname===poster){
    if(!["GET","HEAD"].includes(request.method))return json({error:"METHOD"},405);
    if(!env.MEDIA_BUCKET)return json({error:"NOT_FOUND"},404);
    try{
      const object=await env.MEDIA_BUCKET.get(key);
      if(!object || !allowed.has(object.httpMetadata?.contentType))return json({error:"NOT_FOUND"},404);
      return new Response(request.method==="HEAD"?null:object.body,{headers:{...noStore,"Content-Type":object.httpMetadata.contentType,"Content-Length":String(object.size)}});
    }catch{return json({error:"UNAVAILABLE"},503);}
  }
  if(u.origin!==origin)return json({error:"ACCESS_REQUIRED"},403);
  let authReason="DENIED";
  if(!(await verify(request,env,undefined,reason=>{authReason=reason})))return json({error:"ACCESS_REQUIRED",check:authReason},403);
  if(!["GET","HEAD"].includes(request.method))return json({error:"METHOD"},405);
  return Response.redirect(origin+"/admin/event-manager/",302);
}
