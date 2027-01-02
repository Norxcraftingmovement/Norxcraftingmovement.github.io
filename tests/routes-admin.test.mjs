// [Claude] 2 Jan 2027. Routes tab (website /routes/ pages), admin side. Notes and names are made up.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "../src/orders-admin-worker.mjs";
import { setup, d1, call, markStagingEvents } from "./helpers/orders-env.mjs";
import { cleanRoute, cleanArea } from "../src/routes-admin.mjs";
import { ROUTE_NAMES } from "../src/route-slugs.mjs";
import { cleanContent } from "../src/event-catalog.mjs";
import { assets } from "../src/generated/orders-admin-assets.mjs";

const eventsDb = ({ routes = true } = {}) => {
  const s = new DatabaseSync(":memory:");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql") && !f.startsWith("0007")).sort()) {
    if (!routes && f.startsWith("0016")) continue;
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  }
  return markStagingEvents(s);
};
async function world(o) { const e = await setup(); const s = eventsDb(o); e.env.EVENTS_DB = d1(s); return { ...e, s }; }
const route = (o = {}) => ({ level: "mid", guide: true, guideNote: "ทางแยกเยอะ", startNote: "ลานวัดสมมติ", parking: "ข้างศาลา", note: "", checkedOn: "2026-12-20", visible: true,
  stops: [{ km: 6.2, kind: "water", text: "ร้านค้าสมมติ" }], ...o });

test("routes: the owner's fields are checked (level, stops inside the route, real dates), nothing else is kept", () => {
  const now = Date.parse("2027-01-02T04:00:00Z");
  const { data } = cleanRoute("likhai-13k", { ...route(), km: 99, extra: "x" }, now);
  assert.deepEqual(Object.keys(data).sort(), ["checkedOn", "guide", "guideNote", "level", "note", "parking", "startNote", "stops"]);
  assert.throws(() => cleanRoute("made-up", route(), now), /ไม่พบเส้นทางนี้/);
  assert.throws(() => cleanRoute("likhai-13k", route({ level: "extreme" }), now), /เลือกความยาก/);
  assert.throws(() => cleanRoute("likhai-13k", route({ stops: [{ km: ROUTE_NAMES["likhai-13k"].km + 2, kind: "water", text: "x" }] }), now), /เกินระยะ/);
  assert.throws(() => cleanRoute("likhai-13k", route({ stops: [{ km: 1, kind: "water", text: "" }] }), now), /ใส่ข้อความ/);
  assert.throws(() => cleanRoute("likhai-13k", route({ checkedOn: "2027-02-30" }), now), /วันที่เช็ก/);
  assert.throws(() => cleanRoute("likhai-13k", route({ checkedOn: "2027-03-01" }), now), /ยังไม่ถึง/);
  assert.throws(() => cleanRoute("likhai-13k", route({ parking: "ก".repeat(301) }), now), /ยาวเกิน/);
});

test("routes: list without the 0016 tables shows the GPX defaults and says saving waits; saving then answers a clear message", async () => {
  const { env: E, ctx } = await world({ routes: false });
  let r = await call(worker, E, ctx, "/api/admin/event-manager/routes");
  const d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d));
  assert.equal(d.ready, false); assert.equal(d.routes.length, 12); assert.equal(d.areas.length, 5);
  assert.equal(d.routes.find((x) => x.slug === "phamee-18k").data.guide, true);
  r = await call(worker, E, ctx, "/api/admin/event-manager/routes/likhai-13k", { method: "PUT", body: route() });
  assert.match(JSON.stringify(await r.json()), /รอติดตั้ง 0016/);
});

test("routes: save a route and an area; clubs must exist, places are library ids", async () => {
  const { env: E, ctx, s } = await world();
  s.prepare("INSERT INTO run_clubs(slug,name,sort_name,data,visible,created_at,updated_at) VALUES (?,?,?,?,?,?,?)").run("test-club", "คลับสมมติ", "คลับสมมติ", "{}", 1, "x", "x");
  let r = await call(worker, E, ctx, "/api/admin/event-manager/routes/likhai-13k", { method: "PUT", body: route({ visible: false }) });
  let d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d));
  const row = s.prepare("SELECT data,visible FROM route_info WHERE slug='likhai-13k'").get();
  assert.equal(row.visible, 0); assert.equal(JSON.parse(row.data).stops[0].text, "ร้านค้าสมมติ");
  r = await call(worker, E, ctx, "/api/admin/event-manager/route-areas/likhai", { method: "PUT", body: { clubs: ["test-club"], places: ["a-abc-1234", "la-malila"] } });
  d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d)); assert.deepEqual(d.area.clubs, ["test-club"]);
  r = await call(worker, E, ctx, "/api/admin/event-manager/route-areas/likhai", { method: "PUT", body: { clubs: ["no-such-club"], places: [] } });
  assert.match(JSON.stringify(await r.json()), /ไม่อยู่ในรายชื่อคลับ/);
  r = await call(worker, E, ctx, "/api/admin/event-manager/route-areas/nowhere", { method: "PUT", body: { clubs: [], places: [] } });
  assert.match(JSON.stringify(await r.json()), /ไม่พบพื้นที่นี้/);
  d = await (await call(worker, E, ctx, "/api/admin/event-manager/routes")).json();
  assert.equal(d.ready, true); assert.equal(d.routes.find((x) => x.slug === "likhai-13k").visible, false);
  assert.deepEqual(d.areas.find((a) => a.id === "likhai").places, ["a-abc-1234", "la-malila"]);
  assert.throws(() => cleanArea("likhai", { clubs: [], places: ["../x"] }, new Set()), /รหัสร้าน/);
});

test("routes: the page is in the admin under นัดวิ่ง, no arrows; the event form can name a Routes page", () => {
  const h = assets["routes.html"].text;
  assert.match(h, /<a class="btn" href="\/admin\/event-manager\/routes\/" aria-current="page">เส้นทาง<\/a>/);
  assert.doesNotMatch(h + assets["routes-app.mjs"].text, /[→←↗↘↓↑]/);
  assert.doesNotMatch(h, /จัด/);
  assert.match(assets["event-manager.html"].text, /<select id="routeSlug"[^>]*><option value="">ไม่ผูกกับหน้าเส้นทาง<\/option><option value="theng-5k"/);
  assert.match(assets["clubs.html"].text, /href="\/admin\/event-manager\/routes\/">เส้นทาง<\/a>/);
  const base = { title: "นัดสมมติ", kind: "trail", date: "2027-02-07", distanceKm: 12.9 };
  assert.equal(cleanContent({ ...base, routeSlug: "likhai-13k" }).routeSlug, "likhai-13k");
  assert.throws(() => cleanContent({ ...base, routeSlug: "made-up" }), /เลือกเส้นทางจากรายการ/);
});
