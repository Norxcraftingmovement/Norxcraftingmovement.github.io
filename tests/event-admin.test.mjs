import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {eventAdminFetch} from "../src/event-admin-worker.mjs";
const origin="https://norxcraftingmovement.com",root="/admin/events/";
const allow=async()=>true,deny=async()=>false;
const ref="MK-123456789ABC";
function setup(){
 const sqlite=new DatabaseSync(":memory:");
 for(const file of ["0001_move_kids.sql","0002_move_kids_roster.sql","0003_move_kids_checkins.sql","0004_move_kids_registration_control.sql"])sqlite.exec(readFileSync(new URL("../migrations/events/"+file,import.meta.url),"utf8"));
 const db={prepare(sql){const positions=[];const query=sql.replace(/\?(\d+)/g,(_,pos)=>{positions.push(Number(pos)-1);return "?"});const st=sqlite.prepare(query);const bind=(values)=>{const args=positions.map(i=>values[i]);return {first:async()=>st.get(...args),all:async()=>({results:st.all(...args)}),run:async()=>st.run(...args)}};return {...bind([]),bind:(...values)=>bind(values)}}};
 const fixture={fullName:"=FORMULA",nickname:"QA 100%",phone:"0000000000",emergencyName:"TEST CONTACT",emergencyPhone:"0000000001",emergencyRelationship:"test",age:30,experience:"new",mediaConsent:false};
 sqlite.prepare("INSERT INTO move_kids_registrations(request_key,reference,payload) VALUES(?,?,?)").run("test",ref,JSON.stringify(fixture));
 return {sqlite,env:{EVENTS_DB:db,EVENTS_REGISTRATION_OPEN:"0"}};
}
const req=(path="",init={},host=origin)=>new Request(host+root+path,init);
// [Claude] 22 Dec 2026, แมน: "เก็บเป็นไฟล์ เอาหน้าเก่าออก". The old MOVE KIDS Event Manager is retired; only the sign-up download stays.
const manager=origin+"/admin/event-manager/";
test("old page needs the owner's login, then sends them to the new events manager",async()=>{
 const {env}=setup();
 for(const path of ["","export"])assert.equal((await eventAdminFetch(req(path),env,deny)).status,403);
 assert.equal((await eventAdminFetch(req("",{},"https://unknown.workers.dev"),env,allow)).status,403);
 assert.equal(await eventAdminFetch(new Request(origin+"/cart/"),env,allow),null);
 for(const path of ["",""])assert.equal((await eventAdminFetch(req(path),env,allow)).headers.get("Location"),manager);
 const bare=await eventAdminFetch(new Request(origin+"/admin/events"),env,allow);assert.equal(bare.status,302);assert.equal(bare.headers.get("Location"),manager);
 assert.equal((await eventAdminFetch(req("",{method:"POST"}),env,allow)).status,405);
});
test("dashboard, QR, roster, check-in and sign-up switch are gone; data is kept",async()=>{
 const {env,sqlite}=setup();
 for(const path of ["roster","checkin","registration","qr"])assert.equal(await eventAdminFetch(req(path,{method:"POST"}),env,allow),null);
 assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM move_kids_registrations").get().n,1,"sign-ups are not deleted");
});
test("CSV privacy headers and spreadsheet formula protection; missing storage fails closed",async()=>{
 const {env}=setup();const r=await eventAdminFetch(req("export"),env,allow);
 assert.equal(r.status,200);assert.match(r.headers.get("Content-Disposition"),/attachment/);assert.equal(r.headers.get("Cache-Control"),"no-store");
 assert.match(await r.text(),/"'=FORMULA"/);
 assert.equal((await eventAdminFetch(req("export"),{},allow)).status,503);
 assert.equal((await eventAdminFetch(req("export",{method:"POST"}),env,allow)).status,405);
});
