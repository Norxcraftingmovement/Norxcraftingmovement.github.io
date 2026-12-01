import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {migrate,d1} from "./helpers/orders-env.mjs";
import {buildProductionSeed} from "../scripts/production-seed.mjs";
import * as svc from "../src/orders-service.mjs";

// Synthetic V1 config: same shape as the live GET config, fake receiving account.
const cfg={ok:true,testOnly:false,rolling:true,bank:{name:"TEST BANK",account:"000-0-00000-0",holder:"TEST HOLDER"},chatUrl:"https://example.test/c",pageUrl:"https://example.test/p",eventName:"TEST EVENT",
  products:[{id:"drop03",name:"HOME TERRAIN EDITION",short:"DROP 03",fit:"boxy",fitName:"ทรง Boxy",sizes:["XS","S","M"],prices:{short:490,long:590}},
            {id:"drop02",name:"WOVEN STRIDE EDITION",short:"DROP 02",fit:"regular",fitName:"ทรงปกติ",sizes:["S","M"],prices:{short:490,long:590}}]};
const fresh=()=>{const s=new DatabaseSync(":memory:");s.exec("PRAGMA foreign_keys=ON");migrate(s);return s;};

test("production seed fills a fresh DB with the V1 catalogue and a CLOSED storefront; public config matches V1",async()=>{
  const s=fresh(),{sql,summary}=buildProductionSeed(cfg,{notifyTo:"owner@example.test"});
  assert.deepEqual(summary,{products:2,variants:4,sizes:5,liveEnabled:false,rolling:true,testMode:false});
  s.exec(sql);
  assert.equal(s.prepare("SELECT value v FROM meta WHERE key='environment'").get().v,"production");
  const store=JSON.parse(s.prepare("SELECT value v FROM settings WHERE key='storefront'").get().v);
  assert.equal(store.liveEnabled,false);assert.deepEqual(store.bank,cfg.bank);assert.equal(store.notifyTo,"owner@example.test");
  const pub=await svc.publicConfig({ORDERS_DB:d1(s)},Date.parse("2026-12-02T00:00:00+07:00"));
  assert.equal(pub.ok,true);assert.equal(pub.testOnly,true,"opens closed");
  assert.deepEqual(pub.products.map(p=>({id:p.id,name:p.name,short:p.short,fit:p.fit,fitName:p.fitName,sizes:p.sizes,prices:p.prices})),cfg.products.map(p=>({...p})));
});

test("production seed refuses a non-fresh or non-production database and changes nothing",()=>{
  const {sql}=buildProductionSeed(cfg,{notifyTo:"owner@example.test"});
  const s=fresh();s.exec(sql);
  assert.throws(()=>s.exec(sql),/NOT FRESH|UNIQUE|malformed/i,"second run refused");
  assert.equal(s.prepare("SELECT COUNT(*) n FROM products").get().n,2);
  const st=fresh();st.exec("INSERT INTO meta(key,value) VALUES ('environment','staging')");
  assert.throws(()=>st.exec(sql),/malformed/i);
  assert.equal(st.prepare("SELECT COUNT(*) n FROM products").get().n,0);
});

test("production seed validates its inputs",()=>{
  assert.throws(()=>buildProductionSeed({...cfg,bank:null},{notifyTo:"owner@example.test"}),/receiving account/);
  assert.throws(()=>buildProductionSeed(cfg,{notifyTo:"nope"}),/notify-to/);
  assert.throws(()=>buildProductionSeed(cfg,{notifyTo:"owner@example.test",testKeyHash:"xyz"}),/sha256/);
  assert.throws(()=>buildProductionSeed({...cfg,products:[{...cfg.products[0],prices:{short:-1}}]},{notifyTo:"owner@example.test"}),/bad price/);
  assert.equal(buildProductionSeed(cfg,{notifyTo:"owner@example.test",testKeyHash:"a".repeat(64)}).summary.testMode,true);
});
