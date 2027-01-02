// [Luna] Standalone candidate renderer. No network writes; accepts public run facts only.
export const FORMATS = Object.freeze({post:[1080,1350],story:[1080,1920],overlay:[1080,null]});
export const THEMES = Object.freeze({
 minimal:{name:"Minimal",heading:"sans"},
 editorial:{name:"Editorial",heading:"serif"},
 grid:{name:"Data Grid",heading:"sans"},
 date:{name:"Date First",heading:"condensed"},
 notes:{name:"Field Notes",heading:"mono"},
 split:{name:"Split",heading:"sans"},
 frame:{name:"Frame",heading:"serif"},
 stamp:{name:"Run Stamp",heading:"condensed"}
});
const THAI='"NORX Studio Thai",sans-serif';
const SERIF='Georgia,"NORX Studio Thai",serif';
const MONO='"NORX Studio Mono","NORX Studio Thai",monospace';
const CONDENSED='"NORX Studio Condensed","NORX Studio Thai",sans-serif';
const BOLD='"NORX Studio Bold","NORX Studio Thai",sans-serif';
const clean=(x,n)=>String(x??"").trim().replace(/\s+/g," ").slice(0,n);
const clamp=(x,a,b)=>Math.min(b,Math.max(a,Number.isFinite(+x)?+x:a));
export function publicFacts(d={}) {
 return {title:clean(d.title,120),club:clean(d.club,80),date:clean(d.date,90),time:clean(d.time,40),distance:clean(d.distance,24),place:clean(d.place,160),type:clean(d.type,24)};
}
let fonts;
export async function loadStudioFonts(){
 if(!fonts) fonts=Promise.all([["NORX Studio Thai","NotoSansThai-Regular.woff2","400"],["NORX Studio Thai","NotoSansThai-Bold.woff2","700"],["NORX Studio Bold","Arimo-Bold-latin.woff2","700"],["NORX Studio Mono","Cousine-Bold-latin.woff2","700"],["NORX Studio Condensed","Anton-latin.woff2","400"]].map(async ([name,file,weight])=>{try{const f=new FontFace(name,"url(/assets/fonts/"+file+")",{weight});document.fonts.add(await f.load());}catch{}}));
 await fonts;
}
function parts(t,granularity){return typeof Intl.Segmenter==="function"?Array.from(new Intl.Segmenter("th",{granularity}).segment(t),s=>s.segment):granularity==="word"?t.split(/(\s+)/):Array.from(t);}
function wrap(t,max,measure){const lines=[];let line="";const push=()=>{if(line.trim())lines.push(line.trim());line=""};for(const token of parts(t,"word")){if(measure((line+token).trim())<=max){line+=token;continue}push();if(measure(token.trim())<=max){line=token.trimStart();continue}for(const g of parts(token,"grapheme")){if(line&&measure(line+g)>max)push();line+=g}}push();return lines;}
function lay(ctx,t,{maxW,maxH,start=70,min=24,weight=700,family=THAI,lead=1.32}){
 for(let size=start;size>=min;size-=2){ctx.font=weight+" "+size+"px "+family;const lines=wrap(t,maxW,s=>ctx.measureText(s).width);if(lines.length*size*lead<=maxH)return {lines,size,weight,family,lead,height:lines.length*size*lead};}
 throw Error("ข้อความยาวเกินพื้นที่ กรุณาย่อข้อความ");
}
function draw(ctx,block,x,y,color){ctx.font=block.weight+" "+block.size+"px "+block.family;ctx.fillStyle=color;ctx.textBaseline="top";ctx.textAlign="left";for(const s of block.lines){ctx.fillText(s,x,y);y+=block.size*block.lead}return y}
function short(ctx,s,x,y,size,color,weight=700,family=THAI){ctx.font=weight+" "+size+"px "+family;ctx.fillStyle=color;ctx.textBaseline="top";ctx.textAlign="left";ctx.fillText(s,x,y)}
function rule(ctx,x,y,w,color,thickness=3){ctx.fillStyle=color;ctx.fillRect(x,y,w,thickness)}
// Full-photo canvas preserves the photo as the hero. The sticker itself has no
// fill, gradients, shadows or background. A compact content height is computed.
function fitPhoto(ctx,img,w,h,focus=.5){
 const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;if(!iw||!ih)return;
 const scale=Math.max(w/iw,h/ih),dw=iw*scale,dh=ih*scale;
 ctx.drawImage(img,(w-dw)/2,(h-dh)*clamp(focus,0,1),dw,dh);
}
function newCanvas(w,h){const c=document.createElement("canvas");c.width=w;c.height=h;return c}
// Five original monochrome compositions, all use only the shared public facts.
function variantSticker(d,theme,color,onPhoto){
 const compact=theme==="stamp"||theme==="split",W=compact?(theme==="stamp"?820:760):1080;
 const pad=theme==="stamp"?64:56,w=W-pad*2,c=newCanvas(W,2000),g=c.getContext("2d");
 let y=pad;
 const club=d.club||"ชื่อคลับหรือคนชวน",title=d.title||"ชื่อนัดวิ่ง",type=d.type||"COMMUNITY RUN";
 const date=d.date,time=d.time,km=d.distance?d.distance+" KM":"",place=d.place;
 const para=(t,opts={})=>{if(!t)return;const {center=false,gap=8,...rest}=opts;const b=lay(g,t,{maxW:w,maxH:220,start:43,min:24,...rest});if(center){g.font=b.weight+" "+b.size+"px "+b.family;g.fillStyle=color;g.textBaseline="top";g.textAlign="center";for(const l of b.lines){g.fillText(l,W/2,y);y+=b.size*b.lead}}else y=draw(g,b,pad,y,color);y+=gap;};
 const line=(th=2,gap=25)=>{rule(g,pad,y,w,color,th);y+=gap};
 const pair=(label,val,{family=THAI,size=43}={})=>{if(!val)return;const col=210;const b=lay(g,val,{maxW:w-col-16,maxH:200,start:size,min:24,weight:700,family});const l=lay(g,label,{maxW:col,maxH:65,start:26,min:20,weight:400});draw(g,l,pad,y,color);draw(g,b,pad+col+16,y,color);y+=Math.max(l.height,b.height)+18;line(1,19)};
 const finish=(border=false)=>{const H=Math.ceil(y+pad);if(H>2000)throw Error("ข้อความยาวเกินพื้นที่ กรุณาย่อข้อความ");if(border){const i=22,t=3;g.fillStyle=color;g.fillRect(i,i,W-i*2,t);g.fillRect(i,H-i-t,W-i*2,t);g.fillRect(i,i,t,H-i*2);g.fillRect(W-i-t,i,t,H-i*2)}const out=newCanvas(W,H);out.getContext("2d").drawImage(c,0,0);return out};
 const clubLine=(center=false)=>{para(club,{center,start:38,min:24,maxH:112,gap:7});para(type,{center,start:25,min:22,maxH:42,family:BOLD,gap:32})};
 const credit=(center=false)=>para("NORX / RUNNING TOGETHER",{center,start:24,min:20,maxH:40,family:BOLD,gap:2});
 if(theme==="date"){
   clubLine();const found=date.match(/^(.*?)(\d{1,2})\s+(.+)$/);
   if(found){para(found[2],{start:185,min:90,maxH:220,lead:1.04,weight:400,family:CONDENSED,gap:4});para([found[1].trim().replace(/ที่$/,""),found[3]].filter(Boolean).join(" · "),{start:49,min:26,maxH:100,gap:26})}
   else if(date)para(date,{start:83,min:31,maxH:200,gap:26});
   line(3,27);para(title,{start:90,min:34,maxH:310,family:BOLD,lead:1.18,gap:31});
   para([time,km].filter(Boolean).join("   ·   "),{start:62,min:30,maxH:140,family:MONO,gap:12});para(place,{start:35,min:24,maxH:180,weight:400,gap:32});credit();return finish();
 }
 if(theme==="notes"){
   para("RUN / FIELD NOTES",{start:31,min:24,maxH:44,family:MONO,gap:25});line(5,22);clubLine();
   para(title,{start:79,min:34,maxH:290,family:BOLD,gap:28});line(3,20);
   pair("วันที่",date);pair("เวลาเริ่ม",time,{family:MONO,size:56});pair("ระยะ",km,{family:MONO,size:56});pair("จุดนัดพบ",place,{size:35});
   credit();return finish();
 }
 if(theme==="split"){
   clubLine();para(title,{start:92,min:32,maxH:350,family:BOLD,lead:1.18,gap:27});line(5,29);
   if(km)para(km,{start:124,min:44,maxH:170,family:CONDENSED,weight:400,gap:13});
   if(time)para("เริ่ม "+time,{start:52,min:30,maxH:110,gap:16});para(date,{start:39,min:24,maxH:130,gap:10});
   para(place,{start:33,min:24,maxH:210,weight:400,gap:31});credit();return finish();
 }
 if(theme==="frame"){
   clubLine(true);para(title,{center:true,start:103,min:35,maxH:320,family:SERIF,weight:400,lead:1.2,gap:32});
   if(km||time)para([km,time].filter(Boolean).join("  /  "),{center:true,start:63,min:30,maxH:155,family:BOLD,gap:21});
   para(date,{center:true,start:42,min:25,maxH:130,gap:10});para(place,{center:true,start:35,min:24,maxH:180,weight:400,gap:35});credit(true);return finish(!onPhoto);
 }
 // Compact badge: no fake map or distance. Solid frame is line art only.
 clubLine(true);line(3,22);
 if(km)para(km,{center:true,start:142,min:48,maxH:175,family:CONDENSED,weight:400,gap:10});
 para(title,{center:true,start:66,min:30,maxH:280,family:BOLD,lead:1.18,gap:25});line(3,22);
 para([date,time].filter(Boolean).join(" · "),{center:true,start:37,min:24,maxH:170,gap:8});
 para(place,{center:true,start:30,min:24,maxH:210,weight:400,gap:25});credit(true);return finish(true);
}
function makeSticker(d,theme,color){
 const canvas=newCanvas(1080,1500),ctx=canvas.getContext("2d"),pad=56,w=1080-2*pad;
 const serif=theme==="editorial",grid=theme==="grid",minimal=theme==="minimal";
 let y=pad;
 const place=(t,options={})=>lay(ctx,t,{maxW:w,maxH:150,start:42,min:24,...options});
 const line=()=>{rule(ctx,pad,y,w,color,3);y+=29};
 const put=(t,options,offset=0)=>{if(!t)return;const block=place(t,options);y=draw(ctx,block,pad+offset,y,color)};
 const club=d.club||"ชื่อคลับหรือคนชวน",title=d.title||"ชื่อนัดวิ่ง",type=d.type||"COMMUNITY RUN";
 const date=d.date,time=d.time,dist=d.distance,location=d.place;
 if(minimal){
   // Centered sticker: distance is the hero, other facts form a short invitation.
   const centered=(t,opts={})=>{if(!t)return;const b=place(t,opts);ctx.font=b.weight+" "+b.size+"px "+b.family;ctx.fillStyle=color;ctx.textAlign="center";ctx.textBaseline="top";for(const l of b.lines){ctx.fillText(l,540,y);y+=b.size*b.lead}};
   centered(club,{start:42,min:24,maxH:110,weight:700});y+=6;
   centered(type,{start:26,min:20,maxH:36,family:BOLD});y+=44;
   if(dist){centered(dist+" KM",{start:162,min:56,maxH:180,family:BOLD,lead:1.06});y+=20}
   centered(title,{start:dist?82:112,min:34,maxH:300,family:BOLD,lead:1.18});y+=32;
   if(date||time){centered([date,time].filter(Boolean).join(" · "),{start:42,min:24,maxH:140,weight:700});y+=10}
   if(location){centered(location,{start:34,min:24,maxH:160,weight:400});y+=18}
   // A restrained brand line, no decorative map or invented metric.
   centered("NORX / RUNNING TOGETHER",{start:25,min:20,maxH:44,family:BOLD});y+=32;
   const cropped=newCanvas(1080,Math.ceil(y+pad));cropped.getContext("2d").drawImage(canvas,0,0);return cropped;
 }
 // Keep the source club prominent and NORX secondary.
 if(editorialRule(theme)){rule(ctx,pad,y,w,color,3);y+=26}
 put(club,{start:43,min:26,maxH:112,weight:700});y+=10;
 put(type,{start:28,min:24,maxH:40,weight:700,family:BOLD});y+=grid?38:48;
 const titleBlock=place(title,{start:serif?120:minimal?106:92,min:36,maxH:320,weight:serif?400:700,family:serif?SERIF:BOLD,lead:1.18});
 y=draw(ctx,titleBlock,pad,y,color)+35;
 if(grid)line();
 // Parallel metrics make a time and distance understandable at a glance.
 const metrics=[dist&&["ระยะ",dist+" KM"],time&&["เวลาเริ่ม",time.replace(/\s*น\.$/,"")]].filter(Boolean);
 if(metrics.length){
   const columns=metrics.length, gap=40, colW=(w-gap*(columns-1))/columns;
   let rowH=0;
   for(let i=0;i<columns;i++){
     const x=pad+i*(colW+gap);
     const label=lay(ctx,metrics[i][0],{maxW:colW,maxH:44,start:30,min:24,weight:400});
     const value=lay(ctx,metrics[i][1],{maxW:colW,maxH:130,start:grid?106:serif?(i===0?108:76):100,min:44,weight:700,family:BOLD,lead:1.08});
     let yy=draw(ctx,label,x,y,color)+6;yy=draw(ctx,value,x,yy,color);
     rowH=Math.max(rowH,yy-y);
     if(grid&&i>0){ctx.fillStyle=color;ctx.fillRect(x-gap/2,y,2,Math.max(100,yy-y))}
   }
   y+=rowH+33;
 }
 if(!grid)line();
 else {rule(ctx,pad,y,w,color,3);y+=26}
 if(date){const b=place(date,{start:grid?44:48,min:26,maxH:115,weight:700});y=draw(ctx,b,pad,y,color)+10}
 if(location){const b=place(location,{start:36,min:24,maxH:160,weight:400});y=draw(ctx,b,pad,y,color)+25}
 if(!date&&!location)y+=12;
 if(serif||grid){rule(ctx,pad,y,w,color,2);y+=24}
 short(ctx,"NORX / RUNNING TOGETHER",pad,y,25,color,700,BOLD);y+=36;
 // Crop the sticker to the measured stack, not an entire story-sized canvas.
 const cropped=newCanvas(1080,Math.ceil(y+pad));cropped.getContext("2d").drawImage(canvas,0,0);return cropped;
}
function editorialRule(theme){return theme==="editorial"}
export function renderPoster(input,{theme="minimal",format="post",photo=null,focus=.5,overlayColor="white"}={}){
 const d=publicFacts(input);theme=THEMES[theme]?theme:"minimal";
 const useWhite=overlayColor!=="black",color=(format==="overlay"||photo)?(useWhite?"#FFFFFF":"#111111"):"#111111";
 const sticker=["date","notes","split","frame","stamp"].includes(theme)?variantSticker(d,theme,color,!!photo&&format!=="overlay"):makeSticker(d,theme,color);
 if(format==="overlay")return sticker;
 const [W,H]=FORMATS[format]||FORMATS.post,canvas=newCanvas(W,H),ctx=canvas.getContext("2d");
 ctx.fillStyle="#FFFFFF";ctx.fillRect(0,0,W,H);
 if(photo)fitPhoto(ctx,photo,W,H,focus);
 // Use the same design in every ratio; preserve safe top/bottom areas and
 // scale the content rather than overlapping when facts are unusually long.
 const story=format==="story",safeTop=story?155:54,safeBottom=story?245:54;
 const maxH=H-safeTop-safeBottom,scale=Math.min(.94,maxH/sticker.height);
 const sw=sticker.width*scale,sh=sticker.height*scale,x=theme==="split"?48:(W-sw)/2;
 let y=photo?H-safeBottom-sh:(H-sh)/2;
 if(photo){
   const g=ctx.createLinearGradient(0,Math.max(0,y-180),0,H);
   g.addColorStop(0,useWhite?"rgba(0,0,0,0)":"rgba(255,255,255,0)");
   g.addColorStop(.26,useWhite?"rgba(0,0,0,.28)":"rgba(255,255,255,.36)");
   g.addColorStop(1,useWhite?"rgba(0,0,0,.64)":"rgba(255,255,255,.75)");
   ctx.fillStyle=g;ctx.fillRect(0,Math.max(0,y-180),W,H-Math.max(0,y-180));
 }
 ctx.drawImage(sticker,x,y,sw,sh);
 if(theme==="frame"&&photo){const inset=52,t=3;ctx.fillStyle=color;ctx.fillRect(inset,safeTop,W-inset*2,t);ctx.fillRect(inset,H-safeBottom-t,W-inset*2,t);ctx.fillRect(inset,safeTop,t,H-safeBottom-safeTop);ctx.fillRect(W-inset-t,safeTop,t,H-safeBottom-safeTop)}
 return canvas;
}
export function exportBlob(canvas,format){return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("สร้างไฟล์ไม่ได้")),"image/png"))}
export async function localPhoto(file){
 if(!file)return null;
 if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>20*1024*1024)throw Error("เลือกรูป JPG, PNG หรือ WebP ไม่เกิน 20 MB");
 const url=URL.createObjectURL(file);try{const image=new Image();image.src=url;await image.decode();if(!image.naturalWidth||!image.naturalHeight)throw Error("อ่านรูปไม่ได้");return image;}finally{URL.revokeObjectURL(url)}
}
