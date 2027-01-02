import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cleanClubs,clubCardHtml,filterClubs} from '../events/clubs/club-card.mjs';
import {pickDay} from '../events/club-today.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('dated community runs precede regular runs; both can be displayed',()=>{
 const s=read('events/index.html');
 assert.ok(s.indexOf('class="others-subhead"')<s.indexOf('class="others-list"'));
 assert.ok(s.indexOf('class="others-list"')<s.indexOf('id="club-today"'));
 assert.ok(!read('assets/editorial/v9-events.css').includes('#others.has-regular .others-none{display:none}'));
 const clubs=cleanClubs([{name:'Club A',schedule:[{days:['sun'],time:'06:00',place:'Park'}]}]);
 assert.equal(pickDay(clubs,Date.parse('2027-01-02T21:00:00+07:00')).rows[0].time,'06:00');
});
test('club discovery uses all data and combines kind, district, name; missing district remains searchable',()=>{
 const clubs=cleanClubs(Array.from({length:100},(_,i)=>({name:'Club '+i,district:i%2?'เทิง':'เมืองเชียงราย',kinds:[i%2?'trail':'road'],beginners:i%3===0})));
 assert.equal(filterClubs(clubs).length,100);
 assert.equal(filterClubs(clubs,{kind:'trail',district:'เทิง'}).length,50);
 assert.equal(filterClubs(clubs,{query:'CLUB 99',district:'เทิง'})[0].name,'Club 99');
 assert.equal(filterClubs(clubs,{kind:'road',district:'เทิง'}).length,0);
 const [u]=cleanClubs([{name:'Unknown location'}]);assert.equal(filterClubs([u],{query:'unknown'}).length,1);
});
test('existing verified next-run link remains primary and scheduled runs keep their own information',()=>{
 const [c]=cleanClubs([{name:'Club A',schedule:[{days:['sun'],time:'06:00',place:'Park',point:'19.9,99.8'}],next:{title:'Long run',date:'2027-01-03',url:'/events/c/test-run/'},facebook:'https://www.facebook.com/club-a'}]);
 const h=clubCardHtml(c,'https://norxcraftingmovement.com');
 assert.match(h,/วิ่งประจำ/);assert.match(h,/06:00/);assert.match(h,/Long run/);
 assert.match(h,/class="cb-next" href="https:\/\/norxcraftingmovement.com\/events\/c\/test-run\//);
 assert.ok(h.indexOf('cb-next')<h.indexOf('cb-links'));
 const [u]=cleanClubs([{name:'Club B'}]);const k=clubCardHtml(u,'https://norxcraftingmovement.com');
 assert.match(k,/ยังไม่มีข้อมูลวันวิ่งประจำที่ยืนยันได้/);assert.doesNotMatch(k,/cb-next/);
});

test('UX preview fixtures are opt-in, unavailable on production and not tied to the real DB',async()=>{
 const {eventPublicFetch}=await import('../src/event-public.mjs');
 const env={EVENT_ADMIN_DEMO:"1"};
 const path='/api/events/list?demo=ux';
 const real=await eventPublicFetch(new Request('https://norxcraftingmovement.com'+path),env);
 assert.equal(real.status,503);
 const off=await eventPublicFetch(new Request('https://candidate.example.workers.dev'+path),{});
 assert.equal(off.status,503);
 const sample=await eventPublicFetch(new Request('https://candidate.example.workers.dev'+path),env,Date.parse('2027-01-02T21:00:00+07:00'));
 assert.equal(sample.status,200);assert.match((await sample.json()).events[0].content.title,/ตัวอย่าง/);
 const {DEMO_EVENT}=await import('../src/event-draft.mjs');
 assert.ok(DEMO_EVENT.content.nearby.length>=4);assert.match(DEMO_EVENT.content.nearbyNote,/ไม่ใช่ร้านจริง/);
});

test("mobile dated-run details sits above two compact secondary actions",()=>{
 const css=read("assets/editorial/v9-events.css");
 assert.match(css,/event\.other \.acts\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(css,/event\.other \.acts \.button\{grid-column:1\/-1\}/);
 assert.match(css,/event\.other \.acts:not\(:has\(\.page\)\) \.oc-share\{grid-column:1\/-1\}/);
});
