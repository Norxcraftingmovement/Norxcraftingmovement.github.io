/* [Claude] Cart count for script-free pages (help). Reads the saved cart in this browser only.
   No network calls: it never loads the shop or the orders API. */
(function(){
  'use strict';
  var n=0;
  try{
    var v=JSON.parse(localStorage.getItem('norx-cart-v2')||'null');
    if(v&&Array.isArray(v.items))for(var i=0;i<v.items.length;i++){var q=v.items[i]&&v.items[i].qty;if(typeof q==='number'&&q%1===0&&q>0&&q<100)n+=q;}
  }catch(e){n=0;}
  var els=document.querySelectorAll('[data-cart-count]');
  for(var j=0;j<els.length;j++)els[j].textContent=String(n);
})();
