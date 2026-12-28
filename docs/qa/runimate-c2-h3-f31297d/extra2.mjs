import {chromium} from 'playwright-core'
let b=await chromium.launch({executablePath:'/usr/bin/chromium'})
for(let width of [1280,320,390]){
let p=await b.newPage({viewport:{width,height:800}})
for(let path of ['/story/','/','/help/','/events/fx-norx-run/']){
await p.goto('http://localhost:8788'+path)
await p.waitForTimeout(400)
if(width==1280&&path=='/story/')await p.locator('#close-h+div').screenshot({path:width+'story.png'})
if(width<800)await p.click('.mbtn')
console.log(width,path,await p.evaluate(()=>{let all=s=>[...document.querySelectorAll(s)].filter(e=>e.offsetWidth),css=getComputedStyle;return JSON.stringify({curves:[...new Set(all('body *').filter(e=>!e.matches('.fsoc a,.qty-btn,.ds-n,input[type=radio]')&&parseFloat(css(e).borderRadius)).map(e=>e.className))],menu:document.querySelector('#norx-menu').innerText.match(/ตะกร้า[^\n]*/)?.[0],sizes:all('#close-h+div>a').map(e=>[e.innerText,e.offsetWidth,css(e).boxSizing]),arrows:all('body *').filter(e=>['::before','::after'].some(t=>/[←-⇿➜➝➞➟›»]/.test(css(e,t).content))).map(e=>e.className)})}))
}
await p.close()}
await b.close()
