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
const PIXEL='"NORX Studio Pixel","NORX Studio Thai",sans-serif';
const SPACE='"NORX Studio Space","NORX Studio Thai",sans-serif';
const SPEED='"NORX Studio Speed","NORX Studio Thai",sans-serif';
const BOLD='"NORX Studio Bold","NORX Studio Thai",sans-serif';
const clean=(x,n)=>String(x??"").trim().replace(/\s+/g," ").slice(0,n);
const clamp=(x,a,b)=>Math.min(b,Math.max(a,Number.isFinite(+x)?+x:a));
export function publicFacts(d={}) {
 return {title:clean(d.title,120),club:clean(d.club,80),date:clean(d.date,90),time:clean(d.time,40),distance:clean(d.distance,24),place:clean(d.place,160),type:clean(d.type,24)};
}
let fonts,brandPromise,brandWhite,brandDark;
export async function loadStudioFonts(){
 if(!fonts) fonts=Promise.all([["NORX Studio Thai","/assets/fonts/NotoSansThai-Regular.woff2","400"],["NORX Studio Thai","/assets/fonts/NotoSansThai-Bold.woff2","700"],["NORX Studio Bold","/assets/fonts/Arimo-Bold-latin.woff2","700"],["NORX Studio Mono","/assets/fonts/Cousine-Bold-latin.woff2","700"],["NORX Studio Condensed","/assets/fonts/Anton-latin.woff2","400"],["NORX Studio Pixel","./fonts/Pixel.woff2","700"],["NORX Studio Space","./fonts/Space.woff2","700"],["NORX Studio Speed","./fonts/Barlow.woff2","800"]].map(async ([name,file,weight])=>{try{const f=new FontFace(name,"url("+new URL(file,import.meta.url).href+")",{weight});document.fonts.add(await f.load());}catch{}}));
 if(!brandPromise)brandPromise=(async()=>{try{const image=new Image();image.src=new URL("/assets/editorial/logo-white.png",import.meta.url).href;await image.decode();if(!image.naturalWidth||!image.naturalHeight)return;brandWhite=image;const tint=newCanvas(image.naturalWidth,image.naturalHeight),g=tint.getContext("2d");g.drawImage(image,0,0);g.globalCompositeOperation="source-in";g.fillStyle="#161512";g.fillRect(0,0,tint.width,tint.height);g.globalCompositeOperation="source-over";brandDark=tint}catch{}})();
 await Promise.all([fonts,brandPromise]);
}
export const FONTS=Object.freeze({auto:"ตามแบบ",grotesk:"Grotesk",condensed:"Condensed",speed:"Speed",pixel:"Pixel",mono:"Mono",editorial:"Editorial",space:"Space"});
const FONT_STYLES={grotesk:{family:BOLD,weight:700},condensed:{family:CONDENSED,weight:400},speed:{family:SPEED,weight:800},pixel:{family:PIXEL,weight:700},mono:{family:MONO,weight:700},editorial:{family:SERIF,weight:400},space:{family:SPACE,weight:700}};
function displayStyle(font,opts={}){return FONT_STYLES[font]?{...opts,...FONT_STYLES[font]}:opts}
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
// Real NORX mark already used by the live share card. Preserve the full shape
// and original aspect ratio; tint only the alpha mask for a dark-on-light mark.
function drawBrand(ctx,x,y,w,h,color,align="left"){
 const logo=color==="#161512"||color==="#111111"?brandDark:brandWhite;
 if(!logo){ctx.font="700 24px "+MONO;ctx.fillStyle=color;ctx.textBaseline="middle";ctx.textAlign=align;ctx.fillText("NORX / RUNNING TOGETHER",align==="center"?x+w/2:align==="right"?x+w:x,y+h/2);ctx.textAlign="left";return}
 const ratio=(logo.naturalWidth||logo.width)/(logo.naturalHeight||logo.height),lh=Math.min(h,84),lw=lh*ratio;
 const caption="RUNNING TOGETHER";ctx.font="700 23px "+MONO;const tw=ctx.measureText(caption).width,gap=16;
 const showCaption=lw+gap+tw<=w,total=showCaption?lw+gap+tw:lw;
 const start=align==="center"?x+(w-total)/2:align==="right"?x+w-total:x;
 ctx.drawImage(logo,start,y+(h-lh)/2,lw,lh);
 if(showCaption){ctx.fillStyle=color;ctx.textBaseline="middle";ctx.textAlign="left";ctx.fillText(caption,start+lw+gap,y+h/2)}
}

// Five original monochrome compositions, all use only the shared public facts.
function variantSticker(d,theme,color,onPhoto,font="auto",logoColor=color){
 const compact=theme==="stamp"||theme==="split",W=compact?(theme==="stamp"?820:760):1080;
 const pad=theme==="stamp"?64:56,w=W-pad*2,c=newCanvas(W,2000),g=c.getContext("2d");
 let y=pad;
 const club=d.club||"ชื่อคลับหรือคนชวน",title=d.title||"ชื่อนัดวิ่ง",type=d.type||"COMMUNITY RUN";
 const date=d.date,time=d.time,km=d.distance?d.distance+" KM":"",place=d.place;
 const para=(t,opts={})=>{if(!t)return;const {center=false,gap=8,...rest}=opts;const b=lay(g,t,{maxW:w,maxH:220,start:43,min:24,...rest,...((rest.start||0)>=65?displayStyle(font):{})});if(center){g.font=b.weight+" "+b.size+"px "+b.family;g.fillStyle=color;g.textBaseline="top";g.textAlign="center";for(const l of b.lines){g.fillText(l,W/2,y);y+=b.size*b.lead}}else y=draw(g,b,pad,y,color);y+=gap;};
 const line=(th=2,gap=25)=>{rule(g,pad,y,w,color,th);y+=gap};
 const pair=(label,val,{family=THAI,size=43}={})=>{if(!val)return;const col=210;const b=lay(g,val,{maxW:w-col-16,maxH:200,start:size,min:24,weight:700,family});const l=lay(g,label,{maxW:col,maxH:65,start:26,min:20,weight:400});draw(g,l,pad,y,color);draw(g,b,pad+col+16,y,color);y+=Math.max(l.height,b.height)+18;line(1,19)};
 const finish=(border=false)=>{const H=Math.ceil(y+pad);if(H>2000)throw Error("ข้อความยาวเกินพื้นที่ กรุณาย่อข้อความ");if(border){const i=22,t=3;g.fillStyle=color;g.fillRect(i,i,W-i*2,t);g.fillRect(i,H-i-t,W-i*2,t);g.fillRect(i,i,t,H-i*2);g.fillRect(W-i-t,i,t,H-i*2)}const out=newCanvas(W,H);out.getContext("2d").drawImage(c,0,0);return out};
 const clubLine=(center=false)=>{para(club,{center,start:38,min:24,maxH:112,gap:7});para(type,{center,start:25,min:22,maxH:42,family:BOLD,gap:32})};
 const credit=(center=false)=>{drawBrand(g,pad,y,w,72,logoColor,center?"center":"left");y+=76};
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
function makeSticker(d,theme,color,font="auto",logoColor=color){
 const canvas=newCanvas(1080,1500),ctx=canvas.getContext("2d"),pad=56,w=1080-2*pad;
 const serif=theme==="editorial",grid=theme==="grid",minimal=theme==="minimal";
 let y=pad;
 const place=(t,options={})=>lay(ctx,t,{maxW:w,maxH:150,start:42,min:24,...options,...((options.start||0)>=65?displayStyle(font):{})});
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
   drawBrand(ctx,pad,y,w,72,logoColor,"center");y+=76;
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
     const value=lay(ctx,metrics[i][1],{maxW:colW,maxH:130,start:grid?106:serif?(i===0?108:76):100,min:44,weight:700,family:BOLD,lead:1.08,...displayStyle(font)});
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
 drawBrand(ctx,pad,y,w,72,logoColor);y+=76;
 // Crop the sticker to the measured stack, not an entire story-sized canvas.
 const cropped=newCanvas(1080,Math.ceil(y+pad));cropped.getContext("2d").drawImage(canvas,0,0);return cropped;
}
function editorialRule(theme){return theme==="editorial"}
// Original code-drawn art, not a photograph or map. No external requests.
export const BACKGROUNDS=Object.freeze({
 auto:"ตามแบบ",paper:"กระดาษ",ink:"หมึกดำ",terrain:"ลายภูมิประเทศ",motion:"เส้นเคลื่อนไหว",grid:"เส้นกริด"
});
export const PALETTES=Object.freeze({auto:null,paper:"#EEEAE1",ink:"#161512",stone:"#E3DED3",white:"#FFFFFF",ember:"#EB7947",forest:"#233C32",moss:"#8A9273",clay:"#A34F38",sand:"#C6AD84",sky:"#A7C5D2",navy:"#263B59",plum:"#513D4E",lemon:"#DADF87"});
export const TEXT_COLORS=Object.freeze({auto:null,white:"#FFFFFF",black:"#161512",ember:"#EB7947",lime:"#DADF87",ice:"#A7C5D2",sand:"#E3DED3",clay:"#A6461F"});
const BASE={
 minimal:["#161512","#EEEAE1","motion"],editorial:["#EEEAE1","#161512","paper"],
 grid:["#161512","#EEEAE1","grid"],date:["#E3DED3","#161512","paper"],
 notes:["#233C32","#EEEAE1","grid"],split:["#161512","#EEEAE1","motion"],
 frame:["#EEEAE1","#161512","terrain"],stamp:["#A34F38","#FFFFFF","paper"]
};
function lum(x){if(!/^#[a-f0-9]{6}$/i.test(x))return 0;const c=x.match(/[a-f0-9]{2}/gi).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]}
function contrast(a,b){const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
function autoInk(bg){return contrast("#161512",bg)>=contrast("#FFFFFF",bg)?"#161512":"#FFFFFF"}
export function resolveStyle({theme="minimal",background="auto",palette="auto",textColor="auto",photo=false,overlayColor="white",format="post"}={}){
 const [base,ink,kind]=BASE[theme]||BASE.minimal;
 const fallbackBg=({paper:"#EEEAE1",ink:"#161512",terrain:"#E3DED3",motion:"#233C32",grid:"#263B59"})[background]||base;
 const bg=PALETTES[palette]||fallbackBg;
 const fg=format==="overlay"||photo?(overlayColor==="black"?"#161512":"#FFFFFF"):autoInk(bg);
 const chosen=TEXT_COLORS[textColor];
 // For plain backgrounds the selected colour affects headline/data if readable.
 // Transparent output intentionally uses the selected exact colour.
 const reference=photo?(overlayColor==="black"?"#FFFFFF":"#161512"):bg;
 const accent=chosen?(format==="overlay"||contrast(chosen,reference)>=4.5?chosen:fg):fg;
 return {bg,fg,accent,adjusted:!!chosen&&accent!==chosen,pattern:background==="auto"?kind:background};
}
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
function fullPoster(d,{theme,format,photo,focus,overlayColor,background,palette,textColor,font}){
 const [W,H]=FORMATS[format]||FORMATS.post,c=newCanvas(W,H),g=c.getContext("2d");
 const {bg,fg,accent,pattern}=resolveStyle({theme,background,palette,textColor,photo:!!photo,overlayColor,format});
 g.fillStyle=bg;g.fillRect(0,0,W,H);
 if(photo){fitPhoto(g,photo,W,H,focus);const dark=overlayColor!=="black";g.fillStyle=dark?"rgba(0,0,0,.39)":"rgba(255,255,255,.58)";g.fillRect(0,0,W,H);
  const fade=g.createLinearGradient(0,H*.48,0,H);fade.addColorStop(0,dark?"rgba(0,0,0,0)":"rgba(255,255,255,0)");fade.addColorStop(1,dark?"rgba(0,0,0,.65)":"rgba(255,255,255,.74)");g.fillStyle=fade;g.fillRect(0,H*.48,W,H*.52);
 }else art(g,W,H,pattern,fg);
 const story=format==="story",top=story?155:68,bottom=H-(story?236:68),P=70,R=W-P,A=R-P,span=bottom-top-88,at=f=>top+span*f;
 const title=d.title||"ชื่อนัดวิ่ง",club=d.club||"ชื่อคลับหรือคนชวน",type=d.type||"COMMUNITY RUN";
 const km=d.distance?d.distance+" KM":"",time=d.time,date=d.date,place=d.place;
 const thai=/[฀-๿]/;
 const mono={family:MONO,weight:700,lead:1.15}, condensed={family:CONDENSED,weight:400,lead:1.04}, centered={align:"center"};
 const txt=(s,x,y,w,h,size,opts={})=>{
  if(!s)return y;
  const {align="left",valign="top",family=BOLD,weight=700,lead=1.10,min=24,color=fg,role="",...rest}=opts;
  const selected=role?displayStyle(font,{family,weight}):{family,weight};
  const actualLead=thai.test(s)?Math.max(1.29,lead):lead;
  let b;try{b=lay(g,s,{maxW:w,maxH:h,start:size,min,family:selected.family,weight:selected.weight,lead:actualLead,...rest})}catch(e){throw Error(e.message+" ("+s.slice(0,20)+")")}
  let yy=y+(valign==="bottom"?h-b.height:valign==="middle"?(h-b.height)/2:0);
  g.font=b.weight+" "+b.size+"px "+b.family;g.fillStyle=color;g.textBaseline="top";g.textAlign=align;
  const xx=align==="center"?x+w/2:align==="right"?x+w:x;
  for(const line of b.lines){g.fillText(line,xx,yy);yy+=b.size*b.lead}g.textAlign="left";return yy;
 };
 const line=(y,x=P,w=A,t=2,color=fg)=>rule(g,x,y,w,color,t);
 const label=(s,x,y,w,h,opts={})=>txt(s,x,y,w,h,29,{...mono,...opts});
 const body=(s,x,y,w,h,size=44,opts={})=>txt(s,x,y,w,h,size,{family:THAI,lead:1.22,min:s.length>75?20:24,...opts});
 const hero=(x,y,w,h,size=166,opts={})=>txt(title,x,y,w,h,size,{family:BOLD,lead:1.02,valign:"middle",color:accent,role:"title",...opts});
 const metric=(x,y,w,h,size=142,opts={})=>{
   const style=displayStyle(font,{...condensed,...opts});
   while(size>26){g.font=style.weight+" "+size+"px "+style.family;if(g.measureText(km).width<=w&&size*1.1<=h)break;size-=2}
   return txt(km,x,y,w,h,size,{...style,valign:"middle",color:accent,role:"metric",...opts})
 };
 const signature=(x=P,y=bottom-34,w=A,align="left")=>drawBrand(g,x,bottom-84,w,84,fg,align);
 const smallClub=(x=P,y=top,w=A,opts={})=>body(club,x,y,w,span*.087,44,{...opts,valign:"middle"});
 const row=(x,y,w,h,align="left")=>{
  body(date,x,y,w,h*.29,42,{align});body(time,x,y+h*.30,w,h*.20,47,{...mono,align});body(place,x,y+h*.51,w,h*.49,39,{align,weight:400});
 };
 const dateBits=()=>{const day=date.match(/\b(\d{1,2})\s/),months=["มกราคม","กุมภาพันธ์","มีนาคม","เมษายน","พฤษภาคม","มิถุนายน","กรกฎาคม","สิงหาคม","กันยายน","ตุลาคม","พฤศจิกายน","ธันวาคม"],m=months.findIndex(v=>date.includes(v)),yr=date.match(/\b(\d{4})\b/);return day&&m>=0&&yr?[day[1].padStart(2,"0"),String(m+1).padStart(2,"0"),yr[1].slice(-2)]:null};
 switch(theme){
 case "minimal": { // Motion graphic: editorial cover, centre data, pixel default for date strips.
   const bits=dateBits();
   smallClub(P,top,A,{align:"center"});label(type,P,at(.09),A,span*.05,centered);
   if(bits){for(let i=0;i<3;i++)txt(bits[i],P+i*A/3,at(.23),A/3,span*.08,66,{family:PIXEL,weight:700,...centered,color:accent,role:"metric"})}
   else body(date,P,at(.23),A,span*.08,55,centered);
   hero(P,at(.34),A,span*.25,150,{family:PIXEL,...centered,lead:1.0});
   metric(P,at(.60),A,span*.12,116,{family:PIXEL,weight:700,...centered});
   body(time,P,at(.74),A*.35,span*.08,49,{family:MONO});body(place,P+A*.38,at(.74),A*.62,span*.17,42,{align:"right",weight:400});
   signature(P,bottom-34,A,"center");break;
 }
 case "editorial": // Type-led street poster, deliberate negative space around one headline.
   label(type,P,top,A*.42,span*.06);smallClub(P+A*.47,top,A*.53,{align:"right"});
   hero(P,at(.13),A,span*.46,220,{family:SPACE,lead:.98});
   line(at(.61),P,A,3,accent);metric(P,at(.63),A*.51,span*.19,175);
   row(P+A*.55,at(.64),A*.45,span*.27,"right");signature();break;
 case "grid": // Technical overlay with precise anchor points; no fake GPS.
   technical(g,W,top,bottom,fg);
   smallClub(P+16,at(.015),A*.65);label(type,P+A*.68,at(.027),A*.29,span*.05,{align:"right"});
   hero(P+30,at(.21),A-60,span*.23,150,{family:SPACE,...centered});
   metric(P+18,at(.51),A*.52-30,span*.17,164);
   body(time,P+A*.55,at(.54),A*.43-12,span*.10,86,{...mono,align:"right"});
   body(date,P+20,at(.72),A-40,span*.08,42);body(place,P+20,at(.81),A-40,span*.13,40,{weight:400});
   signature(P+18,bottom-43,A-36);break;
 case "date": { // Giant split date, event name in the middle negative strip, full date retained.
   smallClub(P,top,A*.66);label(type,P+A*.69,at(.025),A*.31,span*.06,{align:"right"});
   const bits=dateBits(),stamp=bits?bits.join("."):date;
   if(stamp){
     const style=displayStyle(font,{family:BOLD,weight:700});
     let size=370;while(size>48){g.font=style.weight+" "+size+"px "+style.family;if(g.measureText(stamp).width<=A*1.16&&size<=span*.40)break;size-=2}
     // Only decorative date glyphs are clipped. The complete date appears in the details.
     if(g.clip&&g.rect){
       const paint=(y,upper)=>{g.save();g.globalAlpha=.73;g.font=style.weight+" "+size+"px "+style.family;g.textAlign="center";g.textBaseline="alphabetic";g.fillStyle=accent;
        const m=g.measureText(stamp),asc=m.actualBoundingBoxAscent||size*.72,desc=m.actualBoundingBoxDescent||size*.02,gh=asc+desc,half=gh*.49;
        g.beginPath();g.rect(0,y,W,half);g.clip();g.fillText(stamp,W/2,y+asc-(upper?0:gh-half));g.restore()};
       paint(at(.15),true);paint(at(.50),false);
     }else txt(stamp,P,at(.135),A,span*.17,90,{...style,...centered,color:accent});
   }
   hero(P,at(.29),A*.72,span*.19,115,{family:SPACE,lead:1.02});
   body(time,P+A*.73,at(.32),A*.27,span*.12,46,{align:"right",family:MONO,valign:"middle"});
   metric(P,at(.64),A*.41,span*.12,112);
   body(date,P+A*.45,at(.65),A*.55,span*.10,42,{align:"right"});
   body(place,P,at(.80),A,span*.13,42,{weight:400});signature();break;
 }
 case "notes": // Printed field manual: compact information and intentional empty lower band.
   label("FIELD NOTES / "+type,P,top,A,span*.055);
   smallClub(P,at(.072),A);
   line(at(.17),P,A,2);hero(P,at(.19),A,span*.27,140,{family:SPACE});
   line(at(.49),P,A,1);label("DISTANCE",P,at(.505),A*.44,span*.05);label("START TIME",P+A*.51,at(.505),A*.49,span*.05,{align:"right"});
   metric(P,at(.56),A*.47,span*.14,148);
   body(time,P+A*.51,at(.565),A*.49,span*.13,86,{...mono,align:"right"});
   line(at(.72),P,A,1);body(date,P,at(.745),A,span*.08,44);body(place,P,at(.84),A,span*.10,39,{weight:400});signature();break;
 case "split": { // Side type: huge vertical headline, right-hand details distributed like a race flyer.
   const latin=/^[A-Za-z0-9 .&'!_-]{1,44}$/.test(title),x=P+A*.49,w=A*.51;
   if(latin){g.save();g.translate(P,at(.92));g.rotate(-Math.PI/2);hero(0,0,span*.83,A*.43,235,{...condensed,valign:"middle"});g.restore();
     g.fillStyle=fg;g.fillRect(x-20,top,2,span*.92);
     smallClub(x,top,w,{align:"right"});label(type,x,at(.10),w,span*.055,{align:"right"});
     body(date,x,at(.23),w,span*.14,48,{align:"right"});body(time,x,at(.40),w,span*.10,61,{...mono,align:"right"});
     body(place,x,at(.55),w,span*.19,41,{align:"right",weight:400});
     metric(x,at(.76),w,span*.13,135,{align:"right"});signature(x,bottom-34,w,"right");
   }else{smallClub(P,top,A);label(type,P,at(.10),A,span*.06);hero(P,at(.17),A,span*.37,158,{...condensed});metric(P,at(.58),A*.53,span*.17,195);row(P+A*.56,at(.57),A*.44,span*.34,"right");signature()}
   break;
 }
 case "frame": // Terrain: photo access or abstract topo; name at base, information above.
   smallClub(P,top,A*.68);label(type,P+A*.70,at(.025),A*.30,span*.06,{align:"right"});
   metric(P,at(.16),A*.62,span*.23,208);body(date,P+A*.65,at(.18),A*.35,span*.14,43,{align:"right"});body(time,P+A*.65,at(.33),A*.35,span*.08,49,{...mono,align:"right"});
   line(at(.43),P,A,1);body(place,P,at(.45),A,span*.14,42,{weight:400});
   hero(P,at(.66),A,span*.25,175,{family:BOLD,valign:"bottom"});
   signature();break;
 case "stamp": // Stamp: energetic typography, no frame clutter, small club attribution follows.
   label(type,P,top,A,span*.06,centered);
   metric(P,at(.14),A,span*.29,300,{...centered,family:SPEED,weight:800});
   hero(P,at(.44),A,span*.20,115,{...centered,family:SPEED,weight:800});
   smallClub(P,at(.65),A,centered);
   body([date,time].filter(Boolean).join(" · "),P,at(.755),A,span*.08,41,centered);
   body(place,P,at(.84),A,span*.125,37,{...centered,weight:400});signature(P,bottom-34,A,"center");break;
 }
 return c;
}
export function renderPoster(input,{theme="minimal",format="post",photo=null,focus=.5,overlayColor="white",background="auto",palette="auto",textColor="auto",font="auto"}={}){
 const d=publicFacts(input);theme=THEMES[theme]?theme:"minimal";
 if(format==="overlay"){
 const color=resolveStyle({theme,format,textColor,overlayColor}).accent;
 const logoColor=overlayColor==="black"?"#161512":"#FFFFFF";return ["date","notes","split","frame","stamp"].includes(theme)?variantSticker(d,theme,color,false,font,logoColor):makeSticker(d,theme,color,font,logoColor);
 }
 return fullPoster(d,{theme,format,photo,focus,overlayColor,background,palette,textColor,font});
}
export function exportBlob(canvas,format){return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("สร้างไฟล์ไม่ได้")),"image/png"))}
export async function localPhoto(file){
 if(!file)return null;
 if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>20*1024*1024)throw Error("เลือกรูป JPG, PNG หรือ WebP ไม่เกิน 20 MB");
 const url=URL.createObjectURL(file);try{const image=new Image();image.src=url;await image.decode();if(!image.naturalWidth||!image.naturalHeight)throw Error("อ่านรูปไม่ได้");return image;}finally{URL.revokeObjectURL(url)}
}
