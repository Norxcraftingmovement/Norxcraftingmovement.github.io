// [Luna] Standalone candidate renderer. No network writes; accepts public run facts only.
export const FORMATS = Object.freeze({post:[1080,1350],story:[1080,1920],overlay:[1080,null]});
export const THEMES = Object.freeze({
 minimal:{name:"Motion",heading:"condensed"},
 editorial:{name:"Editorial",heading:"serif"},
 grid:{name:"Grid Control",heading:"sans"},
 date:{name:"Date Hero",heading:"condensed"},
 notes:{name:"Field Notes",heading:"mono"},
 split:{name:"Side Type",heading:"condensed"},
 frame:{name:"Terrain",heading:"sans"},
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
// Original code-drawn art, not a photograph or map. No external requests.
export const BACKGROUNDS=Object.freeze({
 auto:"ตามแบบ",paper:"กระดาษ",ink:"หมึกดำ",terrain:"ลายภูมิประเทศ",motion:"เส้นเคลื่อนไหว",grid:"เส้นกริด"
});
const BASE={
 minimal:["#171b1b","#f8f5ed","motion"],editorial:["#ebe7dd","#151615","paper"],
 grid:["#171918","#f4f2e9","grid"],date:["#e8e5dc","#151615","paper"],
 notes:["#e4e0d5","#20231f","grid"],split:["#242821","#f3f0e8","motion"],
 frame:["#e8e3d5","#222722","terrain"],stamp:["#1a1d1a","#f4efe2","paper"]
};
function art(ctx,W,H,kind,fg){
 ctx.save();ctx.strokeStyle=fg;ctx.fillStyle=fg;ctx.lineWidth=1.4;
 if(kind==="terrain"){
   // Stylized contour-like pattern. Not a route or geographical data.
   ctx.globalAlpha=.16;
   for(let k=0;k<26;k++){ctx.beginPath();for(let i=0;i<=160;i++){const a=i/160*2*Math.PI,r=90+k*23+28*Math.sin(a*3+k*.075)+30*Math.cos(a*5-k*.14);const x=W*.69+Math.cos(a)*r*1.65,y=H*.48+Math.sin(a)*r*1.3;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)}ctx.stroke()}
 }else if(kind==="motion"){
   ctx.globalAlpha=.14;for(let i=-7;i<20;i++){ctx.beginPath();ctx.moveTo(i*125,H*.92);ctx.lineTo(i*125+W*.74,0);ctx.stroke()}
   ctx.globalAlpha=.065;for(let i=0;i<6;i++){ctx.beginPath();ctx.moveTo(i*260-500,H);ctx.lineTo(i*260+380,0);ctx.lineWidth=48;ctx.stroke()}
 }else if(kind==="grid"){
   ctx.globalAlpha=.13;for(let x=54;x<W;x+=162){ctx.beginPath();ctx.moveTo(x,46);ctx.lineTo(x,H-46);ctx.stroke()}for(let y=46;y<H;y+=162){rule(ctx,54,y,W-108,fg,1)}
 }else{
   ctx.globalAlpha=.06;for(let i=0;i<75;i++){const x=(i*419+127)%W,y=(i*283+17)%H;ctx.fillRect(x,y,2,2)}
 }
 ctx.restore()
}
function technical(ctx,W,top,bottom,fg){
 ctx.save();ctx.globalAlpha=.5;ctx.strokeStyle=fg;ctx.lineWidth=1.4;
 for(const x of [56,W/2,W-56]){ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x,bottom);ctx.stroke()}
 for(const y of [top,(top+bottom)/2,bottom])rule(ctx,56,y,W-112,fg,1);
 for(const x of [56,W/2,W-56])for(const y of [top,(top+bottom)/2,bottom]){rule(ctx,x-7,y,14,fg,2);ctx.fillStyle=fg;ctx.fillRect(x,y-7,2,14)}
 ctx.restore()
}
function fullPoster(d,{theme,format,photo,focus,overlayColor,background}){
 const [W,H]=FORMATS[format]||FORMATS.post,c=newCanvas(W,H),g=c.getContext("2d");
 const [base,ink,kind]=BASE[theme],themeBG=BACKGROUNDS[background]?background:"auto";
 const bg=themeBG==="ink"?"#181b19":themeBG==="paper"?"#f7f5ee":themeBG==="terrain"?"#e8e3d5":themeBG==="motion"?"#212522":themeBG==="grid"?"#202522":base;
 const fg=photo?(overlayColor==="black"?"#111111":"#ffffff"):themeBG==="auto"?ink:(["ink","motion","grid"].includes(themeBG)?"#f6f2e9":"#171917");
 const pattern=themeBG==="auto"?kind:themeBG;
 g.fillStyle=bg;g.fillRect(0,0,W,H);
 if(photo){fitPhoto(g,photo,W,H,focus);const dark=overlayColor!=="black";g.fillStyle=dark?"rgba(0,0,0,.36)":"rgba(255,255,255,.50)";g.fillRect(0,0,W,H);
  const fade=g.createLinearGradient(0,H*.36,0,H);fade.addColorStop(0,dark?"rgba(0,0,0,0)":"rgba(255,255,255,0)");fade.addColorStop(1,dark?"rgba(0,0,0,.65)":"rgba(255,255,255,.72)");g.fillStyle=fade;g.fillRect(0,H*.36,W,H*.64);
 }else art(g,W,H,pattern,fg);
 const story=format==="story",top=story?160:58,bottom=H-(story?240:58),P=64,R=W-P,A=R-P,span=bottom-top,at=f=>top+span*f;
 const title=d.title||"ชื่อนัดวิ่ง",club=d.club||"ชื่อคลับหรือคนชวน",type=d.type||"COMMUNITY RUN";
 const km=d.distance?d.distance+" KM":"",time=d.time,date=d.date,place=d.place;
 const txt=(s,x,y,w,h,size,opts={})=>{
  if(!s)return y;
  const {align="left",valign="top",family=BOLD,weight=700,lead=1.12,min=24,...rest}=opts;
  const b=lay(g,s,{maxW:w,maxH:h,start:size,min,family,weight,lead,...rest});
  let yy=y+(valign==="bottom"?h-b.height:valign==="middle"?(h-b.height)/2:0);
  g.font=b.weight+" "+b.size+"px "+b.family;g.fillStyle=fg;g.textBaseline="top";g.textAlign=align;
  const xx=align==="center"?x+w/2:align==="right"?x+w:x;
  for(const line of b.lines){g.fillText(line,xx,yy);yy+=b.size*b.lead}g.textAlign="left";return yy;
 };
 const line=(y,x=P,w=A,t=2)=>rule(g,x,y,w,fg,t);
 const mono={family:MONO,weight:700}, condensed={family:CONDENSED,weight:400,lead:1.03}, centered={align:"center"};
 const header=(align="left")=>{txt(club,P,top,A*.68,span*.065,45,{valign:"middle"});txt(type,R-A*.30,top,A*.30,span*.065,28,{align:"right",valign:"middle",...mono});line(at(.075))};
 const foot=(y=at(.79),center=false,showTime=true)=>{
  const gap=18,footerH=bottom-y-45,half=(A-gap)/2,al=center?centered:{};
  line(y-15);txt(date,P,y,showTime?half:A,footerH*.39,44,{...al,family:THAI});if(showTime)txt(time,P+half+gap,y,half,footerH*.39,52,{align:center?"center":"right",...mono});
  txt(place,P,y+footerH*.42,A,footerH*.55,41,{...al,family:THAI,weight:400,lead:1.17});
  line(bottom-38);txt("NORX / RUNNING TOGETHER",P,bottom-27,A,29,27,{...al,...mono,lead:1});
 };
 const metric=(x,y,w,h,size=142,opts={})=>{while(size>26){g.font="400 "+size+"px "+CONDENSED;if(g.measureText(km).width<=w&&size*1.03<=h)break;size-=2}return txt(km,x,y,w,h,size,{...condensed,valign:"middle",...opts})};
 const hero=(x,y,w,h,size=166,opts={})=>txt(title,x,y,w,h,size,{family:BOLD,lead:1.03,valign:"middle",...opts});
 header();
 switch(theme){
 case "minimal": // Dynamic sports poster: off-axis linework, gigantic distance, left headline.
   hero(P,at(.12),A,span*.24,160,{...condensed});
   metric(P,at(.37),A,span*.31,310);line(at(.70),P,A,6);
   txt(type,P,at(.715),A,span*.044,31,mono);foot(at(.80));break;
 case "editorial": // Editorial cover: title takes the page; small facts anchor lower edge.
   hero(P,at(.11),A,span*.46,200,{family:BOLD,lead:.97});
   line(at(.59),P,A,2);metric(R-A*.57,at(.61),A*.57,span*.15,150,{align:"right"});txt(type,P,at(.655),A*.37,span*.08,35,mono);
   foot(at(.80));break;
 case "grid": // Technical graphic; actual data only, no fabricated coordinates.
   technical(g,W,at(.10),at(.77),fg);
   txt("RUN / FIELD DATA",P+18,at(.12),A-36,span*.05,27,mono);
   hero(P+18,at(.20),A-36,span*.23,130,{...centered});
   metric(P+18,at(.46),A*.53-36,span*.24,180);
   txt(time,P+A*.55,at(.51),A*.43-16,span*.12,82,{...mono,align:"right",valign:"middle"});
   foot(at(.80),false,false);break;
 case "date": { // Calendar-poster date hierarchy.
   const day=date.match(/\b(\d{1,2})\s/),big=day?day[1].padStart(2,"0"):date;
   const months=["มกราคม","กุมภาพันธ์","มีนาคม","เมษายน","พฤษภาคม","มิถุนายน","กรกฎาคม","สิงหาคม","กันยายน","ตุลาคม","พฤศจิกายน","ธันวาคม"];const month=months.findIndex(m=>date.includes(m));const year=date.match(/\b(\d{4})\b/);
   txt(big,P,at(.10),day&&month>=0?A*.65:A,span*.31,345,{...condensed,valign:"middle"});if(day&&month>=0){txt(String(month+1).padStart(2,"0"),P+A*.66,at(.145),A*.34,span*.18,175,{...condensed,align:"right",valign:"middle"});txt(year?.[1]||"",P+A*.66,at(.335),A*.34,span*.06,45,{...mono,align:"right"})}line(at(.425),P,A,5);
   hero(P,at(.44),A,span*.21,130);
   metric(P,at(.66),A,span*.11,102);foot(at(.80));break;
 }
 case "notes": // Compact journal cover: indexed metadata, title lower than header.
   txt("FIELD NOTES / "+type,P,at(.105),A,span*.06,30,mono);
   line(at(.175),P,A,1);hero(P,at(.20),A,span*.26,128,{family:BOLD});
   line(at(.48),P,A,1);txt("DISTANCE",P,at(.50),A*.49,span*.05,25,mono);
   txt("START TIME",P+A*.51,at(.50),A*.49,span*.05,25,{...mono,align:"right"});
   metric(P,at(.56),A*.49,span*.16,136);
   txt(time,P+A*.51,at(.56),A*.49,span*.16,104,{...mono,align:"right",valign:"middle"});
   foot(at(.80),false,false);break;
 case "split": { // Side type when the readable title fits; long Thai stays horizontal.
   const latin=/^[A-Za-z0-9 .&'!_-]{1,39}$/.test(title);
   if(latin){g.save();g.translate(P,at(.75));g.rotate(-Math.PI/2);hero(0,0,span*.61,A*.45,125,{...condensed});g.restore();
     line(at(.13),P+A*.49,A*.51,2);metric(P+A*.50,at(.25),A*.49,span*.32,175);
     txt(type,P+A*.50,at(.61),A*.49,span*.10,34,mono);
   }else{hero(P,at(.12),A,span*.38,138,{...condensed});line(at(.51),P,A,4);metric(P,at(.53),A,span*.22,205);}
   foot(at(.80));break;
 }
 case "frame": // Terrain/field print inspired by topographical editorial.
   txt("HOME TERRAIN / RUNNING TOGETHER",P,at(.115),A,span*.05,28,mono);
   hero(P,at(.15),A,span*.31,153,{family:BOLD});
   metric(P,at(.51),A,span*.20,170);line(at(.73),P,A,1);foot(at(.80));break;
 case "stamp": // Bold centered run identity, sparse border, separate from technical card.
   g.save();g.strokeStyle=fg;g.lineWidth=2;g.strokeRect(P+16,at(.11),A-32,span*.64);g.restore();
   txt(type,P+38,at(.14),A-76,span*.07,42,{...mono,...centered});
   metric(P+38,at(.23),A-76,span*.26,250,centered);
   hero(P+38,at(.51),A-76,span*.20,110,{...centered,...condensed});
   foot(at(.80),true);break;
 }
 return c;
}
export function renderPoster(input,{theme="minimal",format="post",photo=null,focus=.5,overlayColor="white",background="auto"}={}){
 const d=publicFacts(input);theme=THEMES[theme]?theme:"minimal";
 if(format==="overlay"){
 const color=overlayColor==="black"?"#111111":"#FFFFFF";
 return ["date","notes","split","frame","stamp"].includes(theme)?variantSticker(d,theme,color,false):makeSticker(d,theme,color);
 }
 return fullPoster(d,{theme,format,photo,focus,overlayColor,background});
}
export function exportBlob(canvas,format){return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("สร้างไฟล์ไม่ได้")),"image/png"))}
export async function localPhoto(file){
 if(!file)return null;
 if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>20*1024*1024)throw Error("เลือกรูป JPG, PNG หรือ WebP ไม่เกิน 20 MB");
 const url=URL.createObjectURL(file);try{const image=new Image();image.src=url;await image.decode();if(!image.naturalWidth||!image.naturalHeight)throw Error("อ่านรูปไม่ได้");return image;}finally{URL.revokeObjectURL(url)}
}
