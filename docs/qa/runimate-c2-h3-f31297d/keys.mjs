import {chromium} from 'playwright-core'
let b=await chromium.launch({executablePath:'/usr/bin/chromium'})
for(let width of [390,320,1280]){
let p=await b.newPage({viewport:{width,height:800}})
await p.goto('http://localhost:8788/help/')
let wait=ms=>p.waitForTimeout(ms),wheel=async(y,ms=370)=>{await p.mouse.wheel(0,y);await wait(ms)},state=async tag=>console.log(width,tag,await p.evaluate(()=>{let h=document.querySelector('.hdr'),a=document.activeElement,c=getComputedStyle(a);return [scrollY,h.className,h.getBoundingClientRect().top,h.offsetHeight,getComputedStyle(h,'::before').opacity,getComputedStyle(h.querySelector('.hb'),'::before').backgroundColor,a.className,c.outline,a.matches(':focus-visible')].join('|')}))
console.log(await p.locator('.hdr').ariaSnapshot())
await wheel(900);await state('down')
await wheel(-60,500);await state('60')
await wheel(300);for(let j=0;j<6;j++)await wheel(-12,60);await state('slow')
await wait(700);await wheel(-180);await state('afterPause')
await wheel(300);await wheel(-180);await state('fast')
if(width<800){
await p.click('.mbtn',{timeout:1800});await state('menu');await p.keyboard.press('Shift+Tab');await state('wrap');await p.keyboard.press('Escape');await state('esc');await wheel(300);await state('afterCloseDown')
}
await p.reload();await wheel(650);for(let i=0;i<4;i++){await p.keyboard.press('Tab');await wait(350);await state('tab'+i)}
await p.close()}
await b.close()
