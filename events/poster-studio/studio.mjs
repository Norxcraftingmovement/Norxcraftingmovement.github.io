import {renderPoster,exportBlob,loadStudioFonts,localPhoto,PALETTES,TEXT_COLORS,FONTS,resolveStyle} from "./renderer.mjs";
import {PRESETS,presetUrl,presetImage,availablePresets} from "./background-presets.mjs";
const $=id=>document.getElementById(id);
let mode="create",theme="minimal",format="post",background="auto",palette="auto",textColor="auto",font="auto",photo=null,presetId="",presetFilter="all",presetReady=0,rendered=null,serial=0,timer=0;
const dateValue=()=>{const v=$("date").value;if(!v)return "";const d=new Date(v+"T12:00:00+07:00");if(!Number.isFinite(+d))return "";return new Intl.DateTimeFormat("th-TH-u-ca-gregory",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"Asia/Bangkok"}).format(d)};
const facts=()=>({title:$("title").value,club:$("club").value,date:dateValue(),time:$("time").value?$("time").value+" น.":"",distance:$("distance").value,place:$("place").value,type:$("type").value});
function choose(kind,value){for(const b of document.querySelectorAll("[data-"+kind+"]"))b.setAttribute("aria-pressed",String(b.dataset[kind]===value))}
function status(msg){$("result").hidden=!msg;$("result").textContent=msg}
function sync(){
 $("heading").textContent=mode==="create"?"เลือกแบบที่ชอบ":"แชร์นัดนี้";
 $("eyebrow").textContent=mode==="create"?"โปสเตอร์ของนัด":"สร้างภาพจากรายละเอียดนัด";
 $("create-actions").hidden=mode!=="create";$("share-actions").hidden=mode!=="share";
 $("format-row").hidden=false;
 $("photo-row").hidden=format==="overlay";$("preset-row").hidden=format==="overlay"||presetReady===0;$("clear-photo").hidden=!photo;$("crop-toggle").hidden=!photo;
 if(!photo||format==="overlay"){$("photo-controls").hidden=true;$("crop-toggle").setAttribute("aria-expanded","false")}
 $("overlay-controls").hidden=format!=="overlay"&&!photo;
 $("background-row").hidden=format==="overlay"||!!photo;$("palette-row").hidden=format==="overlay"||!!photo;
 $("text-color-label").textContent=format==="overlay"?"สีกราฟิก PNG":"สีหัวเรื่องและตัวเลข";
 $("hint").textContent=format==="overlay"?"โปร่งใสจริง · วางทับรูปของคุณ":photo?(presetId?"ภาพประกอบ AI · Home Terrain":"ใช้รูปของคุณ"):"ไม่ใส่รูปก็ได้";
}
function drawThumbs(data){for(const c of document.querySelectorAll("[data-thumb]")){try{const v=renderPoster(data,{theme:c.dataset.thumb,format,background,palette,textColor,font,photo,focus:Number($("focus").value)/100,overlayColor:$("overlay-color").value});c.width=108;c.height=135;const g=c.getContext("2d"),scale=Math.min(108/v.width,135/v.height),w=v.width*scale,h=v.height*scale;g.fillStyle=format==="overlay"?"#8c8c8c":"#dddcd5";g.fillRect(0,0,108,135);g.drawImage(v,(108-w)/2,(135-h)/2,w,h);v.width=1;v.height=1}catch{}}}
function redraw(thumbs=false){
 clearTimeout(timer);status("");
 try{const data=facts();rendered=renderPoster(data,{theme,format,photo,background,palette,textColor,font,focus:Number($("focus").value)/100,overlayColor:$("overlay-color").value});
 const canvas=$("preview");canvas.width=rendered.width;canvas.height=rendered.height;canvas.getContext("2d").drawImage(rendered,0,0);
 $("style-note").hidden=!resolveStyle({theme,format,background,palette,textColor,photo:!!photo,overlayColor:$("overlay-color").value}).adjusted;$("style-note").textContent="ปรับเป็นสีที่อ่านชัดบนพื้นหลังนี้โดยอัตโนมัติ";
 $("size").textContent=rendered.width+" × "+rendered.height;$("frame").classList.toggle("transparent",format==="overlay");$("error").hidden=true;$("event-name").textContent=data.title||"นัดวิ่งตัวอย่าง";
 for(const id of ["download","download-create","choose-poster"])$(id).disabled=false;
 if(thumbs)drawThumbs(data);
 }catch(e){rendered=null;$("error").textContent=e.message;$("error").hidden=false;for(const id of ["download","download-create","choose-poster"])$(id).disabled=true;}
}
function edit(open){$("facts").hidden=!open;$("edit-toggle").setAttribute("aria-expanded",String(open));$("edit-toggle").textContent=open?"ปิดข้อมูล":"แก้ข้อมูลตัวอย่าง"}
$("edit-toggle").onclick=()=>edit($("facts").hidden);$("finish-edit").onclick=()=>{edit(false);redraw(true);$("preview").scrollIntoView({block:"nearest"})};
for(const id of ["title","club","date","time","distance","place","type","focus"])$(id).addEventListener("input",()=>{clearTimeout(timer);timer=setTimeout(()=>redraw(id!=="focus"),100)});
for(const b of document.querySelectorAll("[data-mode]"))b.onclick=()=>{mode=b.dataset.mode;choose("mode",mode);format=mode==="create"?"post":"story";choose("format",format);edit(false);sync();redraw(true)};
for(const b of document.querySelectorAll("[data-theme]"))b.onclick=()=>{theme=b.dataset.theme;choose("theme",theme);$("theme-position").textContent=([...document.querySelectorAll("[data-theme]")].indexOf(b)+1)+"/8 · ปัดดูแบบอื่น";redraw()};
for(const b of document.querySelectorAll("[data-format]"))b.onclick=()=>{format=b.dataset.format;choose("format",format);sync();redraw(true)};
const colorNames={auto:"ตามแบบ",paper:"Paper",ink:"Ink",stone:"Stone",white:"ขาว",black:"ดำ",ember:"Ember",forest:"Forest",moss:"Moss",clay:"Clay",sand:"Sand",sky:"Sky",navy:"Navy",plum:"Plum",lemon:"Lemon",lime:"Lime",ice:"Ice"};
function buildChoices(id,values,kind,select){const group=$(id);for(const [key,value] of Object.entries(values)){const b=document.createElement("button");b.type="button";b.dataset[kind]=key;b.setAttribute("aria-pressed",String(key==="auto"));const label=kind==="font"?value:colorNames[key];b.setAttribute("aria-label",label);
 if(kind==="font"){const sample=document.createElement("span");sample.textContent="Aa 15";sample.className="font-sample font-"+key;b.append(sample)}else{const sw=document.createElement("i");sw.className="swatch"+(value?"":" auto");if(value)sw.style.backgroundColor=value;b.append(sw)}
 const t=document.createElement("span");t.textContent=label;b.append(t);b.onclick=()=>{select(key);choose(kind,key);redraw(true)};group.append(b)}}
buildChoices("palette-choices",PALETTES,"palette",v=>palette=v);
buildChoices("text-choices",TEXT_COLORS,"text",v=>textColor=v);
buildChoices("font-choices",FONTS,"font",v=>font=v);
for(const b of document.querySelectorAll("[data-bg]"))b.onclick=()=>{background=b.dataset.bg;choose("bg",background);redraw(true)};
for(const b of document.querySelectorAll("[data-color]"))b.onclick=()=>{$("overlay-color").value=b.dataset.color;if(format==="overlay"){textColor="auto";choose("text","auto")}choose("color",b.dataset.color);redraw(true)};
// Generated background assets are isolated to the candidate. Present only available
// thumbnails; selecting one loads the full local image, never submits event data.
function filterPresets(){for(const b of document.querySelectorAll("[data-preset]"))b.hidden=b.dataset.ready!=="true"||(presetFilter!=="all"&&b.dataset.category!==presetFilter);choose("preset-filter",presetFilter)}
for(const b of document.querySelectorAll("[data-preset-filter]"))b.onclick=()=>{presetFilter=b.dataset.presetFilter;filterPresets()};
async function buildPresets(){for(const [id,name,category] of await availablePresets()){const b=document.createElement("button");b.type="button";b.dataset.preset=id;b.dataset.category=category;b.setAttribute("aria-pressed","false");b.setAttribute("aria-label",name);b.hidden=true;
 const img=new Image();img.alt="";img.width=128;img.height=160;img.decoding="async";const label=document.createElement("span");label.textContent=name;b.append(img,label);$("preset-choices").append(b);
 img.onload=()=>{b.dataset.ready="true";presetReady++;filterPresets();sync()};img.onerror=()=>b.remove();
 b.onclick=async()=>{const ticket=++serial;try{const full=await presetImage(id);if(ticket!==serial)return;photo=full;presetId=id;choose("preset",id);$("photo").value="";$("focus").value=50;sync();redraw(true)}catch(e){if(ticket!==serial)return;$("error").textContent="เปิดภาพพื้นหลังนี้ไม่ได้ ลองใหม่อีกครั้ง";$("error").hidden=false}};
 img.src=presetUrl(id,true);
}}
buildPresets();
$("photo").onchange=async()=>{const ticket=++serial;try{const img=await localPhoto($("photo").files[0]);if(ticket!==serial)return;photo=img;presetId="";choose("preset","");$("focus").value=50;sync();redraw(true)}catch(e){if(ticket!==serial)return;$("error").textContent=e.message;$("error").hidden=false}};
$("clear-photo").onclick=()=>{++serial;photo=null;presetId="";choose("preset","");$("photo").value="";sync();redraw(true)};
$("crop-toggle").onclick=()=>{$("photo-controls").hidden=!$("photo-controls").hidden;$("crop-toggle").setAttribute("aria-expanded",String(!$("photo-controls").hidden))};
async function save(){redraw();if(!rendered)return;try{const blob=await exportBlob(rendered,format);const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="norx-run-"+format+".png";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);status("สร้างไฟล์ PNG แล้ว")}catch(e){status("ยังบันทึกไม่ได้ ลองอีกครั้ง")}}
$("download").onclick=save;$("download-create").onclick=save;
$("choose-poster").onclick=()=>{if(rendered)status("เลือกเทมเพลตแล้ว · บันทึกรูปไปแชร์ได้ทันที ส่วนการแนบฟอร์มและส่งนัดยังเป็นตัวทดลอง")};
await loadStudioFonts();sync();redraw(true);
