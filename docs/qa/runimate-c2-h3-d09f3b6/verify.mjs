import { chromium } from 'playwright-core'
import fs from 'node:fs'
const B='http://localhost:8790', b=await chromium.launch({executablePath:'/usr/bin/chromium'})
await fetch(B+'/__fx?set=norx&orders=open')
for(let width of [390,320,1280]){
let mobile=width<800
for(let path of ['/story/','/help/','/woven-stride/','/','/events/fx-norx-run/','/events/','/community/','/cart/','/home-terrain/']){
let id=width+path.replaceAll('/','_'),p=await b.newPage({viewport:{width,height:844},hasTouch:mobile,isMobile:mobile}),net=[],errors=[]
p.on('pageerror',e=>errors.push(e.message))
await p.route('**/*',r=>{let req=r.request();net.push(req.method()+' '+req.url());return req.method()==='GET'&&req.url().startsWith(B+'/')?r.continue():r.abort()})
await p.addInitScript(()=>localStorage.setItem('norx-cart-v2',JSON.stringify({roundId:'R5',items:[{product:'drop03',fit:'boxy',sleeve:'short',size:'M',qty:2}]})))
let res=await p.goto(B+path);await p.waitForTimeout(450)
let d=await p.evaluate(async()=>{
await document.fonts.ready
let all=s=>[...document.querySelectorAll(s)].filter(e=>e.offsetWidth),cs=getComputedStyle
return {over:document.documentElement.scrollWidth-innerWidth,words:document.body.innerText.match(/.{0,8}(จัด|[←-⇿➜➝➞➟›»]).{0,10}/g),curves:all('body *').filter(e=>!e.matches('.fsoc a,.ds-n,.qty-btn,input[type=radio]')&&parseFloat(cs(e).borderTopLeftRadius)).map(e=>e.className),icons:all('.hdr .hb').map(e=>[e.innerText,e.offsetWidth,e.offsetHeight,cs(e,'::before').backgroundColor,cs(e,'::before').maskImage!='none']),logo:cs(document.querySelector('.logo img')).filter,story:all('#close-h+div>a').map(e=>[e.offsetWidth,e.offsetHeight,cs(e).border]),folio:all('.ds-folio').map(e=>e.innerText),arrows:all('body *').filter(e=>['::before','::after'].some(t=>/[←-⇿➜➝➞➟›»]/.test(cs(e,t).content))).map(e=>e.className)}
})
d.status=res.status();d.noindex=/noindex/i.test(await res.text());d.ax=await p.locator('header.hdr').ariaSnapshot()
await p.screenshot({path:id+'.jpg',quality:76,fullPage:true})
if(path.includes('fx-')){await p.addScriptTag({path:'../node_modules/axe-core/axe.min.js'});d.axe=await p.evaluate(async()=>(await axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})).violations.map(v=>v.id))}
let press=k=>p.keyboard.press(k),focus=()=>p.evaluate(()=>{let e=document.activeElement,r=e.getBoundingClientRect();return [e.innerText?.slice(0,25),e.matches(':focus-visible'),e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),getComputedStyle(e).outline,!!e.closest('#norx-menu')]})
if(mobile){
await p.focus('.mbtn');await press('Enter');await p.waitForTimeout(200);d.enter=await focus()
await p.screenshot({path:id+'close.png',clip:{x:0,y:0,width,height:220}})
d.menu=[];let N=await p.locator('#norx-menu a[href]:visible,#norx-menu button:visible').count()
for(const key of ['Tab','Shift+Tab'])for(let j=0;j<N;j++){
 await press(key)
 await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
 let step=await p.evaluate(()=>{let e=document.activeElement,s=getComputedStyle(e),m=document.querySelector('#norx-menu'),r=e.getBoundingClientRect(),list=[...m.querySelectorAll('a[href],button:not([disabled])')].filter(x=>x.offsetWidth)
 return [e.innerText.trim().slice(0,32)||e.getAttribute('aria-label'),m.contains(e),s.outlineColor,s.outlineWidth,s.outlineStyle,getComputedStyle(m).backgroundColor,e.matches(':focus-visible'),list.indexOf(e),e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),s.outlineOffset,[r.left,r.top,r.right,r.bottom]]})
 d.menu.push([...step,key])
 if(!j)await p.screenshot({path:id+(key==='Tab'?'shop':'logo')+'.png',clip:{x:0,y:0,width,height:220}})
}
await press('Shift+Tab');await press('Shift+Tab');await p.waitForTimeout(250);d.wrap=await focus()
await press('Escape');await p.waitForTimeout(200);d.esc=await focus();d.closed=await p.isHidden('#norx-menu')
if(path=='/help/')await p.screenshot({path:id+'esc.png'})
}else{await p.focus('.hdr .logo');d.tabs=[];for(let i=0;i<5;i++){await press('Tab');d.tabs.push(await focus())}}
if(path=='/story/')await p.locator('#close-h+div').screenshot({path:id+'pair.png'})
d.requests=net.filter(x=>x.includes('.js')||x.includes('/api/'))
d.track=await p.evaluate(()=>[window.__norxTrack||0,document.querySelectorAll('script[src^="/assets/track.js"]').length])
d.errors=errors;console.log(id,d.over,d.curves.length,d.icons.length,d.noindex,d.story,d.wrap||d.tabs.map(t=>t[2]),d.axe||'')
fs.writeFileSync(id+'.json',JSON.stringify(d,null,1));await p.close()
}}
await b.close()
