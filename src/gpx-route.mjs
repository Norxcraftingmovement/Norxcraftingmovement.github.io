// [Claude] 2 Jan 2027: reads a route GPX for the Routes page (แมน: "หน้าเส้นทางวิ่ง", picked 3 routes 2 Jan 2027).
// Rule "0 บาท": no map service. The page draws the line and the height graph itself from these numbers.
// Privacy: a watch export carries times, heart rate, cadence and device names. cleanGpx() keeps only the
// track points (lat, lon, ele) and the route name, so the file people download shows where the route goes,
// not when or how แมน ran it. The original export is never committed.

const R = 6371008.8; // mean Earth radius in metres
const rad = (d) => (d * Math.PI) / 180;

/** Great-circle distance in metres between two {lat, lon}. */
export function metres(a, b) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

const num = (s) => { const n = Number(s); return Number.isFinite(n) ? n : null; };
const attr = (tag, name) => { const m = tag.match(new RegExp("\\b" + name + "\\s*=\\s*[\"']([^\"']+)[\"']")); return m ? num(m[1]) : null; };

/** Track points (trkpt, or rtept when the file has no track) as [{lat, lon, ele|null}]. Throws on a file with none. */
export function parseGpx(text) {
  const src = String(text || "");
  let tag = "trkpt";
  if (!/<trkpt\b/.test(src)) tag = /<rtept\b/.test(src) ? "rtept" : "";
  if (!tag) throw new Error("ไฟล์นี้ไม่มีจุดเส้นทาง (trkpt หรือ rtept)");
  const re = new RegExp("<" + tag + "\\b([^>]*?)(/>|>([\\s\\S]*?)</" + tag + ">)", "g");
  const pts = [];
  for (const m of src.matchAll(re)) {
    const lat = attr(m[1], "lat"), lon = attr(m[1], "lon");
    if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const e = m[3] && m[3].match(/<ele>\s*([-\d.eE+]+)\s*<\/ele>/);
    pts.push({ lat, lon, ele: e ? num(e[1]) : null });
  }
  if (pts.length < 2) throw new Error("ไฟล์นี้มีจุดเส้นทางไม่พอ");
  return pts;
}

/** Cumulative distance in metres for each point. */
export function cumulative(pts) {
  const out = [0];
  for (let i = 1; i < pts.length; i++) out.push(out[i - 1] + metres(pts[i - 1], pts[i]));
  return out;
}

/**
 * Climb in metres. Watch heights jitter by a few metres, and adding every tiny rise makes the climb too big,
 * so a rise only counts once the height has moved more than `threshold` metres from the last counted point.
 * Returns null when the file has no heights.
 */
export function climb(pts, threshold = 5) {
  const h = pts.map((p) => p.ele).filter((e) => e !== null);
  if (h.length < 2) return null;
  let gain = 0, ref = h[0];
  for (const e of h) {
    if (e - ref >= threshold) { gain += e - ref; ref = e; }
    else if (ref - e >= threshold) ref = e;
  }
  return Math.round(gain);
}

/** Douglas–Peucker on an equirectangular projection; keeps the first and last point. tol in metres. */
export function simplify(pts, tol = 8) {
  if (pts.length < 3) return pts.slice();
  const lat0 = rad(pts[0].lat);
  const xy = pts.map((p) => [rad(p.lon) * Math.cos(lat0) * R, rad(p.lat) * R]);
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = xy[a], [bx, by] = xy[b];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    let far = -1, best = 0;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = xy[i];
      let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0; t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d > best) { best = d; far = i; }
    }
    if (far > 0 && best > tol) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** The route's box in degrees: [minLon, minLat, maxLon, maxLat]. */
export function bounds(pts) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of pts) { a = Math.min(a, p.lon); b = Math.min(b, p.lat); c = Math.max(c, p.lon); d = Math.max(d, p.lat); }
  return [a, b, c, d];
}

/**
 * SVG drawing of the line in a w×h box with `pad` px margin, north up, same scale both ways.
 * Returns the path, the start and finish points, and a marker every `every` km (not at the finish).
 */
export function drawRoute(pts, { w = 700, h = 520, pad = 32, every = 5 } = {}) {
  const [minLon, minLat, maxLon, maxLat] = bounds(pts);
  const k = Math.cos(rad((minLat + maxLat) / 2));
  const spanX = Math.max((maxLon - minLon) * k, 1e-9), spanY = Math.max(maxLat - minLat, 1e-9);
  const s = Math.min((w - 2 * pad) / spanX, (h - 2 * pad) / spanY);
  const ox = (w - spanX * s) / 2, oy = (h - spanY * s) / 2;
  const at = (p) => [+(ox + (p.lon - minLon) * k * s).toFixed(1), +(h - oy - (p.lat - minLat) * s).toFixed(1)];
  const dist = cumulative(pts);
  const total = dist[dist.length - 1];
  const markers = [];
  for (let km = every, i = 0; km * 1000 < total - 300; km += every) {
    while (i < dist.length - 1 && dist[i + 1] < km * 1000) i++;
    const [x, y] = at(pts[i + 1] || pts[i]);
    markers.push({ km, x, y });
  }
  const d = pts.map((p, i) => (i ? "L" : "M") + at(p).join(" ")).join(" ");
  const [sx, sy] = at(pts[0]), [fx, fy] = at(pts[pts.length - 1]);
  const loop = metres(pts[0], pts[pts.length - 1]) < 300;
  return { w, h, d, start: { x: sx, y: sy }, finish: { x: fx, y: fy }, loop, markers };
}

/** Height graph as an SVG area path in a w×h box; null when the file has no heights. */
export function drawProfile(pts, { w = 740, h = 120 } = {}) {
  const dist = cumulative(pts);
  const rows = pts.map((p, i) => [dist[i], p.ele]).filter(([, e]) => e !== null);
  if (rows.length < 2) return null;
  const total = dist[dist.length - 1] || 1;
  let lo = Infinity, hi = -Infinity;
  for (const [, e] of rows) { lo = Math.min(lo, e); hi = Math.max(hi, e); }
  const span = Math.max(hi - lo, 20), top = 6;
  const xy = rows.map(([m, e]) => [+((m / total) * w).toFixed(1), +(h - ((e - lo) / span) * (h - top)).toFixed(1)]);
  const d = "M0 " + h + " " + xy.map(([x, y]) => "L" + x + " " + y).join(" ") + " L" + w + " " + h + " Z";
  return { w, h, d, low: Math.round(lo), high: Math.round(hi) };
}

/** Everything the Routes page needs from one GPX, measured from the file (not typed by hand). */
export function measure(text) {
  const raw = parseGpx(text);
  const dist = cumulative(raw);
  const pts = simplify(raw, 8);
  return {
    distanceKm: Math.round(dist[dist.length - 1] / 100) / 10,
    climbM: climb(raw),
    start: { lat: +raw[0].lat.toFixed(6), lon: +raw[0].lon.toFixed(6) },
    points: raw.length,
    map: drawRoute(pts),
    profile: drawProfile(simplify(raw, 3)),
  };
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);

/** The GPX people download: one track, points with lat, lon and ele only. No time, heart rate or device. */
export function cleanGpx(text, name) {
  const pts = parseGpx(text);
  const rows = pts.map((p) => "      <trkpt lat=\"" + p.lat.toFixed(6) + "\" lon=\"" + p.lon.toFixed(6) + "\">" +
    (p.ele === null ? "" : "<ele>" + p.ele.toFixed(1) + "</ele>") + "</trkpt>").join("\n");
  return "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<gpx version=\"1.1\" creator=\"NORX : Crafting Movement\" xmlns=\"http://www.topografix.com/GPX/1/1\">\n" +
    "  <metadata><name>" + esc(name) + "</name><link href=\"https://norxcraftingmovement.com/\"><text>NORX : Crafting Movement</text></link></metadata>\n" +
    "  <trk><name>" + esc(name) + "</name><trkseg>\n" + rows + "\n    </trkseg></trk>\n</gpx>\n";
}
