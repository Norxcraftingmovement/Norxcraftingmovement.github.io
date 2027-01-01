'use strict';
/* NORX หน้าร้าน: หน้ารวม (การ์ด) → หน้ารุ่น (ตารางไซส์ −/+ แบบ Drop 03) → ตะกร้ารวมทุกรุ่น ชำระครั้งเดียว */
(function(){
const API=window.NORX_API,PAGE=window.NORX_PAGE||{},ROOT=PAGE.root||'./';
const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
let testKey=params.get('test')||'';
try{if(testKey)sessionStorage.setItem('norx-test',testKey);else testKey=sessionStorage.getItem('norx-test')||'';}catch(e){}
const money=n=>Number(n).toLocaleString('th-TH')+' บาท';
const sleeveName=s=>s==='short'?'แขนสั้น':'แขนยาว';
/* ค.ศ. for the whole site (แมน, 26 Dec 2026): Thai month names, Christian-era year. */
const thDate=s=>{const d=new Date(s);return d.toLocaleDateString('th-TH-u-ca-gregory',{timeZone:'Asia/Bangkok',day:'numeric',month:'short',year:'numeric'})+' · '+d.toLocaleTimeString('th-TH',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit'})+' น.';};
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const CART_KEY='norx-cart-v2';
let CONFIG=null,ROUND=null,cart=[],saved=false,busy=false,lastSignature='',requestId='';
const product=id=>CONFIG.products.find(p=>p.id===id);
const deliveryMethod=()=>{const c=document.querySelector('input[name="delivery"]:checked');return c?c.value:'';};
/* ลิงก์ภายในให้พา ?test ติดไปด้วย */
function keepTest(){if(!testKey)return;for(const a of document.querySelectorAll('a[data-internal]')){const u=new URL(a.getAttribute('href'),location.href);u.searchParams.set('test',testKey);a.href=u.pathname+u.search+u.hash;}}
/* Codex audit 1 Jan 2027 #01: two shirt pages open in two tabs share one cart. Every change re-reads the saved cart first and
   changes only that one line, other tabs follow through the storage event, and a page brought back to the front reads it again.
   A cart the browser won't save (private mode, full storage) says so instead of losing shirts silently. */
let saveFailed=false;
function saveCart(){try{localStorage.setItem(CART_KEY,JSON.stringify({roundId:ROUND&&ROUND.id,items:cart}));saveFailed=false;}catch(e){saveFailed=true;}}
function loadCart(){try{const v=JSON.parse(localStorage.getItem(CART_KEY)||'null');if(v&&ROUND&&(v.roundId===ROUND.id||(CONFIG&&CONFIG.rolling))&&Array.isArray(v.items))cart=v.items.filter(i=>{const p=product(i.product);return p&&p.fit===i.fit&&p.sizes.includes(i.size)&&p.prices[i.sleeve]&&Number.isSafeInteger(i.qty)&&i.qty>0&&i.qty<100;});}catch(e){cart=[];}}
function qtyOf(p,sleeve,size){const i=cart.find(i=>i.product===p&&i.sleeve===sleeve&&i.size===size);return i?i.qty:0;}
const MAX_QTY=99;
function setQty(p,sleeve,size,qty){if(!saveFailed)loadCart();qty=Math.max(0,Math.min(MAX_QTY,qty));const pr=product(p);const i=cart.find(i=>i.product===p&&i.sleeve===sleeve&&i.size===size);if(i){if(qty)i.qty=qty;else cart.splice(cart.indexOf(i),1);}else if(qty)cart.push({product:p,fit:pr.fit,sleeve,size,qty});saveCart();render();}
/* +/− work from the newest saved amount of that line, not the number this tab read when it opened. */
function addQty(p,sleeve,size,delta){if(!saveFailed)loadCart();setQty(p,sleeve,size,qtyOf(p,sleeve,size)+delta);}
function refreshCart(){if(!CONFIG||!ROUND||saved||saveFailed)return;loadCart();render();} /* a cart this browser couldn't save lives only in this tab: never swap it for an older saved one (Codex #141) */
window.addEventListener('storage',e=>{if(e.key===CART_KEY||e.key===null)refreshCart();});
window.addEventListener('pageshow',e=>{if(e.persisted)refreshCart();});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshCart();});
function calculate(delivery){const subtotal=cart.reduce((n,i)=>n+i.qty*product(i.product).prices[i.sleeve],0);const shipping=delivery==='ship'?ROUND.shipping:0;return{subtotal,shipping,total:subtotal+shipping,pieces:cart.reduce((n,i)=>n+i.qty,0)};}
/* ตารางไซส์ −/+ ของรุ่นนี้ (เหมือนหน้า Drop 03 เดิม) */
function buildMatrix(p){
 const box=$('products');if(!box)return;box.replaceChildren();
 for(const sleeve of ['short','long']){if(!p.prices[sleeve])continue;
  const card=el('section','product'),title=el('div','product-title');title.append(el('h3','',(sleeve==='short'?'เสื้อแขนสั้น':'เสื้อแขนยาว')),el('span','price',money(p.prices[sleeve])));
  const grid=el('div','qty-grid');
  for(const size of p.sizes){const row=el('div','qty-label'),step=el('span','qty-stepper'),minus=el('button','qty-btn','−'),plus=el('button','qty-btn','+'),out=el('input');
   minus.type=plus.type='button';out.type='number';out.readOnly=true;out.id='qty-'+p.id+'-'+sleeve+'-'+size;out.setAttribute('aria-label',p.name+' '+sleeveName(sleeve)+' ไซส์ '+size+' จำนวน');
   minus.setAttribute('aria-label','ลด '+sleeveName(sleeve)+' ไซส์ '+size);plus.setAttribute('aria-label','เพิ่ม '+sleeveName(sleeve)+' ไซส์ '+size);
   minus.onclick=()=>addQty(p.id,sleeve,size,-1);plus.onclick=()=>addQty(p.id,sleeve,size,1);plus.dataset.plus='1';
   step.append(minus,out,plus);row.append(el('span','',size),step);grid.append(row);}
  card.append(title,grid);box.append(card);}
}
function buildDelivery(){const box=$('delivery');if(!box)return;for(const n of [...box.querySelectorAll('label')])n.remove();const defs={city:['นัดรับในเมืองเชียงราย','ไม่มีค่าส่ง'],event:['รับที่งาน '+(ROUND.eventName||CONFIG.eventName||'กิจกรรม NORX'),'ไม่มีค่าส่ง'],ship:['จัดส่ง',money(ROUND.shipping)+' ต่อออเดอร์ · ซื้อหลายรุ่นส่งรวมพัสดุเดียว']};for(const d of ROUND.deliveries){const [name,sub]=defs[d];const label=el('label','delivery-choice'),input=el('input');input.type='radio';input.name='delivery';input.value=d;input.required=true;const span=el('span');span.append(el('strong','',name),el('small','',sub+(ROUND.readyText&&d!=='ship'?' · '+ROUND.readyText:'')));label.append(input,span);box.append(label);}}
function shipNote(){const d=ROUND.deliveries||[],t=[];if(d.includes('ship'))t.push('ค่าส่ง '+money(ROUND.shipping)+' ต่อออเดอร์');if(d.includes('city'))t.push('นัดรับในเมืองเชียงรายไม่มีค่าส่ง');if(d.includes('event'))t.push('รับที่งาน '+(ROUND.eventName||CONFIG.eventName||'กิจกรรม NORX')+' ไม่มีค่าส่ง');return t.join(' · ');}
/* Design System V1: the shirt page bar asks to pick a size while nothing is picked; the cart shows its empty state while it is empty. */
let barIdle=false,barWatch=false;
/* While nothing is picked, the bar stays out of the way when the shirt photo, the page's own "เลือกไซส์และจำนวน" button or the order box is on screen (short screens too, Codex QA P3-02). */
function watchBar(){if(barWatch||!('IntersectionObserver' in window))return;barWatch=true;const bar=$('mobileBar'),seen=new Set(),targets=[document.querySelector('.hero figure'),document.querySelector('.hero-actions'),$('order')].filter(Boolean);const io=new IntersectionObserver(es=>{for(const e of es)e.isIntersecting?seen.add(e.target):seen.delete(e.target);barIdle=seen.size>0;if(bar)bar.classList.toggle('is-idle',barIdle&&bar.dataset.pick==='1');},{rootMargin:'0px 0px -80px 0px'});for(const t of targets)io.observe(t);}
function barLink(pieces){const a=document.querySelector('[data-bar-go]');if(!a)return;if(!a.dataset.goText){a.dataset.goText=a.textContent;a.dataset.goHref=a.getAttribute('href');}const pick=!pieces;a.textContent=pick?'เลือกไซส์และจำนวน':a.dataset.goText;a.setAttribute('href',pick?'#order':a.dataset.goHref);a.classList.toggle('bar-pick',pick);const bar=$('mobileBar');if(bar){bar.dataset.pick=pick?'1':'';bar.classList.toggle('is-idle',pick&&barIdle);}watchBar();}
let lastPieces=0;
function emptyState(pieces){const box=$('cartEmpty');if(!box)return;const had=lastPieces,empty=!pieces&&!saved;lastPieces=pieces;box.hidden=!empty;for(const id of ['cartHead','order'])if($(id))$(id).hidden=empty;document.body.classList.toggle('is-cart-empty',empty);if($('mobileBar'))$('mobileBar').hidden=empty||saved;const f=document.activeElement;if(empty&&had&&(!f||f===document.body||($('order')&&$('order').contains(f)))){const h=box.querySelector('h1');if(h)h.focus({preventScroll:false});}}
/* Codex audit #18: at 99 of one line the + button stops, and the page says why and what to do instead. */
function atMax(btn,q){if(!btn||!btn.dataset)return;const full=q>=MAX_QTY;btn.disabled=full;if(full)btn.setAttribute('aria-describedby','qtyLimit');else btn.removeAttribute('aria-describedby');}
function note(id,anchor,text,show){let n=$(id);if(!n&&show&&anchor){n=el('p','shop-note',text);n.id=id;n.setAttribute('role','status');anchor.after(n);}if(n){n.hidden=!show;if(show)n.textContent=text;}}
function limitNote(show){note('qtyLimit',$('products')||$('cartItems'),'สูงสุด '+MAX_QTY+' ตัวต่อรายการ หากต้องการมากกว่านี้ ทักเพจ NORX',show);}
function storeNote(){note('storeFail',$('products')||$('cartItems'),'เบราว์เซอร์นี้ไม่ยอมเก็บตะกร้า เสื้อที่เลือกจะหายเมื่อปิดหน้านี้ ลองปิดโหมดส่วนตัว หรือสั่งจบในหน้านี้',saveFailed);}
function render(){
 if(!CONFIG||!ROUND)return;
 const bill=calculate(deliveryMethod());
 for(const b of document.querySelectorAll('[data-cart-count]'))b.textContent=String(bill.pieces);barLink(bill.pieces);emptyState(bill.pieces);
 if(PAGE.product){const p=product(PAGE.product);if(p)for(const s of ['short','long'])for(const z of p.sizes){const i=$('qty-'+p.id+'-'+s+'-'+z);if(i){const q=qtyOf(p.id,s,z);i.value=String(q);i.previousSibling.disabled=!q;atMax(i.nextSibling,q);}}}
 limitNote(cart.some(i=>i.qty>=MAX_QTY));storeNote();
 const list=$('cartItems');if(!list)return;
 /* Codex audit #09: the list is drawn again after each +/−; the button that was pressed keeps the keyboard focus. */
 const f=document.activeElement,was=f&&list.contains(f)&&f.dataset.key?{key:f.dataset.key,act:f.dataset.act,idx:[...list.querySelectorAll('[data-act="'+f.dataset.act+'"]')].indexOf(f)}:null;
 list.replaceChildren();
 if(!cart.length)list.append(el('p','empty','ยังไม่มีเสื้อในตะกร้า'));
 const order=i=>[CONFIG.products.findIndex(p=>p.id===i.product),i.sleeve==='short'?0:1,product(i.product).sizes.indexOf(i.size)];
 for(const i of cart.slice().sort((a,b)=>{const x=order(a),y=order(b);return x[0]-y[0]||x[1]-y[1]||x[2]-y[2];})){const p=product(i.product),key=[i.product,i.sleeve,i.size].join('|'),row=el('div','cart-item'),label=el('span','',(p.short||p.name)+' · '+sleeveName(i.sleeve)+' · '+i.size+' × '+i.qty),right=el('span','cart-right'),del=el('button','link-btn','ลบ');del.type='button';del.dataset.key=key;del.dataset.act='del';del.setAttribute('aria-label','ลบ '+label.textContent);del.onclick=()=>setQty(i.product,i.sleeve,i.size,0);if(PAGE.checkout){const st=el('span','qty-stepper'),m=el('button','qty-btn','−'),q=el('b','',String(i.qty)),a=el('button','qty-btn','+');m.type=a.type='button';m.dataset.key=a.dataset.key=key;m.dataset.act='minus';a.dataset.act='plus';m.setAttribute('aria-label','ลด '+label.textContent);a.setAttribute('aria-label','เพิ่ม '+label.textContent);m.onclick=()=>addQty(i.product,i.sleeve,i.size,-1);a.onclick=()=>addQty(i.product,i.sleeve,i.size,1);atMax(a,i.qty);st.append(m,q,a);right.append(st);}right.append(el('b','',money(p.prices[i.sleeve]*i.qty)),del);row.append(label,right);list.append(row);}
 if(was){const sel=(k,a)=>list.querySelector('[data-key="'+CSS.escape(k)+'"][data-act="'+a+'"]');let go=sel(was.key,was.act);if(go&&go.disabled)go=sel(was.key,was.act==='plus'?'minus':'plus')||sel(was.key,'del');if(!go){const peers=[...list.querySelectorAll('[data-act="'+was.act+'"]')];go=peers[Math.min(was.idx,peers.length-1)]||null;}if(go)go.focus({preventScroll:true});}
 $('subtotal').textContent=money(bill.subtotal);const cb=$('checkoutBtn');if(cb){cb.setAttribute('aria-disabled',String(!bill.pieces));cb.style.opacity=bill.pieces?'':'.45';}
 if($('mobileTotal'))$('mobileTotal').textContent=money(PAGE.checkout?bill.total:bill.subtotal);if($('mobileCount'))$('mobileCount').textContent=bill.pieces?'ตะกร้า '+bill.pieces+' ตัว':'ตะกร้าว่าง';
 if(!$('shipping'))return;$('shipping').textContent=deliveryMethod()?money(bill.shipping):'เลือกวิธีรับ';$('total').textContent=money(bill.total);

 const ship=deliveryMethod()==='ship';$('addressField').hidden=!ship;$('address').required=ship;$('pickupNote').hidden=!['city','event'].includes(deliveryMethod());
}
function showError(m){$('formError').hidden=false;$('formError').textContent=m;}
function fail(e){busy=false;if(window.NORX_BOT)window.NORX_BOT.reset();$('orderFields').disabled=false;$('submitButton').textContent='ลองบันทึกอีกครั้ง';showError((e&&e.message)||'ยังยืนยันการบันทึกไม่ได้ กรุณาลองบันทึกอีกครั้งก่อนโอนเงิน');}
function success(r){saved=true;busy=false;$('orderFields').disabled=true;$('submitButton').textContent='บันทึกแล้ว';$('savedCustomer').textContent='ชื่อผู้สั่งซื้อ: '+r.name;$('savedOrder').textContent='เลขออเดอร์ '+r.id+' · '+r.items.map(i=>{const p=product(i.product);return (p?p.short:i.product)+' '+sleeveName(i.sleeve)+' '+i.size+' × '+i.qty;}).join(', ');$('payTotal').textContent=money(r.total);$('payDue').textContent=thDate(r.paymentDue);cart=[];saveCart();render();$('payment').hidden=false;if($('mobileBar'))$('mobileBar').hidden=true;$('payment').scrollIntoView({behavior:'smooth',block:'start'});if(r.payment&&window.NORX_PAY_RENDER){try{window.NORX_PAY_RENDER(r);}catch(e){}}}
function closed(msg,badge){for(const b of document.querySelectorAll('[data-open-badge]'))b.textContent=badge||'ปิดรับพรีออเดอร์';const a=$('availability');if(a){a.hidden=false;a.textContent=msg;}if($('orderFields'))$('orderFields').disabled=true;if($('mobileBar'))$('mobileBar').hidden=true;}
function wireForm(){
 const form=$('orderForm');if(!form)return;
 $('delivery').addEventListener('change',render);
 form.addEventListener('submit',e=>{e.preventDefault();if(saved||busy||!ROUND)return;try{
  if(!cart.length)throw new Error('กรุณาเลือกเสื้ออย่างน้อย 1 ตัว');
  const name=$('customerName').value.trim();if(name.length<2)throw new Error('กรุณากรอกชื่อ - นามสกุล');
  const phone=$('phone').value.replace(/[\s()-]/g,'');if(!/^0[0-9]{8,9}$/.test(phone))throw new Error('กรุณาตรวจสอบเบอร์โทรศัพท์ 9–10 หลัก');
  if(!deliveryMethod())throw new Error('กรุณาเลือกวิธีรับสินค้า');
  if(deliveryMethod()==='ship'&&($('address').value.trim().length<15||!/(^|\D)[0-9]{5}(\D|$)/.test($('address').value)))throw new Error('กรุณากรอกที่อยู่พร้อมรหัสไปรษณีย์ 5 หลัก');
  if(!$('preorder').checked||!$('sizing').checked||!$('privacy').checked)throw new Error('กรุณาติ๊กยอมรับเงื่อนไขทั้ง 3 ข้อ');
  const bill=calculate(deliveryMethod());
  const payload={roundId:ROUND.id,name,phone,delivery:deliveryMethod(),address:deliveryMethod()==='ship'?$('address').value:'',items:cart.map(i=>({product:i.product,fit:i.fit,sleeve:i.sleeve,size:i.size,qty:i.qty})),preorder:true,sizing:true,privacy:true,website:$('website').value,expectedTotal:bill.total};
  const sig=JSON.stringify(payload);if(sig!==lastSignature){requestId=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():String(Date.now())+Math.random().toString(16).slice(2).padEnd(16,'0');lastSignature=sig;}payload.requestId=requestId;if(testKey)payload.testKey=testKey;
  const BOT=window.NORX_BOT;if(BOT&&BOT.on()&&!BOT.token())throw new Error(BOT.waitMessage());
  busy=true;$('orderFields').disabled=true;$('submitButton').textContent='กำลังบันทึก…';$('formError').hidden=true;
  fetch(API,{method:'POST',body:JSON.stringify({action:'submit',order:payload,turnstile:BOT&&BOT.on()?BOT.token():undefined})}).then(r=>r.json()).then(res=>{if(res&&res.ok===true)success(res);else fail(new Error(res&&res.error));}).catch(()=>fail());
 }catch(err){showError(err.message);}});
 $('copyAccount').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('bankAccount').textContent.replace(/\D/g,''));$('copyStatus').textContent='คัดลอกเลขบัญชีแล้ว';}catch(e){$('copyStatus').textContent='แตะค้างที่เลขบัญชีด้านบนเพื่อคัดลอก';}});
}
/* นับถอยหลัง: ก่อนเปิด = เวลาที่เหลือก่อนเปิดรับ · ระหว่างเปิด = เวลาที่เหลือก่อนปิดรับ */
let cdTimer=null,skew=0;
function countdown(target,label,note){
 if(cdTimer)clearInterval(cdTimer);
 const boxes=[];for(const b of document.querySelectorAll('[data-open-badge]')){let c=b.nextElementSibling;if(!c||!c.classList.contains('countdown')){c=el('div','countdown');c.setAttribute('role','timer');b.after(c);}c.hidden=!target;boxes.push(c);}
 if(!target)return;
 const t=Date.parse(target),pad=n=>String(n).padStart(2,'0');
 const tick=()=>{let ms=Math.max(0,t-(Date.now()+skew));const d=Math.floor(ms/864e5),h=Math.floor(ms/36e5)%24,m=Math.floor(ms/6e4)%60,sec=Math.floor(ms/1e3)%60;
  for(const c of boxes){c.replaceChildren(el('span','cd-label',label));const row=el('span','cd-row');for(const [v,u] of [[d,'วัน'],[pad(h),'ชม.'],[pad(m),'นาที'],[pad(sec),'วินาที']]){const u2=el('span','cd-unit');u2.append(el('b','',String(v)),el('small','',u));row.append(u2);}c.append(row);if(note)c.append(el('span','cd-note',note));}
  if(ms<=0)clearInterval(cdTimer);};
 tick();cdTimer=setInterval(tick,1000);
}
function start(data){
 if(!data||data.ok!==true)throw new Error(data&&data.error||'ระบบสั่งซื้อยังไม่พร้อม');
 CONFIG=data;skew=data.serverNow-Date.now();if(PAGE.checkout&&window.NORX_BOT)window.NORX_BOT.init(data.turnstileSiteKey);const round=data.round,canTest=!data.testOnly||!!testKey,show=round||data.nextRound;
 for(const n of document.querySelectorAll('[data-price]')){const p=product(n.dataset.price);n.textContent=p?['short','long'].filter(s=>p.prices[s]).map(s=>sleeveName(s)+' '+money(p.prices[s])).join(' · '):'';}
 /* Design System V1 (26 Dec 2026): size range, lowest price and the delivery line come from the catalog, never typed in the page. */
 for(const n of document.querySelectorAll('[data-size-range]')){const p=product(n.dataset.sizeRange);if(p&&p.sizes.length)n.textContent=p.sizes[0]+'–'+p.sizes[p.sizes.length-1];}
 for(const n of document.querySelectorAll('[data-price-from]')){const p=product(n.dataset.priceFrom),v=p?['short','long'].map(s=>p.prices[s]).filter(Boolean):[];n.textContent=v.length?'เริ่มต้น '+money(Math.min(...v)):'';}
 if(show){for(const [id,k] of [['tOpen','opensAt'],['tClose','closesAt'],['tDue','paymentDue']])if($(id))$(id).textContent=thDate(show[k]);if(data.rolling){const lab=(id,t)=>{const e=$(id),b=e&&e.parentNode.querySelector('b');if(b)b.textContent=t;};lab('tOpen','สั่งได้');if($('tOpen'))$('tOpen').textContent='ทุกวัน · สั่งหลังตัดยอด เข้ารอบถัดไป';lab('tClose','ตัดยอดรอบนี้');}}
 if(!round||!canTest){const nx=data.nextRound&&canTest?data.nextRound:null;if(nx){countdown(nx.opensAt,'เปิดรับในอีก');closed('ยังไม่ถึงเวลาเปิดรับ · '+nx.name+' เปิดรับ '+thDate(nx.opensAt)+' หน้านี้จะเปิดให้สั่งเองเมื่อถึงเวลา','เปิดรับ '+thDate(nx.opensAt));const w=Date.parse(nx.opensAt)-data.serverNow+1500;if(w>0&&w<2147483647)setTimeout(()=>fetch(API).then(r=>r.json()).then(start).catch(()=>location.reload()),w);}else{countdown(null);closed('ขณะนี้ยังไม่เปิดรับพรีออเดอร์ ติดตามรอบถัดไปได้ที่เพจ NORX');}return;}
 ROUND=round;for(const n of document.querySelectorAll('[data-ship-note]'))n.textContent=shipNote();for(const b of document.querySelectorAll('[data-open-badge]'))b.textContent=data.rolling?round.name+' · สั่งได้ทุกวัน · ตัดยอด '+thDate(round.closesAt):round.name+' · เปิดรับถึง '+thDate(round.closesAt);countdown(round.closesAt,data.rolling?'ตัดยอดรอบนี้ในอีก':'ปิดรับในอีก',data.rolling?[round.readyText,'สั่งหลังตัดยอด เข้ารอบถัดไปอัตโนมัติ'].filter(Boolean).join(' · '):'');
 if($('testNote'))$('testNote').hidden=!data.testOnly;
 loadCart();
 if(PAGE.product&&product(PAGE.product))buildMatrix(product(PAGE.product));
 if($('orderForm')){$('dueText').textContent=thDate(round.paymentDue);$('readyText').textContent=round.readyText?' '+round.readyText:'';$('bankName').textContent=data.bank.name;$('bankAccount').textContent=data.bank.account;$('bankHolder').textContent=data.bank.holder;buildDelivery();$('orderFields').disabled=false;}
 if($('availability'))$('availability').hidden=true;if($('mobileBar'))$('mobileBar').hidden=false;
 render();
 const left=Date.parse(round.closesAt)-data.serverNow;if(left>0&&left<2147483647)setTimeout(()=>{if(saved)return;if(data.rolling){setTimeout(()=>fetch(API).then(r=>r.json()).then(start).catch(()=>location.reload()),2500);return;}ROUND=null;countdown(null);closed('ปิดรับรอบนี้แล้ว ติดตามรอบถัดไปที่เพจ NORX');},left);
}
for(const link of document.querySelectorAll('a[href^="#"]'))link.addEventListener('click',ev=>{const t=document.getElementById(link.getAttribute('href').slice(1));if(t){ev.preventDefault();t.scrollIntoView({behavior:'smooth',block:'start'});if(link.classList.contains('norx-skip'))t.focus({preventScroll:true});}});
const lookbook=$('lookbook');
if(lookbook)lookbook.addEventListener('toggle',()=>{const c=$('lookbookContent'),s=$('lookbookStatus');if(!lookbook.open||c.firstElementChild)return;s.hidden=false;s.textContent='กำลังโหลดภาพ…';fetch(PAGE.lookbook).then(r=>{if(!r.ok)throw 0;return r.text();}).then(h=>{c.innerHTML=h;s.hidden=true;}).catch(()=>{s.textContent='โหลดภาพไม่สำเร็จ ลองพับแล้วเปิดอีกครั้ง';});});
keepTest();wireForm();
const cbtn=$('checkoutBtn');if(cbtn)cbtn.addEventListener('click',e=>{if(!cart.length){e.preventDefault();const a=$('availability');if(a&&ROUND){a.hidden=false;a.textContent='ยังไม่มีเสื้อในตะกร้า กด + เลือกไซส์ก่อน';}}});
/* Codex audit #02: the address goes with an order only when it is sent by post. What was typed stays in the box, in case
   the buyer switches back to จัดส่ง. */
/* Codex QA round 1 (P2-02): a round list that can't be loaded is not a closed round. No checkout steps until it loads,
   a retry and a way back to the shop; the saved cart in this browser stays as it is. */
function unavailable(){document.body.classList.add('shop-down');countdown(null);for(const b of document.querySelectorAll('[data-open-badge]'))b.textContent='โหลดข้อมูลรอบไม่ได้';if($('orderFields'))$('orderFields').disabled=true;if($('mobileBar'))$('mobileBar').hidden=true;const a=$('availability');if(!a)return;const had=a.contains(document.activeElement);a.hidden=false;a.replaceChildren(el('span','shop-down-t',cartHas()?'ตอนนี้โหลดข้อมูลรอบพรีออเดอร์ไม่ได้ เสื้อที่เลือกไว้ยังอยู่ในตะกร้า':'ตอนนี้โหลดข้อมูลรอบพรีออเดอร์ไม่ได้'));if(document.querySelector('.ds-round, .hub-hero, #orderForm')){const row=el('div','shop-retry'),r=el('button','btn','ลองอีกครั้ง'),back=el('a','btn alt','กลับหน้าร้าน');r.type='button';back.href='/#shop';r.onclick=()=>{r.disabled=true;r.textContent='กำลังโหลด…';load();};row.append(r);if(PAGE.checkout)row.append(back);a.append(row);if(had)r.focus();}}
function cartHas(){try{const v=JSON.parse(localStorage.getItem(CART_KEY)||'null');return !!(v&&Array.isArray(v.items)&&v.items.length);}catch(e){return false;}}
function load(){return fetch(API).then(r=>r.json()).then(d=>{document.body.classList.remove('shop-down');start(d);}).catch(err=>{unavailable();console.error(err);});}
load();
})();
