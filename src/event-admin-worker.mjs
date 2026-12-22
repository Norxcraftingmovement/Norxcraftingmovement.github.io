import {authorized} from "./media-worker.mjs";
const origin="https://norxcraftingmovement.com";
const root="/admin/events/";
const routes=new Set([root.slice(0,-1), root, root+"export"]);
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer","Cross-Origin-Resource-Policy":"same-origin"};
const reply=(data,status=200)=>Response.json(data,{status,headers});
const columns=["reference","created_at","full_name","nickname","age","phone","emergency_name","emergency_phone","emergency_relationship","experience","media_consent","checked_in_at"];
const select="SELECT "+columns.slice(0,-1).map(x=>"r."+x).join(", ")+", c.checked_in_at FROM move_kids_roster r LEFT JOIN move_kids_checkins c ON c.reference=r.reference";
const order=" ORDER BY r.created_at DESC, r.reference DESC";
const csvCell=value=>{
  let s=String(value??"");
  // Guard against spreadsheet formula injection, including leading whitespace.
  if(/^[\s\u0000-\u001f]*[=+@-]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;
  return '"'+s.replace(/"/g,'""')+'"';
};
// [Claude] 22 Dec 2026, แมน: "เก็บเป็นไฟล์ เอาหน้าเก่าออก". This was the MOVE KIDS-only Event Manager
// (dashboard, QR, share, sign-up switch, roster, check-in). It is retired: the page sends the owner to
// /admin/event-manager/, the new events manager. Only the MOVE KIDS sign-up download stays, so the 55 names
// can still be saved as a file. No data is deleted: move_kids_registrations and move_kids_checkins stay as they are.
export const newManager=origin+"/admin/event-manager/";
export async function eventAdminFetch(request,env,verify=authorized){
  const u=new URL(request.url);
  if(!routes.has(u.pathname))return null;
  if(u.origin!==origin||!(await verify(request,env)))return reply({error:"ACCESS_REQUIRED"},403);
  if(u.pathname!==root+"export")return request.method==="GET"||request.method==="HEAD"?Response.redirect(newManager,302):reply({error:"METHOD"},405);
  if(request.method!=="GET")return reply({error:"METHOD"},405);
  if(!env.EVENTS_DB)return reply({error:"UNAVAILABLE"},503);
  try{
    const data=await env.EVENTS_DB.prepare(select+order+" LIMIT 5001").all();
    if(data.results.length>5000)return reply({error:"EXPORT_LIMIT"},413);
    const csv="\ufeff"+columns.map(csvCell).join(",")+"\r\n"+data.results.map(row=>columns.map(k=>csvCell(row[k])).join(",")).join("\r\n");
    return new Response(csv,{headers:{...headers,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="norx-move-kids-roster.csv"'}});
  }catch{return reply({error:"UNAVAILABLE"},503)}
}
