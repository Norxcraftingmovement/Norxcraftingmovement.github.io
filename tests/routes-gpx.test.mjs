// [Claude] 2 Jan 2027: GPX reading for the Routes page. The fixture is a made-up loop, not a real NORX route.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseGpx, metres, climb, simplify, measure, cleanGpx, drawRoute } from "../src/gpx-route.mjs";

const FIX = readFileSync(new URL("./fixtures/route-made-up.gpx", import.meta.url), "utf8");

test("distance between two points is right", () => {
  // one degree of latitude is about 111.2 km
  const d = metres({ lat: 19, lon: 100 }, { lat: 20, lon: 100 });
  assert.ok(Math.abs(d - 111195) < 50, String(d));
});

test("reads track points, and route points when there is no track", () => {
  assert.equal(parseGpx(FIX).length, 301);
  const rte = '<gpx><rte><rtept lat="19" lon="100"/><rtept lat="19.01" lon="100"><ele>5</ele></rtept></rte></gpx>';
  const p = parseGpx(rte);
  assert.deepEqual(p.map((x) => x.ele), [null, 5]);
  assert.throws(() => parseGpx("<gpx></gpx>"), /ไม่มีจุดเส้นทาง/);
  assert.throws(() => parseGpx('<gpx><trk><trkpt lat="19" lon="100"/></trk></gpx>'), /ไม่พอ/);
});

test("measures the made-up loop: distance, climb, start, loop", () => {
  const m = measure(FIX);
  // the ellipse is about 1.87 km by 1.89 km across, so its edge is about 5.9 km
  assert.ok(m.distanceKm > 5.6 && m.distanceKm < 6.2, String(m.distanceKm));
  // one 120 m hill; the ±2 m watch jitter must not add to it
  assert.ok(m.climbM >= 110 && m.climbM <= 130, String(m.climbM));
  assert.deepEqual(m.start, { lat: 19, lon: 100 });
  assert.equal(m.map.loop, true);
  assert.deepEqual(m.map.markers.map((k) => k.km), [5]);
  assert.match(m.map.d, /^M[\d. ]+( L[\d. ]+)+$/);
  assert.ok(m.profile.d.endsWith("Z"));
});

test("no heights: climb and graph are empty, not zero", () => {
  const flat = '<gpx><trk><trkseg><trkpt lat="19" lon="100"/><trkpt lat="19.01" lon="100"/></trkseg></trk></gpx>';
  const m = measure(flat);
  assert.equal(m.climbM, null);
  assert.equal(m.profile, null);
  assert.equal(climb(parseGpx(flat)), null);
});

test("simplify keeps ends and drops points on a straight line", () => {
  const line = Array.from({ length: 50 }, (_, i) => ({ lat: 19 + i * 0.0001, lon: 100, ele: null }));
  const s = simplify(line, 5);
  assert.equal(s.length, 2);
  assert.deepEqual(s[0], line[0]); assert.deepEqual(s[1], line[49]);
});

test("drawing stays inside its box", () => {
  const r = drawRoute(parseGpx(FIX), { w: 356, h: 340, pad: 24 });
  const nums = r.d.match(/[\d.]+/g).map(Number);
  for (let i = 0; i < nums.length; i += 2) {
    assert.ok(nums[i] >= 23.9 && nums[i] <= 332.1, "x " + nums[i]);
    assert.ok(nums[i + 1] >= 23.9 && nums[i + 1] <= 316.1, "y " + nums[i + 1]);
  }
});

test("the download copy drops time, heart rate and device, and keeps the route", () => {
  const c = cleanGpx(FIX, 'ลิไข่ <14K> & "test"');
  assert.doesNotMatch(c, /<time>|hr>|extensions|Made-up Watch|Morning Run/);
  assert.match(c, /<name>ลิไข่ &lt;14K&gt; &amp; &quot;test&quot;<\/name>/);
  assert.equal(parseGpx(c).length, 301);
  assert.ok(Math.abs(measure(c).distanceKm - measure(FIX).distanceKm) < 0.05);
});
