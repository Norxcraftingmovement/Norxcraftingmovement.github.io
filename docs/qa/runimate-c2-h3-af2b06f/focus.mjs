import {chromium} from 'playwright-core'
const b=await chromium.launch({executablePath:'/usr/bin/chromium'})
for(let width of [390,320])for(let path of ['help','woven-stride','community','events','events/fx-norx-run']){
const p=await b.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true})
await p.goto('http://localhost:8790/'+path+'/')
await p.focus('.hdr .mbtn');await p.keyboard.press('Enter')
for(let i=0;i<=1;i++){
if(i)await p.keyboard.press('Tab')
await p.waitForTimeout(350)
let info=await p.evaluate(()=>{let e=document.activeElement,s=getComputedStyle(e),m=document.querySelector('#norx-menu'),r=e.getBoundingClientRect();return [e.innerText,e.matches(':focus-visible'),s.outline,s.outlineOffset,s.boxShadow,s.backgroundColor,s.textDecoration,s.color,getComputedStyle(m).backgroundColor,r.x,r.y]})
console.log(width,path,i,JSON.stringify(info));await p.screenshot({path:width+'-'+path.replaceAll('/','-')+'-focus'+i+'.png',clip:{x:0,y:0,width,height:214}})}
await p.close()}
await b.close()
