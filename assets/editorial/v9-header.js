/* [Claude] v9 header, 26 Dec 2026 (แมน chose "H3 + แถบดำ"): looks the way the page draws it at the top, hides while you
 * scroll down, and comes back as a solid black bar when you scroll up (like most phone apps). It stays shown while the menu
 * is open or a link in it has keyboard focus, and its height never changes. */
(()=>{const h=document.querySelector('header.hdr');if(!h||h.classList.contains('hfx'))return;
const root=document.documentElement,cs=getComputedStyle(h),inFlow=cs.position!=='absolute'&&cs.position!=='fixed';
h.style.setProperty('--hbgc',cs.backgroundColor);h.style.setProperty('--hbgi',cs.backgroundImage);
let sp=null;if(inFlow){sp=document.createElement('div');sp.className='hdr-space';sp.setAttribute('aria-hidden','true');h.parentNode.insertBefore(sp,h);}
const size=()=>{root.style.setProperty('--hdr-h',h.offsetHeight+'px');};
size();h.classList.add('hfx');root.classList.add('hfx-on');
if('ResizeObserver'in window)new ResizeObserver(size).observe(h);else addEventListener('resize',size);
const menuBtn=h.querySelector('.mbtn'),TOP=4,MOVE=6;let last=window.scrollY||0,t=false;
const keep=()=>(menuBtn&&menuBtn.getAttribute('aria-expanded')==='true')||h.contains(document.activeElement);
const show=(solid)=>{h.classList.remove('hfx-hide');h.classList.toggle('hfx-solid',solid);};
const set=()=>{t=false;const y=window.scrollY||0,dy=y-last;
if(y<=TOP){show(false);last=y;return;}
if(keep()){show(true);last=y;return;}
if(dy>MOVE&&y>h.offsetHeight){h.classList.add('hfx-hide');last=y;}
else if(dy<-MOVE){show(true);last=y;}
else if(Math.abs(dy)>MOVE)last=y;};
addEventListener('scroll',()=>{if(!t){t=true;requestAnimationFrame(set);}},{passive:true});
h.addEventListener('focusin',()=>{if(window.scrollY>TOP)show(true);});
if(window.scrollY>TOP)show(true);})();
/* [Claude] load the click counter on every page that uses this header */
(()=>{if(document.querySelector('script[src^="/assets/track.js"]'))return;const s=document.createElement('script');s.src='/assets/track.js?v=1';s.defer=true;document.head.appendChild(s);})();
