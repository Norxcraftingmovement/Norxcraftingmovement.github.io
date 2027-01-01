// [Claude] Codex web audit 1 Jan 2027 #03, #10, #11: filters, search, counts and the CSV cover the WHOLE list, not the newest page.
import test from "node:test";
import assert from "node:assert/strict";
import * as svc from "../src/orders-service.mjs";
import * as core from "../src/orders-core.mjs";
import worker from "../src/orders-admin-worker.mjs";
import {setupV1,orderInput,NOW,call} from "./helpers/orders-env.mjs";
const S=core.STATUS;
// Copies order `fromId` n times, each older than the last (SYNTHETIC names), with its shirt lines.
function clone(sqlite,fromNo,n,{name=i=>"สมมติ "+i,isTest=0,cancel=false}={}){
  const src=sqlite.prepare("SELECT * FROM orders WHERE order_no=?").get(fromNo);
  const cols=Object.keys(src).filter(c=>c!=="id");
  const ins=sqlite.prepare(`INSERT INTO orders(${cols.join(",")}) VALUES (${cols.map(()=>"?").join(",")})`);
  const items=sqlite.prepare("SELECT * FROM order_items WHERE order_id=?").all(src.id);
  const icols=items.length?Object.keys(items[0]).filter(c=>c!=="id"&&c!=="order_id"):[];
  const iins=icols.length&&sqlite.prepare(`INSERT INTO order_items(order_id,${icols.join(",")}) VALUES (?,${icols.map(()=>"?").join(",")})`);
  const out=[];
  for(let i=1;i<=n;i++){
    const no="NORX-CL"+String(i).padStart(5,"0");
    const v=cols.map(c=>({order_no:no,request_key:null,tracking_token_hash:null,legacy_ref:null,fingerprint:null,import_hash:null,customer_name:name(i),is_test:isTest,
      created_at:new Date(Date.parse("2026-11-01T00:00:00Z")-i*60000).toISOString(),
      ...(cancel?{fulfillment_status:"cancelled",payment_status:"cancelled"}:{})})[c]??(c in {request_key:1,tracking_token_hash:1,legacy_ref:1,fingerprint:1,import_hash:1}?null:src[c]));
    const id=ins.run(...v).lastInsertRowid;
    for(const it of items)iins.run(id,...icols.map(c=>it[c]));
    out.push(no);
  }
  return out;
}
const mk=(env,o={})=>svc.submitOrder(env,orderInput({expectedTotal:980,...o}),{now:NOW});

test("#11 search, status and step are applied before the page limit; the oldest of 501 is found and keeps its shirt lines",async()=>{
  const {env,sqlite}=await setupV1();const r=await mk(env);
  const nos=clone(sqlite,r.id,501);const oldest=nos.at(-1);
  assert.equal((await svc.listOrders(env,{})).length,200);
  const hit=await svc.listOrders(env,{q:"CL00501"});
  assert.deepEqual(hit.map(o=>o.id),[oldest]);
  assert.ok(hit[0].items.length>0,"an old order still shows its shirts");
  assert.equal(await svc.countOrders(env,{}),502);
  assert.equal((await svc.listOrders(env,{limit:500,offset:500})).length,2);
});
test("#03 the status filter finds a cancelled order that sits behind 250 newer unpaid ones",async()=>{
  const {env,sqlite}=await setupV1();const old=await mk(env);
  await svc.changeStatus(env,"adm",{orderNo:old.id,from:S.PENDING,to:S.CANCEL,now:NOW});
  sqlite.prepare("UPDATE orders SET created_at='2026-01-01T00:00:00.000Z' WHERE order_no=?").run(old.id);
  const live=await mk(env);clone(sqlite,live.id,250);
  assert.deepEqual((await svc.listOrders(env,{status:S.CANCEL})).map(o=>o.id),[old.id]);
  assert.equal(await svc.countOrders(env,{status:S.CANCEL}),1);
  assert.equal(await svc.countOrders(env,{step:"open"}),251);
  assert.equal(await svc.countOrders(env,{step:"done"}),1);
  // Same rule as the core: every legacy status the SQL gives equals core.toLegacy for that order.
  for(const o of await svc.listOrders(env,{limit:500}))assert.equal(o.status,core.toLegacy(o.paymentStatus,o.fulfillmentStatus));
});
test("#10 CSV holds only what was asked: search, step, no test orders; and every matching order past 500",async()=>{
  const {env,sqlite}=await setupV1();
  const a=await mk(env,{name:"ลูกค้า เอ สมมติ"});const b=await mk(env,{name:"ลูกค้า บี สมมติ",delivery:"ship",address:"99/9 ถนนสมมติ ตำบลสมมติ จังหวัดสมมติ 50000",expectedTotal:1030});
  const t=await mk(env,{name:"รายการ ทดสอบ"});sqlite.prepare("UPDATE orders SET is_test=1 WHERE order_no=?").run(t.id);
  const rows=csv=>csv.trimEnd().split("\r\n").length-1;
  const onlyA=await svc.ordersCsv(env,"adm",{q:"เอ",includeTest:false});
  assert.equal(rows(onlyA),1);assert.match(onlyA,new RegExp(a.id));assert.ok(!onlyA.includes(b.id)&&!onlyA.includes("99/9"),"B's name and address stay out");
  const noTest=await svc.ordersCsv(env,"adm",{includeTest:false});assert.ok(!noTest.includes(t.id));assert.equal(rows(noTest),2);
  assert.equal(rows(await svc.ordersCsv(env,"adm",{step:"done",includeTest:false})),0);
  clone(sqlite,a.id,520);
  assert.equal(rows(await svc.ordersCsv(env,"adm",{includeTest:false})),522);
  const log=JSON.parse(sqlite.prepare("SELECT after j FROM audit_log WHERE action='export.orders' ORDER BY id DESC LIMIT 1").get()?.j??"{}");
  assert.equal(log.rows,522);
});
test("#10/#11 admin API: total, offset and the CSV route pass search and step through",async()=>{
  const {env,sqlite,ctx}=await setupV1();
  const a=await mk(env,{name:"ลูกค้า เอ สมมติ"});await mk(env,{name:"ลูกค้า บี สมมติ"});clone(sqlite,a.id,3);
  const res=await (await call(worker,env,ctx,"/api/admin/orders?includeTest=0&limit=2")).json();
  assert.equal(res.total,5);assert.equal(res.orders.length,2);
  const page2=await (await call(worker,env,ctx,"/api/admin/orders?includeTest=0&limit=2&offset=4")).json();assert.equal(page2.orders.length,1);
  const csv=await (await call(worker,env,ctx,"/api/admin/orders/export.csv?includeTest=0&q="+encodeURIComponent("บี"))).text();
  assert.equal(csv.trimEnd().split("\r\n").length,2);assert.match(csv,/ลูกค้า บี/);assert.ok(!csv.includes("ลูกค้า เอ"));
  // Codex review on #142: a queue (e.g. slips to check) limits the file the same way it limits the count
  const b=(await svc.listOrders(env,{q:"บี"}))[0].id;sqlite.prepare("UPDATE orders SET payment_status='slip_received' WHERE order_no=?").run(b);
  const qn=(await (await call(worker,env,ctx,"/api/admin/orders?includeTest=0&queue=review&limit=1")).json()).total;
  const qcsv=await (await call(worker,env,ctx,"/api/admin/orders/export.csv?includeTest=0&queue=review")).text();
  assert.equal(qn,1);assert.equal(qcsv.trimEnd().split("\r\n").length-1,qn);assert.match(qcsv,/ลูกค้า บี/);
});
