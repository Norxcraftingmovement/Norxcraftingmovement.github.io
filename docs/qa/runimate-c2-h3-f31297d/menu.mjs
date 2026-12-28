import {chromium} from 'playwright-core'
let b=await chromium.launch({executablePath:'/usr/bin/chromium'})
for(let width of [320,390])for(let path of ['/help/','/','/events/fx-norx-run/','/cart/','/home-terrain/','/woven-stride/','/story/','/community/','/events/']){
let p=await b.newPage({viewport:{width,height:800},isMobile:true,hasTouch:true})
await p.goto('http://localhost:8788'+path)
let state=async()=>p.evaluate(()=>{let a=document.activeElement,m=document.querySelector('#norx-menu'),r=a.getBoundingClientRect(),t=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return [m.offsetWidth>0,a.className,!!a.closest('#norx-menu'),a.contains(t),getComputedStyle(a).outline,document.querySelector('.hdr [data-cart-count]').offsetWidth].join('|')})
await p.locator('.mbtn').focus();await p.keyboard.press('Enter');await p.waitForTimeout(200);let on=await state()
await p.keyboard.press('Shift+Tab');let wrap=await state()
await p.keyboard.press('Escape');await p.waitForTimeout(240);let esc=await state()
console.log(width,path,on,wrap,esc)
if(path=='/help/')await p.screenshot({path:width+'esc.png'})
await p.close()}
await b.close()
