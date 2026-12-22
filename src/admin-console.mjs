export const consolePath = "/admin/events/console";
const origin = "https://norxcraftingmovement.com";
const baseHeaders={"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Cross-Origin-Resource-Policy":"same-origin"};

// The public entry is only a redirect, with no private data. The destination
// is covered by the existing Access-protected /admin/events* route.
export function adminEntry(request) {
  const url=new URL(request.url);
  if(!["/admin","/admin/"].includes(url.pathname))return null;
  if(url.origin!==origin)return Response.json({error:"NOT_FOUND"},{status:404,headers:baseHeaders});
  if(!["GET","HEAD"].includes(request.method))return Response.json({error:"METHOD"},{status:405,headers:baseHeaders});
  return new Response(null,{status:302,headers:{...baseHeaders,Location:origin+"/admin/event-manager/"}});
}

// [Claude] 22 Dec 2026, แมน: "เก็บเป็นไฟล์ เอาหน้าเก่าออก". The old MOVE KIDS console is retired and sends
// the owner to /admin/event-manager/ (its Google Apps Script link is gone with it).
export async function adminConsole(env,method) {
  if(!["GET","HEAD"].includes(method))return Response.json({error:"METHOD"},{status:405,headers:baseHeaders});
  return new Response(null,{status:302,headers:{...baseHeaders,Location:origin+"/admin/event-manager/"}});
}
