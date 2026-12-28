import {chromium} from 'playwright-core'
let b=await chromium.launch({executablePath:'/usr/bin/chromium'}), B='http://localhost:8791'
for(let width of [390,320,1280]){
let p=await b.newPage({viewport:{width,height:844},isMobile:width<800,hasTouch:width<800})
let net=[]
await p.route('**/*',r=>{let q=r.request(),u=q.url();if(/api\/|\.js/.test(u))net.push(q.method()+' '+u);return q.method()==='GET'&&u.startsWith(B+'/')&&!u.includes('/api/')?r.continue():r.abort()})
await p.goto(B+'/help/');let wait=t=>p.waitForTimeout(t)
await wait(300)
console.log(width,'plain',net,await p.locator('.hdr').ariaSnapshot())
await p.evaluate(()=>{window.trace=[];addEventListener('scroll',()=>window.trace.push([Math.round(performance.now()),scrollY]))})
let wheel=async(y,t)=>{await p.mouse.wheel(0,y);await wait(t)}
let state=async(tag)=>console.log(width,tag,await p.evaluate(()=>{let h=document.querySelector('header.hdr'),a=window.trace.splice(0);return JSON.stringify([a,h.className,h.getBoundingClientRect().top,getComputedStyle(h,'::before').opacity])}))
await wheel(680,500);await state('down')
for(let n=0;n<6;n++)await wheel(-12,80)
await wait(700);await state('slow')
await wheel(-180,500);await state('fast')
await p.screenshot({path:width+'-before-solid.png',clip:{x:0,y:0,width,height:110}})
await wheel(400,500);await state('down')
for(let n=0;n<4;n++)await wheel(-30,175)
await wait(380);await state('spaced')
await p.screenshot({path:width+'-before-spaced.png',clip:{x:0,y:0,width,height:110}})
net=[];await p.goto(B+'/help/?src=qa');await wait(500);console.log(width,'tagged',net);await p.close()
}
await b.close()
