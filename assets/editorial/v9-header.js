/* [Claude] v9 header: blends into the page at the top, fades into a solid bar as you scroll */
(()=>{const h=document.querySelector('header.hdr');if(!h||h.classList.contains('hfx'))return;
const root=document.documentElement,cs=getComputedStyle(h),inFlow=cs.position!=='absolute'&&cs.position!=='fixed';
const lum=c=>{const m=(c||'').match(/[\d.]+/g);if(!m||m.length<3||(m.length>3&&+m[3]===0))return null;return(.299*m[0]+.587*m[1]+.114*m[2])/255;};
let bg=getComputedStyle(document.body).backgroundColor;const L=lum(bg);
if(h.classList.contains('ink')){if(L===null||L<.5)bg='#EEEAE1';}else if(L===null||L>.5){bg='#161512';}
h.style.setProperty('--hsolid',bg);h.style.setProperty('--hbgc',cs.backgroundColor);h.style.setProperty('--hbgi',cs.backgroundImage);
let sp=null;if(inFlow){sp=document.createElement('div');sp.className='hdr-space';sp.setAttribute('aria-hidden','true');h.parentNode.insertBefore(sp,h);}
const size=()=>{root.style.setProperty('--hdr-h',h.offsetHeight+'px');};
size();h.classList.add('hfx');root.classList.add('hfx-on');
if('ResizeObserver'in window)new ResizeObserver(size).observe(h);else addEventListener('resize',size);
const D=64;let t=false;
const set=()=>{t=false;const y=window.scrollY||0,p=Math.min(1,Math.max(0,y/D));h.style.setProperty('--hp',p.toFixed(3));};
addEventListener('scroll',()=>{if(!t){t=true;requestAnimationFrame(set);}},{passive:true});set();})();
/* [Claude] load the click counter on every page that uses this header */
(()=>{if(document.querySelector('script[src^="/assets/track.js"]'))return;const s=document.createElement('script');s.src='/assets/track.js?v=1';s.defer=true;document.head.appendChild(s);})();
/* [Claude] 19 Dec 2026 (แมน): NORX is meant to be added to the Home Screen and used as an app, where there is no browser Back.
   Only in that mode, the header gets one "ย้อนกลับ" button: back like the browser, or to the homepage when there is nowhere to go back to. */
(()=>{let s=false;try{/* preview sites only: ?app=1 shows the button to check it without a Home Screen icon */if(/\.workers\.dev$/.test(location.hostname)){if(new URLSearchParams(location.search).has('app'))sessionStorage.setItem('norx-app-test','1');s=sessionStorage.getItem('norx-app-test')==='1';}s=s||navigator.standalone===true||matchMedia('(display-mode: standalone)').matches||matchMedia('(display-mode: fullscreen)').matches;}catch(e){}
if(!s)return;const add=()=>{const i=document.querySelector('header.hdr .in');if(!i||i.querySelector('.app-back'))return;
let here=false;try{here=!!document.referrer&&new URL(document.referrer).origin===location.origin;}catch(e){}
const can=here&&history.length>1;if(!can&&location.pathname==='/')return;
const b=document.createElement('button');b.type='button';b.className='hb app-back';b.textContent='ย้อนกลับ';
b.addEventListener('click',()=>{if(can)history.back();else location.href='/';});i.prepend(b);};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',add);else add();})();
