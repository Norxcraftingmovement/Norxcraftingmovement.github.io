// [Luna] Standalone candidate renderer. No network writes; accepts public run facts only.
export const FORMATS = Object.freeze({post:[1080,1350],story:[1080,1920],overlay:[1080,1920]});
export const THEMES = Object.freeze({
 editorial:{paper:"#F2EBDD",ink:"#242822",accent:"#9C4329",muted:"#655E51",type:"serif",name:"Editorial"},
 terrain:{paper:"#24433A",ink:"#F7F0E0",accent:"#E9A661",muted:"#D4DCCE",type:"sans",name:"Terrain"},
 city:{paper:"#F2B544",ink:"#171916",accent:"#B73C29",muted:"#514528",type:"sans",name:"City Run"}
});
const THAI='"NORX Studio Thai",sans-serif';
const SERIF='Georgia,"NORX Studio Thai",serif';
const BOLD='"NORX Studio Bold","NORX Studio Thai",sans-serif';
const clean=(x,n)=>String(x??"").trim().replace(/\s+/g," ").slice(0,n);
const clamp=(x,a,b)=>Math.min(b,Math.max(a,Number.isFinite(+x)?+x:a));
export function publicFacts(d={}) {
 return {title:clean(d.title,120),club:clean(d.club,80),date:clean(d.date,90),time:clean(d.time,40),distance:clean(d.distance,24),place:clean(d.place,160),type:clean(d.type,24)};
}
let fonts;
export async function loadStudioFonts(){
 if(!fonts) fonts=Promise.all([["NORX Studio Thai","NotoSansThai-Regular.woff2","400"],["NORX Studio Thai","NotoSansThai-Bold.woff2","700"],["NORX Studio Bold","Arimo-Bold-latin.woff2","700"]].map(async ([name,file,weight])=>{try{const f=new FontFace(name,"url(/assets/fonts/"+file+")",{weight});document.fonts.add(await f.load());}catch{}}));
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
function topo(ctx,W,H,col){ctx.save();ctx.strokeStyle=col;ctx.lineWidth=2.4;ctx.globalAlpha=.22;for(let i=0;i<17;i++){ctx.beginPath();for(let x=-60;x<=W+60;x+=9){const y=160+i*57+Math.sin(x/130+i*.14)*38+Math.sin(x/210+i*.23)*89+Math.cos(x/55)*10;x===-60?ctx.moveTo(x,y):ctx.lineTo(x,y)}ctx.stroke()}ctx.restore()}
function graphic(ctx,t,W,H){
 if(t.name==="Terrain"){topo(ctx,W,H,t.ink);ctx.save();ctx.globalAlpha=.5;ctx.strokeStyle=t.accent;ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(72,H*.31);ctx.bezierCurveTo(220,H*.12,680,H*.42,1000,H*.1);ctx.stroke();ctx.restore();}
 else if(t.name==="City Run"){ctx.save();ctx.globalAlpha=.20;ctx.strokeStyle=t.accent;ctx.lineWidth=30;for(let n=0;n<6;n++){ctx.beginPath();ctx.moveTo(780+n*86,0);ctx.lineTo(290+n*86,640);ctx.stroke()}ctx.restore();ctx.fillStyle=t.accent;ctx.fillRect(0,0,22,H)}
 else {ctx.save();ctx.strokeStyle=t.accent;ctx.lineWidth=2;ctx.globalAlpha=.28;for(let i=0;i<10;i++){ctx.beginPath();ctx.ellipse(950,270,95+i*31,150+i*34,Math.PI/4,0,2*Math.PI);ctx.stroke()}ctx.restore()}
}
function fitPhoto(ctx,img,w,h,focus=.5){
 const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;if(!iw||!ih)return;
 const scale=Math.max(w/iw,h/ih),dw=iw*scale,dh=ih*scale;
 ctx.drawImage(img,(w-dw)/2,(h-dh)*clamp(focus,0,1),dw,dh);
}
export function renderPoster(input,{theme="editorial",format="post",photo=null,focus=.5,overlayColor="white"}={}){
 const d=publicFacts(input),t=THEMES[theme]||THEMES.editorial,[W,H]=FORMATS[format]||FORMATS.post;
 const cv=document.createElement("canvas");cv.width=W;cv.height=H;const c=cv.getContext("2d");
 const overlay=format==="overlay",story=format!=="post",pad=84,maxW=W-pad*2,top=story?190:66,bottom=H-(story?250:66);
 const title=d.title||"ชื่อนัดวิ่ง",club=d.club||"ชื่อคลับหรือคนชวน",date=d.date,time=d.time,dist=d.distance,place=d.place;
 const type=d.type||"COMMUNITY RUN";
 if(overlay){
   const ink=overlayColor==="black"?"#171916":"#FFFFFF";
   const clubBlock=lay(c,club,{maxW,maxH:90,start:48,min:28});
   draw(c,clubBlock,pad,top,ink);short(c,type,pad,top+clubBlock.height+14,28,ink);
   const titleBlock=lay(c,title,{maxW,maxH:240,start:100,min:36,family:BOLD,lead:1.24});
   const info=[date,time,place].filter(Boolean).join(" · ");
   const infoBlock=lay(c,info,{maxW,maxH:220,start:44,min:24,weight:400});
   const distBlock=dist?lay(c,dist+" KM",{maxW,maxH:125,start:110,min:44,family:BOLD}):null;
   const total=titleBlock.height+(distBlock?distBlock.height+30:0)+infoBlock.height+100;
   let y=bottom-total;
   y=draw(c,titleBlock,pad,y,ink)+24;rule(c,pad,y,maxW,ink);y+=22;
   if(distBlock)y=draw(c,distBlock,pad,y,ink)+12;
   draw(c,infoBlock,pad,y,ink);
   short(c,"NORX / RUNNING TOGETHER",pad,bottom-20,26,ink,700,BOLD);
   return cv;
 }
 c.fillStyle=t.paper;c.fillRect(0,0,W,H);
 let ink=t.ink,accent=t.accent,muted=t.muted;
 if(photo){
   const photoH=Math.round(H*.54);fitPhoto(c,photo,W,photoH,focus);
   const fade=c.createLinearGradient(0,0,0,photoH);fade.addColorStop(0,"rgba(0,0,0,.62)");fade.addColorStop(.35,"rgba(0,0,0,0)");fade.addColorStop(.65,"rgba(0,0,0,0)");fade.addColorStop(1,t.paper);
   c.fillStyle=fade;c.fillRect(0,0,W,photoH);
 } else graphic(c,t,W,H);
 const headerColor=photo?"#FFFFFF":ink;
 const clubBlock=lay(c,club,{maxW,maxH:94,start:48,min:28});
 draw(c,clubBlock,pad,top,headerColor);short(c,type,pad,top+clubBlock.height+14,27,headerColor,700,BOLD);
 const footerH=48,footerY=bottom-footerH;rule(c,pad,footerY-22,maxW,ink,2);
 short(c,"NORX / RUNNING TOGETHER",pad,footerY+8,24,ink,700,BOLD);
 // Bottom is measured first so Thai names, locations and dates cannot overlap.
 const dateBlock=lay(c,[date,time].filter(Boolean).join(" · "),{maxW,maxH:104,start:48,min:28});
 const placeBlock=lay(c,place,{maxW,maxH:135,start:40,min:24,weight:400});
 const statsBlock=dist?lay(c,dist+" KM",{maxW,maxH:128,start:110,min:52,family:BOLD}):null;
 const infoH=dateBlock.height+placeBlock.height+(place?12:0)+(statsBlock?statsBlock.height+26:0)+38;
 const infoTop=footerY-42-infoH;
 let y=infoTop;
 if(statsBlock)y=draw(c,statsBlock,pad,y,accent)+22;
 rule(c,pad,y,maxW,ink,2);y+=25;
 y=draw(c,dateBlock,pad,y,ink)+12;draw(c,placeBlock,pad,y,muted);
 let titleTop=photo?Math.max(top+clubBlock.height+88,Math.floor(H*.42)):top+clubBlock.height+100;
 // Long information or long title may need part of the photo area; paint a solid backing for legibility.
 titleTop=Math.min(titleTop,infoTop-230);
 const titleMax=Math.max(80,infoTop-titleTop-42);
 const titleBlock=lay(c,title,{maxW,maxH:titleMax,start:t.name==="Editorial"?142:128,min:34,weight:t.type==="serif"?400:700,family:t.type==="serif"?SERIF:BOLD,lead:1.22});
 const ty=photo?infoTop-titleBlock.height-38:titleTop+Math.max(0,(titleMax-titleBlock.height)*.46);
 if(photo){const g=c.createLinearGradient(0,Math.max(0,ty-110),0,ty);g.addColorStop(0,"rgba(0,0,0,0)");g.addColorStop(1,t.paper);c.fillStyle=g;c.fillRect(0,Math.max(0,ty-110),W,110);c.fillStyle=t.paper;c.fillRect(0,ty,W,titleBlock.height+8);}
 draw(c,titleBlock,pad,ty,ink);
 return cv;
}
export function exportBlob(canvas,format){return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("สร้างไฟล์ไม่ได้")),"image/png"))}
export async function localPhoto(file){
 if(!file)return null;
 if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>20*1024*1024)throw Error("เลือกรูป JPG, PNG หรือ WebP ไม่เกิน 20 MB");
 const url=URL.createObjectURL(file);try{const image=new Image();image.src=url;await image.decode();if(!image.naturalWidth||!image.naturalHeight)throw Error("อ่านรูปไม่ได้");return image;}finally{URL.revokeObjectURL(url)}
}
