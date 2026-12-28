import {chromium} from 'playwright-core'
let b=await chromium.launch({executablePath:'/usr/bin/chromium'})
for(let width of [390,320,1280]){let p=await b.newPage({viewport:{width,height:730}})
for(let path of ['/help/','/woven-stride/','/','/home-terrain/','/cart/','/story/','/events/','/events/fx-norx-run/','/community/']){
await p.goto('http://localhost:8788'+path)
await p.waitForTimeout(260)
await p.mouse.wheel(0,500);await p.waitForTimeout(380)
await p.mouse.wheel(0,-150);await p.waitForTimeout(380)
console.log(width,path,await p.evaluate(()=>{let h=document.querySelector('.hdr'),s=getComputedStyle;return [h.className,h.offsetHeight,s(h.querySelector('.logo img')).filter,s(h.querySelector('.hb'),'::before').backgroundColor,...Array.from(document.querySelectorAll('.cd-unit,p.ev-status,.run-facts li')).filter(e=>e.offsetWidth).slice(0,4).map(e=>[e.className,e.offsetWidth,s(e).borderWidth,s(e).backgroundColor])].join('|')}))
if(width==390)await p.screenshot({path:'solid'+path.replaceAll('/','_')+'.png',clip:{x:0,y:0,width,height:112}})
}await p.close()}await b.close()
