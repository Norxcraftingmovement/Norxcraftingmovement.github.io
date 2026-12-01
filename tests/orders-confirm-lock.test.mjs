import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../admin-ui/orders-app.mjs',import.meta.url),'utf8');
function fixture({fail=false}={}) {
  const elements=new Map();let opens=0,writes=0,release;
  const gate=new Promise(r=>release=r);
  const $=id=>{if(!elements.has(id))elements.set(id,{value:'',open:false,textContent:'',hidden:false});return elements.get(id);};
  $('dlg').showModal=()=>{$('dlg').open=true;opens++;};
  $('dlg').close=()=>{$('dlg').open=false;queueMicrotask(()=>$('dlg').onclose?.());};
  const context=vm.createContext({$,Promise,Number,encodeURIComponent,btnLabel:()=> 'รับเงินและส่งมอบ',baht:String,msg:e=>e.message,notice:()=>{},api:async()=>{writes++;await gate;if(fail)throw Error('rejected');},load:async()=>{}});
  vm.runInContext(source.slice(source.indexOf('let askExtra'),source.indexOf('async function load'))+source.slice(source.indexOf('async function move'),source.indexOf('// ---- Auto refresh'))+'\nthis.move=move;this.roundOp=roundOp;',context);
  const order={id:'TEST-LOCK',status:'จ่ายหน้างาน',total:1040};
  const confirm=()=>{$('dlgInput').value='1040';$('dlgForm').onsubmit({preventDefault(){}});};
  return {$,context,order,confirm,release,get opens(){return opens;},get writes(){return writes;}};
}
for(const fail of [false,true])test('second click cannot reopen stale action during '+(fail?'failed':'successful')+' payment',async()=>{
  const f=fixture({fail});const first=f.context.move(f.order,'ส่งมอบแล้ว');f.confirm();await Promise.resolve();
  await f.context.move(f.order,'ชำระแล้ว');assert.equal(f.opens,1);assert.equal(f.writes,1);assert.equal(f.$('dlg').open,false);
  f.release();await first;
  const next=f.context.move(f.order,'ส่งมอบแล้ว');assert.equal(f.opens,2);f.$('dlgNo').onclick();await next;assert.equal(f.writes,1);
});
test('validation and cancellation release no payment and allow a fresh dialog',async()=>{
  const f=fixture();const first=f.context.move(f.order,'ส่งมอบแล้ว');f.$('dlgInput').value='1';f.$('dlgForm').onsubmit({preventDefault(){}});assert.equal(f.$('dlg').open,true);assert.equal(f.writes,0);
  f.$('dlgNo').onclick();await first;const next=f.context.move(f.order,'ส่งมอบแล้ว');assert.equal(f.opens,2);f.$('dlg').close();await next;
  const third=f.context.roundOp({id:'TEST',name:'TEST'},'close','test');assert.equal(f.opens,3);f.$('dlgNo').onclick();await third;assert.equal(f.writes,0);
});

test('cancel keeps confirmation locked until its queued close event finishes',async()=>{
  const f=fixture();const first=f.context.move(f.order,'ส่งมอบแล้ว');f.$('dlgNo').onclick();
  await f.context.move(f.order,'ส่งมอบแล้ว');await first;assert.equal(f.opens,1);
  const next=f.context.move(f.order,'ส่งมอบแล้ว');assert.equal(f.opens,2);
  f.confirm();await new Promise(setImmediate);assert.equal(f.writes,1);f.release();await next;
});
