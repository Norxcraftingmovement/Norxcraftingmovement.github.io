/* [Claude] v9 header: blends into the page at the top, fades into a solid bar as you scroll */
(()=>{const h=document.querySelector('header.hdr');if(!h||h.classList.contains('hfx'))return;
const root=document.documentElement,cs=getComputedStyle(h),inFlow=cs.position!=='absolute'&&cs.position!=='fixed';
const lum=c=>{const m=(c||'').match(/[\d.]+/g);if(!m||m.length<3||(m.length>3&&+m[3]===0))return null;return(.299*m[0]+.587*m[1]+.114*m[2])/255;};
let bg=getComputedStyle(document.body).backgroundColor;const L=lum(bg);
if(h.classList.contains('ink')){if(L===null||L<.5)bg='#EEEAE1';}else if(L===null||L>.5){bg='#161512';}
h.style.setProperty('--hsolid',bg);h.style.setProperty('--hbgc',cs.backgroundColor);h.style.setProperty('--hbgi',cs.backgroundImage);
let sp=null;if(inFlow){sp=document.createElement('div');sp.className='hdr-space';sp.setAttribute('aria-hidden','true');h.parentNode.insertBefore(sp,h);}
let anim=0;const size=()=>{if(anim||h.classList.contains('sm'))return;root.style.setProperty('--hdr-h',h.offsetHeight+'px');};
size();h.classList.add('hfx');root.classList.add('hfx-on');
if('ResizeObserver'in window)new ResizeObserver(size).observe(h);else addEventListener('resize',size);
const D=64;let t=false;
const set=()=>{t=false;const y=window.scrollY||0,p=Math.min(1,Math.max(0,y/D));h.style.setProperty('--hp',p.toFixed(3));
const sm=h.classList.contains('sm');if(!sm&&y>32){h.classList.add('sm');}else if(sm&&y<8){h.classList.remove('sm');clearTimeout(anim);anim=setTimeout(()=>{anim=0;size();},350);}};
addEventListener('scroll',()=>{if(!t){t=true;requestAnimationFrame(set);}},{passive:true});set();})();
