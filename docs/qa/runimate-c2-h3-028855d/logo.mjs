import {chromium} from 'playwright-core'
const b=await chromium.launch({executablePath:'/usr/bin/chromium'})
for(let port of [8790,8791])for(let width of [390,320]){
let p=await b.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true})
await p.goto('http://localhost:'+port+'/story/')
await p.focus('.hdr .mbtn');await p.keyboard.press('Enter')
for(let i=0;i<2;i++){
if(i)await p.keyboard.press('Shift+Tab')
await p.waitForTimeout(450)
console.log(port,width,i,await p.evaluate(()=>{let e=document.activeElement,c=getComputedStyle(e),r=e.getBoundingClientRect();return JSON.stringify([e.outerHTML.slice(0,235),e.matches(':focus-visible'),c.outline,c.outlineOffset,c.boxShadow,getComputedStyle(e.parentElement).backgroundColor,getComputedStyle(e.closest('#norx-menu')).backgroundColor,[r.x,r.y,r.width,r.height]])}))
await p.screenshot({path:port+'-'+width+'-story-'+i+'.png',clip:{x:0,y:0,width,height:124}})
}
await p.close()}
await b.close()
