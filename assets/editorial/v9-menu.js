/* [Claude] v9 mobile menu for older pages (same behaviour as home and story) */
(()=>{const b=document.querySelector('.mbtn'),m=document.getElementById('norx-menu');if(!b||!m)return;
const x=m.querySelector('.mclose');const close=()=>{m.hidden=true;b.setAttribute('aria-expanded','false');document.body.classList.remove('norx-lock');};
b.addEventListener('click',()=>{m.hidden=false;b.setAttribute('aria-expanded','true');document.body.classList.add('norx-lock');x.focus();});
x.addEventListener('click',()=>{close();b.focus();});
m.addEventListener('click',e=>{if(e.target.closest('a'))close();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!m.hidden){close();b.focus();}});
matchMedia('(min-width:1024px)').addEventListener('change',e=>{if(e.matches)close();});})();
