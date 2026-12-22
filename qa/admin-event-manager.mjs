// [ChatGPT] Synthetic UI fixture. Every request is intercepted; no live backend.
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(process.env.QA_PLAYWRIGHT).href);
const origin = 'http://norx-qa.test';
const api = '/api/admin/event-manager';
const fixture = ['event','practice'].map((type,i)=>({id:i+1,slug:'qa-'+type,status:'published',registrationOpen:true,registrations:1,capacity:20,updatedAt:'2026-12-22T00:00:00Z',content:{type,kind:'trail',title:'QA '+type,date:'2099-01-10',schedule:[],bringItems:[],nearby:[]}}));
const reg = [{reference:'QA-001',fullName:'นักวิ่งทดสอบ',nickname:'QA',age:30,experience:'new',mediaConsent:true}];
const root = resolve('admin-ui');
const mime={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.woff2':'font/woff2','.woff':'font/woff','.png':'image/png'};
await mkdir('qa-output',{recursive:true});
const browser=await chromium.launch({headless:true});
try {
 for(const width of [320,390,1280]){
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  try {
   const page=await context.newPage();
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await context.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.origin!==origin || route.request().method()!=='GET') return route.abort();
    if(u.pathname===api) return route.fulfill({json:{events:fixture,posterReady:true}});
    if(/^\/api\/admin\/event-manager\/[12]\/registrations$/.test(u.pathname)) return route.fulfill({json:{registrations:reg}});
    const p=u.pathname==='/admin/event-manager/'?'event-manager.html':u.pathname.startsWith('/admin/assets/')?u.pathname.slice('/admin/assets/'.length):null;
    if(!p || !/^[a-zA-Z0-9_./-]+$/.test(p) || p.includes('..')) return route.abort();
    const file=resolve(root,p);
    if(!file.startsWith(root+'/')) return route.abort();
    try{return await route.fulfill({body:await readFile(file),contentType:mime[extname(file)]||'application/octet-stream'});}catch{return route.abort();}
   });
   await page.goto(origin+'/admin/event-manager/');
   for(const [type,label] of [['event','หมายเลขการสมัคร'],['practice','หมายเลขลงชื่อ']]){
    await page.locator('#list button').filter({hasText:'QA '+type}).click();
    const cell=page.locator('#regs td').first();
    await cell.waitFor({state:'visible'});
    await page.waitForFunction(expected=>document.querySelector('#regs td')?.dataset.label===expected,label);
    assert.equal(await page.locator('#regs-head th').first().textContent(),label);
    const layout=await cell.evaluate((td)=>{
      const r=td.getBoundingClientRect(), wrap=td.closest('.tablewrap'), w=wrap.getBoundingClientRect();
      return {cellWidth:r.width,viewport:innerWidth,wrapLeft:w.left,wrapRight:w.right,overflow:wrap.scrollWidth-wrap.clientWidth,cellOverflow:td.scrollWidth-td.clientWidth,headVisible:getComputedStyle(td.closest('table').querySelector('thead')).display!=='none',pseudo:getComputedStyle(td,'::before').content};
    });
    assert.ok(layout.wrapLeft>=-1 && layout.wrapRight<=width+1,JSON.stringify(layout));
    assert.ok(layout.overflow<=1 && layout.cellOverflow<=1,JSON.stringify(layout));
    if(width<=860){assert.equal(layout.headVisible,false);assert.ok(layout.pseudo.includes(label));}
    else assert.equal(layout.headVisible,true);
    assert.ok((await page.locator('#schedule-hint').textContent()).includes('11:00 จบกิจกรรม'));
    await page.locator('#regs-box').scrollIntoViewIfNeeded();
    await page.screenshot({path:'qa-output/'+width+'-'+type+'.png'});
    console.log(JSON.stringify({width,type,label,layout}));
    if(width<=860) await page.locator('#back').click();
   }
   assert.deepEqual(errors,[]);
  } finally { await context.close(); }
 }
} finally {await browser.close();}
