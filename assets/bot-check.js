'use strict';
/* NORX หน้าตะกร้า: กล่องกันบอทของ Cloudflare Turnstile
   - ทำงานเฉพาะเมื่อระบบร้านส่ง turnstileSiteKey มา (ระบบร้านเปิดการตรวจแล้ว) ถ้าไม่มี หน้านี้ทำงานเหมือนเดิมทุกอย่าง
   - คนส่วนใหญ่ไม่เห็นกล่อง (appearance: interaction-only) กล่องติ๊กโผล่เฉพาะตอน Cloudflare สงสัย
   - token ใช้ได้ครั้งเดียว: หลังกดส่งทุกครั้ง shop.js เรียก reset() เพื่อขอ token ใหม่ */
(function(){
const SRC='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=norxBotReady';
let siteKey='',widget=null,token='',needTick=false,started=false;
const $=id=>document.getElementById(id);
function paint(){
 const hint=$('botHint'),btn=$('submitButton');
 if(hint)hint.hidden=!(needTick&&!token);
 if(btn)btn.disabled=Boolean(needTick&&!token);
}
function render(){
 const box=$('botCheck');if(!box||!window.turnstile||widget!==null)return;
 box.hidden=false;
 widget=window.turnstile.render(box,{
  sitekey:siteKey,action:'order',theme:'dark',size:'flexible',appearance:'interaction-only',
  callback:t=>{token=t;needTick=false;paint();},
  'expired-callback':()=>{token='';paint();},
  'error-callback':()=>{token='';paint();},
  'before-interactive-callback':()=>{needTick=true;paint();},
  'after-interactive-callback':()=>{paint();}
 });
}
window.norxBotReady=render;
/* เว็บจำลองเท่านั้น (*.workers.dev): ?botcheck=pass แสดงกล่องจริงด้วยกุญแจทดสอบของ Cloudflare ที่ผ่านเสมอ, ?botcheck=tick บังคับให้ต้องติ๊ก
   กุญแจทดสอบสร้างได้แค่ token ทดสอบ ซึ่งระบบร้านจริงปฏิเสธ จึงใช้สั่งซื้อจริงไม่ได้ */
const TEST_KEYS={pass:'1x00000000000000000000AA',tick:'3x00000000000000000000FF'};
const testMode=/\.workers\.dev$/.test(location.hostname)?new URLSearchParams(location.search).get('botcheck'):null;
window.NORX_BOT={
 init(key){
  if(!key||typeof key!=='string'||started)return;
  started=true;siteKey=key;
  const s=document.createElement('script');s.src=SRC;s.async=true;s.defer=true;document.head.append(s);
 },
 on(){return started;},
 token(){return token;},
 waitMessage(){return needTick?'ติ๊กในกล่องด้านบนก่อน แล้วกดยืนยันอีกครั้ง':'กำลังตรวจสอบว่าเป็นคน รอสักครู่แล้วกดยืนยันอีกครั้ง ถ้ายังไม่ได้ ทักแชทเพจ NORX : Crafting Movement';},
 reset(){token='';if(widget!==null&&window.turnstile){try{window.turnstile.reset(widget);}catch(e){}}paint();}
};
if(testMode&&TEST_KEYS[testMode]){const go=()=>window.NORX_BOT.init(TEST_KEYS[testMode]);if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',go);else go();}
})();

