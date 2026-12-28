import {chromium} from 'playwright-core'
const b=await chromium.launch({executablePath:'/usr/bin/chromium'}), B='http://localhost:8790'
const p=await b.newPage({viewport:{width:1280,height:844}})
await p.route('**/*',r=>r.request().method()==='GET'&&r.request().url().startsWith(B+'/')?r.continue():r.abort())
for(const path of ['/','/events/','/events/fx-norx-run/','/community/','/story/','/help/','/home-terrain/','/woven-stride/','/cart/']){
 await p.goto(B+path)
 await p.focus('.hdr .logo')
 let a=[]
 for(let key of ['Tab','Shift+Tab'])for(let i=0;i<5;i++){
  await p.keyboard.press(key)
  a.push(await p.evaluate(()=>{let e=document.activeElement,s=getComputedStyle(e),r=e.getBoundingClientRect()
  return [[...document.querySelectorAll('header.hdr a')].filter(x=>x.offsetWidth).indexOf(e),s.outline,e.matches(':focus-visible')&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))]}))
 }
 console.log(path,a.map(t=>t[0]).join('')==='1234543210'&&a.every(t=>t[2]&&/solid [2-9]px/.test(t[1]))?'PASS':'CHECK',JSON.stringify(a))
}
await b.close()
