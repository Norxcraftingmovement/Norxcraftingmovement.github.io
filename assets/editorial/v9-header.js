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
const menuBtn=h.querySelector('.mbtn'),TOP=4,HIDE=24,SHOW=48,FAST=1.5,WIN=120,PAUSE=400;let last=window.scrollY||0,run=0,t=false,snapT=0,trail=[];
// keep the bar while the menu is open, or while a keyboard user is on a bar link (a tap leaves focus behind, so it does not count: Codex QA 28 Dec 2026)
const kb=()=>{const a=document.activeElement;if(!a||!h.contains(a))return false;try{return a.matches(':focus-visible');}catch(e){return true;}};
const keep=()=>(menuBtn&&menuBtn.getAttribute('aria-expanded')==='true')||kb();
// iPhone (27 Dec 2026, แมน): the bar comes back already black, small wobbles and the bounce at either end are ignored.
// Like Facebook (27 Dec 2026, แมน "ตอนเลื่อนลง ขึ้น ช้าๆ หัวไม่มา ตอนเร็วๆมา"): a slow scroll up keeps the bar hidden,
// a quick flick up brings it back; at the top of the page it is always there.
const show=(solid)=>{if(h.classList.contains('hfx-hide')&&solid){h.classList.add('hfx-snap');clearTimeout(snapT);snapT=setTimeout(()=>h.classList.remove('hfx-snap'),400);}
h.classList.remove('hfx-hide');h.classList.toggle('hfx-solid',solid);};
const set=()=>{t=false;const se=document.scrollingElement||root,y=window.scrollY||0,max=se.scrollHeight-window.innerHeight,now=performance.now();
if(y<=TOP){show(false);last=y;run=0;trail=[];return;}
if(y>max+1){return;}
if(keep()){show(true);last=y;run=0;trail=[];return;}
const dy=y-last;last=y;if(!dy)return;
// a pause starts a new swipe; speed is measured only over the last 120ms, and a swipe that arrives in one jump counts as fast
// (Codex QA 28 Dec 2026: slow scroll up, stop, then a quick flick up must bring the bar back)
if((run>0)!==(dy>0)||(trail.length&&now-trail[trail.length-1][0]>PAUSE)){run=0;trail=[];}
// keep at least the step before this one, so spaced slow steps (30px every 200ms) measure as slow (Codex QA round 2, P2-01)
run+=dy;trail.push([now,y]);while(trail.length>2&&now-trail[0][0]>WIN)trail.shift();
const dt=trail.length>1?now-trail[0][0]:0,speed=dt>0?(y-trail[0][1])/dt:dy/16;
if(run>HIDE&&y>h.offsetHeight)h.classList.add('hfx-hide');
else if(run<-SHOW&&speed<-FAST)show(true);};
addEventListener('scroll',()=>{if(!t){t=true;requestAnimationFrame(set);}},{passive:true});
h.addEventListener('focusin',()=>{if(window.scrollY>TOP&&kb())show(true);});
if(window.scrollY>TOP)show(true);})();
/* [Claude] load the click counter on every page that uses this header */
(()=>{if(document.querySelector('script[src^="/assets/track.js"]'))return;
// the help page makes no network calls at all, even when opened from a tagged link (Codex QA round 2, P3-01)
if(document.body&&document.body.getAttribute('data-ds')==='help')return;const s=document.createElement('script');s.src='/assets/track.js?v=1';s.defer=true;document.head.appendChild(s);})();

/* [Claude] 27 Dec 2026: the cart icon shows its count only when something is in the cart */
(()=>{const a=document.querySelector('header.hdr a.hb:not(.mbtn)');if(!a)return;const n=a.querySelector('[data-cart-count]');if(!n)return;
const set=()=>{const v=parseInt(n.textContent,10)||0;a.classList.toggle('is-empty',v<1);};set();new MutationObserver(set).observe(n,{childList:true,characterData:true,subtree:true});})();
