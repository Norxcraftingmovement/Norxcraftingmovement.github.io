/* [Claude] NORX click counter (12 Dec 2026). Counts a few button types and the
   tag from links like ?src=fb-1212. Stores no personal data and no cookies. */
(()=>{if(window.__norxTrack)return;window.__norxTrack=1;
const KEY='norx_src',clean=v=>(v||'').toLowerCase().replace(/[^a-z0-9_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,32);
let src='';try{src=sessionStorage.getItem(KEY)||'';}catch(e){}
const q=new URLSearchParams(location.search),tag=clean(q.get('src')||q.get('utm_source'))||(q.has('fbclid')?'facebook':'');
const send=k=>{try{const b=JSON.stringify({k,p:location.pathname.toLowerCase().slice(0,80),s:src});
if(navigator.sendBeacon)navigator.sendBeacon('/api/events/click',new Blob([b],{type:'text/plain'}));
else fetch('/api/events/click',{method:'POST',body:b,keepalive:true});}catch(e){}};
if(tag&&!src){src=tag;try{sessionStorage.setItem(KEY,src);}catch(e){}send('land');}
const kind=el=>{const t=el.closest('[data-track],a,button');if(!t)return '';
if(t.dataset.track)return t.dataset.track;
if(t.matches('.registration-submit'))return 'signup_submit';
if(t.matches('.qty-btn')&&t.textContent.trim()==='+')return 'add';
if(t.id==='checkoutBtn')return 'checkout';
if(t.id==='submitButton')return 'order_submit';
const h=t.getAttribute('href')||'';
if(/move-kids-2026\/?$/.test(h)||t.id==='event-register-cta')return 'signup_open';
if(h==='#order')return 'size_pick';
if(/instagram\.com/.test(h))return 'instagram';
if(/facebook\.com\/(profile\.php|norx)/i.test(h))return 'chat';
if(/facebook\.com/.test(h))return 'facebook';
return '';};
document.addEventListener('click',e=>{const k=e.target instanceof Element?kind(e.target):'';if(k)send(k);},{capture:true,passive:true});})();
