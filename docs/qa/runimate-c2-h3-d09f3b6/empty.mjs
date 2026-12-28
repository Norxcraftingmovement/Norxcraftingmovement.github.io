import {chromium} from 'playwright-core'
const b=await chromium.launch({executablePath:'/usr/bin/chromium'})
const B='http://localhost:8790'
for(let width of [320,390,1280]){
let p=await b.newPage({viewport:{width,height:844},isMobile:width<800,hasTouch:width<800})
await p.route('**/*',r=>r.request().method()==='GET'&&r.request().url().startsWith(B+'/')?r.continue():r.abort())
for(let path of ['/help/','/story/','/woven-stride/','/','/events/fx-norx-run/','/events/','/community/','/cart/','/home-terrain/']){
await p.goto(B+path);await p.waitForTimeout(300)
const d=await p.evaluate(()=>{
let h=document.querySelector('.hdr'),a=h.querySelector('a.hb'),n=a.querySelector('[data-cart-count]'),s=getComputedStyle(a,'::before');return [n.textContent,n.offsetWidth,s.maskImage!=='none',s.backgroundColor,window.__norxTrack||0,h.offsetHeight]})
const accessible=await p.getByRole('link',{name:'ตะกร้า',exact:true}).count()
console.log(width,path,JSON.stringify(d),accessible,d[0]==='0'&&!d[1]&&d[2]&&d[4]===Number(path!='/help/')&&accessible?'PASS':'CHECK')
}
await p.close()}
await b.close()
