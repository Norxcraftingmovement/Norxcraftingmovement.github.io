import {FORMATS,renderPoster,exportBlob,loadStudioFonts,localPhoto} from "./renderer.mjs";
const $=id=>document.getElementById(id);
let theme="editorial",format="post",photo=null,rendered=null,serial=0,timer=0;
const dateValue=()=>{const v=$("date").value;if(!v)return "";const d=new Date(v+"T12:00:00+07:00");if(!Number.isFinite(+d))return "";return new Intl.DateTimeFormat("th-TH-u-ca-gregory",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"Asia/Bangkok"}).format(d)};
const facts=()=>({title:$("title").value,club:$("club").value,date:dateValue(),time:$("time").value?$("time").value+" น.":"",distance:$("distance").value,place:$("place").value,type:$("type").value});
function choose(kind,value){for(const b of document.querySelectorAll("[data-"+kind+"]"))b.setAttribute("aria-pressed",String(b.dataset[kind]===value))}
function redraw(){
 clearTimeout(timer);
 try{
 rendered=renderPoster(facts(),{theme,format,photo,focus:Number($("focus").value)/100,overlayColor:$("overlay-color").value});
 const canvas=$("preview");canvas.width=rendered.width;canvas.height=rendered.height;canvas.getContext("2d").drawImage(rendered,0,0);
 $("size").textContent=FORMATS[format].join(" × ");$("frame").classList.toggle("transparent",format==="overlay");$("error").hidden=true;$("download").disabled=false;
 }catch(e){rendered=null;$("error").textContent=e.message;$("error").hidden=false;$("download").disabled=true;}
}
for(const id of ["title","club","date","time","distance","place","type","focus","overlay-color"]){$(id).addEventListener("input",()=>{clearTimeout(timer);timer=setTimeout(redraw,80)})}
for(const b of document.querySelectorAll("[data-theme]")) b.onclick=()=>{theme=b.dataset.theme;choose("theme",theme);if(format==="overlay"){format="post";choose("format",format);$("overlay-controls").hidden=true;$("photo-row").hidden=false;$("photo-controls").hidden=!photo}redraw()};
for(const b of document.querySelectorAll("[data-format]"))b.onclick=()=>{format=b.dataset.format;choose("format",format);$("overlay-controls").hidden=format!=="overlay";$("photo-row").hidden=format==="overlay";$("photo-controls").hidden=format==="overlay"||!photo;redraw()};
$("photo").onchange=async()=>{const ticket=++serial;try{const img=await localPhoto($("photo").files[0]);if(ticket!==serial)return;photo=img;$("photo-controls").hidden=!photo||format==="overlay";redraw()}catch(e){if(ticket!==serial)return;$("error").textContent=e.message;$("error").hidden=false}};
$("clear-photo").onclick=()=>{++serial;photo=null;$("photo").value="";$("photo-controls").hidden=true;redraw()};
$("download").onclick=async()=>{redraw();if(!rendered)return;const blob=await exportBlob(rendered,format);const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="norx-run-"+format+".png";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)};
await loadStudioFonts();redraw();
