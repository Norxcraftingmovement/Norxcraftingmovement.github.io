import {renderPoster,exportBlob,loadStudioFonts,localPhoto} from "./renderer.mjs";
const $=id=>document.getElementById(id);
let mode="create",theme="minimal",format="post",photo=null,rendered=null,serial=0,timer=0;
const dateValue=()=>{const v=$("date").value;if(!v)return "";const d=new Date(v+"T12:00:00+07:00");if(!Number.isFinite(+d))return "";return new Intl.DateTimeFormat("th-TH-u-ca-gregory",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"Asia/Bangkok"}).format(d)};
const facts=()=>({title:$("title").value,club:$("club").value,date:dateValue(),time:$("time").value?$("time").value+" น.":"",distance:$("distance").value,place:$("place").value,type:$("type").value});
function choose(kind,value){for(const b of document.querySelectorAll("[data-"+kind+"]"))b.setAttribute("aria-pressed",String(b.dataset[kind]===value))}
function status(msg){$("result").hidden=!msg;$("result").textContent=msg}
function sync(){
 $("heading").textContent=mode==="create"?"เลือกแบบที่ชอบ":"แชร์นัดนี้";
 $("eyebrow").textContent=mode==="create"?"โปสเตอร์ของนัด":"สร้างภาพจากรายละเอียดนัด";
 $("create-actions").hidden=mode!=="create";$("share-actions").hidden=mode!=="share";
 $("format-row").hidden=false;
 $("photo-row").hidden=format==="overlay";$("clear-photo").hidden=!photo;$("crop-toggle").hidden=!photo;
 if(!photo||format==="overlay"){$("photo-controls").hidden=true;$("crop-toggle").setAttribute("aria-expanded","false")}
 $("overlay-controls").hidden=format!=="overlay"&&!photo;
 $("hint").textContent=format==="overlay"?"โปร่งใสจริง · วางทับรูปของคุณ":photo?"ใช้รูปของคุณ":"ไม่ใส่รูปก็ได้";
}
function drawThumbs(data){for(const c of document.querySelectorAll("[data-thumb]")){try{const v=renderPoster(data,{theme:c.dataset.thumb,format:"post"});c.width=108;c.height=135;c.getContext("2d").drawImage(v,0,0,108,135);v.width=1;v.height=1}catch{}}}
function redraw(thumbs=false){
 clearTimeout(timer);status("");
 try{const data=facts();rendered=renderPoster(data,{theme,format,photo,focus:Number($("focus").value)/100,overlayColor:$("overlay-color").value});
 const canvas=$("preview");canvas.width=rendered.width;canvas.height=rendered.height;canvas.getContext("2d").drawImage(rendered,0,0);
 $("size").textContent=rendered.width+" × "+rendered.height;$("frame").classList.toggle("transparent",format==="overlay");$("error").hidden=true;$("event-name").textContent=data.title||"นัดวิ่งตัวอย่าง";
 for(const id of ["download","download-create","choose-poster"])$(id).disabled=false;
 if(thumbs)drawThumbs(data);
 }catch(e){rendered=null;$("error").textContent=e.message;$("error").hidden=false;for(const id of ["download","download-create","choose-poster"])$(id).disabled=true;}
}
function edit(open){$("facts").hidden=!open;$("edit-toggle").setAttribute("aria-expanded",String(open));$("edit-toggle").textContent=open?"ปิดข้อมูล":"แก้ข้อมูลตัวอย่าง"}
$("edit-toggle").onclick=()=>edit($("facts").hidden);$("finish-edit").onclick=()=>{edit(false);redraw(true);$("preview").scrollIntoView({block:"nearest"})};
for(const id of ["title","club","date","time","distance","place","type","focus"])$(id).addEventListener("input",()=>{clearTimeout(timer);timer=setTimeout(()=>redraw(id!=="focus"),100)});
for(const b of document.querySelectorAll("[data-mode]"))b.onclick=()=>{mode=b.dataset.mode;choose("mode",mode);format=mode==="create"?"post":"story";choose("format",format);edit(false);sync();redraw()};
for(const b of document.querySelectorAll("[data-theme]"))b.onclick=()=>{theme=b.dataset.theme;choose("theme",theme);$("theme-position").textContent=([...document.querySelectorAll("[data-theme]")].indexOf(b)+1)+"/8 · ปัดดูแบบอื่น";redraw()};
for(const b of document.querySelectorAll("[data-format]"))b.onclick=()=>{format=b.dataset.format;choose("format",format);sync();redraw()};
for(const b of document.querySelectorAll("[data-color]"))b.onclick=()=>{$("overlay-color").value=b.dataset.color;choose("color",b.dataset.color);redraw()};
$("photo").onchange=async()=>{const ticket=++serial;try{const img=await localPhoto($("photo").files[0]);if(ticket!==serial)return;photo=img;sync();redraw()}catch(e){if(ticket!==serial)return;$("error").textContent=e.message;$("error").hidden=false}};
$("clear-photo").onclick=()=>{++serial;photo=null;$("photo").value="";sync();redraw()};
$("crop-toggle").onclick=()=>{$("photo-controls").hidden=!$("photo-controls").hidden;$("crop-toggle").setAttribute("aria-expanded",String(!$("photo-controls").hidden))};
async function save(){redraw();if(!rendered)return;try{const blob=await exportBlob(rendered,format);const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="norx-run-"+format+".png";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);status("สร้างไฟล์ PNG แล้ว")}catch(e){status("ยังบันทึกไม่ได้ ลองอีกครั้ง")}}
$("download").onclick=save;$("download-create").onclick=save;
$("choose-poster").onclick=()=>{if(rendered)status("เลือกเทมเพลตแล้ว · บันทึกรูปไปแชร์ได้ทันที ส่วนการแนบฟอร์มและส่งนัดยังเป็นตัวทดลอง")};
await loadStudioFonts();sync();redraw(true);
