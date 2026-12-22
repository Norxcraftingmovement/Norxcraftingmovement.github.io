/* [Claude] v9 mobile menu, one file for every page (home and story used to carry their own copy).
 * 22 Dec 2026 (audit FE-001, แมน chose to fix it): while the menu is open the page behind it is made inert,
 * and Tab / Shift+Tab wrap inside the menu, so keyboard focus can no longer slip behind the menu. Looks the same. */
(()=>{const b=document.querySelector('.mbtn'),m=document.getElementById('norx-menu');if(!b||!m)return;
const x=m.querySelector('.mclose');let off=[];
const behind=on=>{if(!on){for(const s of off)s.inert=false;off=[];return;}
for(let n=m;n.parentElement&&n!==document.body;n=n.parentElement)for(const s of n.parentElement.children)if(s!==n&&!s.inert&&!/^(SCRIPT|STYLE|LINK)$/.test(s.tagName)){s.inert=true;off.push(s);}};
const close=()=>{m.hidden=true;behind(false);b.setAttribute('aria-expanded','false');document.body.classList.remove('norx-lock');};
b.addEventListener('click',()=>{m.hidden=false;behind(true);b.setAttribute('aria-expanded','true');document.body.classList.add('norx-lock');x.focus();});
x.addEventListener('click',()=>{close();b.focus();});
m.addEventListener('click',e=>{if(e.target.closest('a'))close();});
document.addEventListener('keydown',e=>{if(m.hidden)return;
if(e.key==='Escape'){close();b.focus();return;}
if(e.key!=='Tab')return;
const f=[...m.querySelectorAll('a[href],button:not([disabled])')].filter(n=>n.getClientRects().length);if(!f.length)return;
const a=f[0],z=f[f.length-1],at=document.activeElement,inside=m.contains(at);
if(e.shiftKey&&(at===a||!inside)){e.preventDefault();z.focus();}else if(!e.shiftKey&&(at===z||!inside)){e.preventDefault();a.focus();}});
matchMedia('(min-width:1024px)').addEventListener('change',e=>{if(e.matches&&!m.hidden)close();});})();
