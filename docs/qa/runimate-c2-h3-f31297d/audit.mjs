import {chromium} from 'playwright-core'
import fs from 'node:fs'
const b=await chromium.launch({executablePath:'/usr/bin/chromium'}),B='http://localhost:8788'
await fetch(B+'/__fx?set=norx&orders=open')
await Promise.all([320,390,1280].map(async width=>{
for(let path of ['/','/help/','/events/fx-norx-run/','/events/','/story/','/community/','/home-terrain/','/woven-stride/','/cart/']){
let p=await b.newPage({viewport:{width,height:800},isMobile:width<800,hasTouch:width<800})
await p.route('**/*',r=>r.request().method()==='GET'&&r.request().url().startsWith(B)?r.continue():r.abort())
await p.addInitScript(()=>localStorage.setItem('norx-cart-v2',JSON.stringify({roundId:'R5',items:[{product:'drop03',fit:'boxy',sleeve:'short',size:'M',qty:2}]})))
let res=await p.goto(B+path);await p.waitForTimeout(500)
let id=width+path.replaceAll('/','_')
let data=await p.evaluate(async()=>{
await document.fonts.ready
let all=s=>[...document.querySelectorAll(s)].filter(e=>e.offsetWidth), cs=getComputedStyle
return {title:document.title,over:document.documentElement.scrollWidth-innerWidth,robots:document.querySelector('meta[name=robots]')?.content,words:document.body.innerText.match(/.{0,8}(จัด|[←-⇿➜➝➞➟›»]).{0,10}/g),round:[...new Set(all('body *').filter(e=>parseFloat(cs(e).borderTopLeftRadius)).map(e=>e.tagName+'.'+e.className))],header:all('.hdr .hb').map(e=>[e.innerText,e.offsetWidth,e.offsetHeight,cs(e,'::before').backgroundColor,cs(e).fontSize]),label:all('.run-facts li,.fl .cd-unit,p.ev-status').slice(0,4).map(e=>[cs(e).backgroundColor,cs(e).borderWidth]),folio:all('.ds-folio').map(e=>e.innerText),anton:[...document.fonts].filter(f=>f.family.includes('Anton')).map(f=>f.status),sizes:Object.fromEntries(['.rail>[role=listitem]','#runs .rail button','.hero-actions>a','#close-h+div>a','.run-link','.cc-cta','.cd-unit'].map(s=>[s,all(s).map(e=>[e.offsetWidth,e.offsetHeight,e.offsetTop])]))}
})
let h=p.locator('header.hdr')
data.ax=await h.count()?await h.ariaSnapshot():'missing'
if(path.includes('fx-')){await p.addScriptTag({path:'node_modules/axe-core/axe.min.js'});data.axe=await p.evaluate(async()=>(await axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})).violations.map(v=>[v.id,v.nodes.map(n=>n.target)]))}
await p.screenshot({path:id+'.jpg',fullPage:true,quality:73})
data.scroll=await p.evaluate(async()=>{
let h=document.querySelector('header.hdr');if(!h)return []
let r=[],move=async(y,n=2)=>{scrollBy({top:y,behavior:'instant'});while(n--)await new Promise(requestAnimationFrame)},save=()=>r.push([scrollY,h.offsetHeight,h.className])
save();await move(730);save();for(let i=0;i<8;i++)await move(-10);save();await move(-100);save();await move(-2000);save();return r})
console.log(id,res.status(),data.over,data.round,data.header[0]?.[0],data.scroll.map(x=>x[2].replace('hdr hfx','')),data.axe||'')
fs.writeFileSync(id+'.json',JSON.stringify(data,null,1));await p.close()
}}))
await b.close()
