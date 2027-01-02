import assert from "node:assert/strict";
import { test } from "node:test";
import { nearbySection, nearbyPlaces } from "../src/event-page.mjs";
import { mergeRoute, routeMain } from "../src/routes-public.mjs";
import { ROUTE_LIST } from "../src/routes-data.mjs";

const meetPoint = "19.9, 99.6";
const cafe = { id:"c", kind:"cafe", name:"คาเฟ่ <เชียงราย>", area:"ห้วยชมภู", district:"เมืองเชียงราย", point:"19.903, 99.6", gid:"ChIJabc-123_x", phone:"053123456", sources:["https://example.com/cafe"], checked:"2026-12-18", status:"open" };
const stay = { id:"s", kind:"stay", name:"ที่พักใกล้", point:"19.901, 99.6", status:"open" };
const unknown = { id:"u", kind:"food", name:"ร้านไม่ทราบพิกัด" };

test("Local Guide event keeps exact map, source, phone and category groups; distance is scannable", () => {
  const event = { meetPoint, nearby:[unknown] };
  const library = [cafe, stay];
  const section = nearbySection(event, library);
  assert.equal(nearbyPlaces(event, library).length, 3);
  assert.match(section, /<h4>คาเฟ่ &lt;เชียงราย&gt;<\/h4>/);
  assert.match(section, /class="near-kind">คาเฟ่/);
  assert.match(section, /class="near-dist" title="ประมาณ 0\.3 กม\. จากจุดนัดพบ \(เส้นตรง\)"><strong>ประมาณ 0\.3 กม\.<\/strong>/);
  assert.match(section, /maps\/dir\/\?api=1&amp;origin=19\.9,99\.6&amp;destination=19\.903,99\.6/);
  assert.match(section, /query_place_id=ChIJabc-123_x/);
  assert.match(section, /href="tel:053123456"/);
  assert.match(section, /<details class="near-source">[\s\S]*https:\/\/example\.com\/cafe/);
  assert.ok(section.indexOf('data-group="eat"') < section.indexOf('data-group="stay"'));
  const unkCard = section.match(/<li class="near-card"[^>]+>[\s\S]*?<h4>ร้านไม่ทราบพิกัด<\/h4>[\s\S]*?<\/li>/)?.[0]?.split('<li class="near-card"').pop();
  assert.ok(unkCard);
  assert.doesNotMatch(unkCard, /class="near-dist"|maps\/dir|near-where/);
  assert.equal((section.match(/class="near-hint"/g)||[]).length, 1);
});

test("Route detail places use food/stay groups, display known location and map only for real points", () => {
  const r = mergeRoute(ROUTE_LIST[0]);
  const library = [stay,cafe,unknown];
  const html = routeMain(r, { routes:[], areas:{ [r.area]:{ places:library.map(p=>p.id), clubs:[] } }, clubs:new Map(),library,runs:{next:[],past:[]} });
  const places = html.match(/<section class="rt-places"[\s\S]*?<\/section>/)[0];
  assert.ok(places.indexOf('data-group="eat"') < places.indexOf('data-group="stay"'));
  assert.match(places, /<h4>คาเฟ่ &lt;เชียงราย&gt;<\/h4><p class="rt-pwhere">ห้วยชมภู อ\.เมืองเชียงราย/);
  assert.match(places, /destination=19\.903,99\.6/);
  assert.match(places, /destination=19\.901,99\.6/);
  assert.match(places, /ระยะจากจุดสตาร์ท \(เส้นตรง\)/);
  const noPoint = places.match(/<h4>ร้านไม่ทราบพิกัด<\/h4>[\s\S]*?<\/li>/)[0];
  assert.doesNotMatch(noPoint, /maps\/dir|rt-pwhere/);
  assert.equal((places.match(/class="rt-pm"/g)||[]).length,2);
});
