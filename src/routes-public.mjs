// [Claude] 2 Jan 2027. Running routes in Chiang Rai (แมน: "หน้าเส้นทางวิ่ง", mockups approved on the canvas
// "NORX หน้าเส้นทางวิ่ง ภาพจำลอง", 2 Jan 2027). Server-rendered so Google reads every route (แมน: SEO too).
//   /routes/            the province map (orange dots = areas) and the list grouped by area, filters road/trail and level
//   /routes/<slug>/     one route: map drawn from its GPX, numbers, level, guide box, along the way, places, runs, nearby
// Distances, heights and maps come from the GPX files (src/routes-data.mjs). What แมน edits in /admin (tables route_info and
// route_areas, migration 0016) wins over the starting values; with no table yet the page shows those starting values.
import { ROUTE_LIST, AREAS, PROVINCE } from "./routes-data.mjs";
import { esc, shortDate } from "./event-page.mjs";
import { PLACES } from "./places-library.mjs";
import { hiddenPlaces, addedPlaces } from "./event-public.mjs";
import { isOther, isRace, isPast } from "./event-catalog.mjs";
import { fill } from "./journal-public.mjs";

const PROD = "https://norxcraftingmovement.com";
const PAGE_FB = "https://www.facebook.com/profile.php?id=61587303667289";
// Wording แมน approved on 2 Jan 2027 ("ใช้ตามร่าง").
export const LEVELS = Object.freeze({
  easy: { name: "ง่าย", text: "ทางเรียบ ไม่มีช่วงชันยาว วิ่งได้เกือบตลอด มือใหม่มาได้" },
  mid: { name: "กลาง", text: "มีทางชันยาว หรือหินกับรากไม้ อาจต้องเดินบางช่วง" },
  hard: { name: "ยาก", text: "ระยะไกล ขึ้นสะสมมาก ทางเทคนิค ควรมีประสบการณ์เทรลและพกน้ำเอง" },
});
export const STOP_KINDS = Object.freeze({ water: "จุดเติมน้ำ", care: "ช่วงที่ต้องระวัง", view: "จุดชมวิว", note: "หมายเหตุ" });
export const TYPE_NAME = Object.freeze({ road: "ถนน", trail: "เทรล" });
export const STALE_DAYS = 183; // a route not checked for about 6 months says the trail may have changed (my pick; แมน can change it)
export const ROUTE_SLUGS = Object.freeze(ROUTE_LIST.map((r) => r.slug));
export const AREA_IDS = Object.freeze([...new Set(ROUTE_LIST.map((r) => r.area))]);

const parse = (s) => { try { const v = JSON.parse(s); return v && typeof v === "object" ? v : null; } catch { return null; } };
const noTable = (e) => /no such table/i.test(String(e?.message));
const str = (v, max) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
const text = (v, max) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim().slice(0, max) : "");
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const nRoutes = (n) => n + (n === 1 ? " ROUTE" : " ROUTES");
const nAreas = (n) => n + (n === 1 ? " AREA" : " AREAS");
const SLUG = /^[a-z0-9][a-z0-9-]{1,59}$/;

/** One route with what the owner set in /admin laid over the values from the GPX work. Unknown or broken values fall back. */
export function mergeRoute(r, row) {
  const d = (row && row.d) || {};
  const stops = (Array.isArray(d.stops) ? d.stops : []).slice(0, 20).map((s) => ({
    km: Number(s?.km), kind: STOP_KINDS[s?.kind] ? s.kind : "note", text: str(s?.text, 160),
  })).filter((s) => Number.isFinite(s.km) && s.km >= 0 && s.km <= r.km + 0.5 && s.text).sort((a, b) => a.km - b.km);
  return {
    ...r,
    level: LEVELS[d.level] ? d.level : r.level,
    guide: typeof d.guide === "boolean" ? d.guide : r.guide,
    guideNote: text(d.guideNote, 300),
    startNote: text(d.startNote, 300),
    parking: text(d.parking, 300),
    note: text(d.note, 600),
    stops,
    checkedOn: DAY.test(d.checkedOn || "") ? d.checkedOn : "",
    visible: row ? row.visible !== false : true,
    updatedAt: row?.updatedAt || "",
  };
}

/** Routes and areas as the website shows them. Tables that don't exist yet give the starting values. */
export async function routeState(db) {
  let rows = [], arows = [];
  if (db) {
    try { rows = (await db.prepare("SELECT slug,data,visible,updated_at FROM route_info").all()).results || []; } catch (e) { if (!noTable(e)) throw e; }
    try { arows = (await db.prepare("SELECT area,data FROM route_areas").all()).results || []; } catch (e) { if (!noTable(e)) throw e; }
  }
  const info = new Map(rows.map((r) => [r.slug, { d: parse(r.data) || {}, visible: r.visible !== 0, updatedAt: r.updated_at }]));
  const routes = ROUTE_LIST.map((r) => mergeRoute(r, info.get(r.slug)));
  const areas = {};
  for (const id of AREA_IDS) areas[id] = { id, name: AREAS[id], clubs: [], places: [] };
  for (const r of arows) {
    if (!areas[r.area]) continue;
    const d = parse(r.data) || {};
    areas[r.area].clubs = (Array.isArray(d.clubs) ? d.clubs : []).filter((s) => typeof s === "string" && SLUG.test(s)).slice(0, 8);
    areas[r.area].places = (Array.isArray(d.places) ? d.places : []).filter((s) => typeof s === "string" && /^[a-z0-9][a-z0-9-]{0,80}$/.test(s)).slice(0, 24);
  }
  return { routes, areas };
}
/** Clubs shown on Run Clubs (slug and name only), for host names. */
export async function shownClubs(db) {
  if (!db) return new Map();
  try { return new Map(((await db.prepare("SELECT slug,name FROM run_clubs WHERE visible=1").all()).results || []).map((r) => [r.slug, r.name])); }
  catch (e) { if (noTable(e)) return new Map(); throw e; }
}
/** The place library as meetup pages use it: open places, minus the ones hidden in /admin, plus the ones added there. */
export async function placeLibrary(db) {
  const [hidden, added] = db ? await Promise.all([hiddenPlaces(db), addedPlaces(db)]) : [new Set(), []];
  return [...PLACES, ...added].filter((p) => p && p.status === "open" && !hidden.has(p.id));
}
/** Published NORX meetups that the owner linked to this route (events content.routeSlug), upcoming first, then past. */
export async function runsOnRoute(db, slug, now = Date.now()) {
  if (!db) return { next: [], past: [] };
  let rows = [];
  try { rows = (await db.prepare("SELECT slug,content,starts_at FROM events WHERE status='published' ORDER BY starts_at DESC LIMIT 400").all()).results || []; }
  catch (e) { if (noTable(e)) return { next: [], past: [] }; throw e; }
  const list = rows.map((r) => ({ slug: r.slug, c: parse(r.content), at: r.starts_at })).filter((x) => x.c && !isOther(x.c) && !isRace(x.c) && x.c.routeSlug === slug);
  const next = list.filter((x) => !isPast(x.c, now)).reverse().slice(0, 3), past = list.filter((x) => isPast(x.c, now)).slice(0, 3);
  const view = (x) => ({ url: "/events/" + x.slug + "/", title: x.c.title || "", date: x.c.date || "" });
  return { next: next.map(view), past: past.map(view) };
}

// ---- small helpers ----
const km1 = (v) => (Math.round(v * 10) / 10).toLocaleString("en-US", { maximumFractionDigits: 1 });
const int = (v) => Math.round(v).toLocaleString("en-US");
export function latLng(p) { const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(String(p || "")); return m ? [+m[1], +m[2]] : null; }
export function kmBetween(a, b) {
  const R = 6371.0088, rad = Math.PI / 180, dLa = (b[0] - a[0]) * rad, dLo = (b[1] - a[1]) * rad;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const startLL = (r) => [r.start[1], r.start[0]]; // data keeps [lon, lat]
const mapsDir = (r) => "https://www.google.com/maps/dir/?api=1&destination=" + r.start[1].toFixed(6) + "," + r.start[0].toFixed(6);
const daysSince = (day, now) => Math.floor((now - Date.parse(day + "T00:00:00+07:00")) / 86400e3);
const areaOrder = (routes) => AREA_IDS.map((id) => ({ id, name: AREAS[id], rs: routes.filter((r) => r.area === id) })).filter((a) => a.rs.length);
const kmRange = (rs) => { const a = Math.min(...rs.map((r) => r.km)), b = Math.max(...rs.map((r) => r.km)); return a === b ? km1(a) + " KM" : km1(a) + "–" + km1(b) + " KM"; };

// ---- the province map (Route Atlas) ----
// Dots are area centres in map units. Two dots closer than a phone finger are pushed apart a little (same rule as the mockup).
export function areaDots(routes) {
  const dots = areaOrder(routes).map((a, i) => ({ id: a.id, name: a.name, n: a.rs.length, no: i + 1,
    x: a.rs.reduce((s, r) => s + r.mapXY[0], 0) / a.rs.length, y: a.rs.reduce((s, r) => s + r.mapXY[1], 0) / a.rs.length }));
  const need = 80; // about 29 px on a 390 px phone
  for (let it = 0; it < 40; it++) {
    let moved = false;
    for (let i = 0; i < dots.length; i++) for (let j = i + 1; j < dots.length; j++) {
      const p = dots[i], q = dots[j], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1;
      if (d < need) { const k = (need - d) / 2 / d; p.x -= dx * k; p.y -= dy * k; q.x += dx * k; q.y += dy * k; moved = true; }
    }
    if (!moved) break;
  }
  return dots;
}
const pct = (v, of) => ((v / of) * 100).toFixed(3) + "%";
const north = (deg) => `<svg class="ra-north" viewBox="0 0 28 32" aria-hidden="true"><g transform="rotate(${Number(deg).toFixed(1)} 14 16)"><path d="M14 2 L24 26 L14 20 L4 26 Z"/></g></svg>`;
function scaleBar(vb, label, s) {
  const [dx, dy] = vb.map((v) => v * s), w = Math.abs(dx) + 8, h = Math.abs(dy) + 8;
  return `<span class="ra-scale" aria-hidden="true" data-vec="${vb.join(",")}"><svg width="${w.toFixed(0)}" height="${h.toFixed(0)}" viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}"><path d="M4 4 L${(4 + dx).toFixed(1)} ${(4 + dy).toFixed(1)} M4 1 V7 M${(4 + dx).toFixed(1)} ${(1 + dy).toFixed(1)} V${(7 + dy).toFixed(1)}"/></svg><span>${label}</span></span>`;
}
/** The Chiang Rai map with one dot per area. `link` true: each dot is a link to /routes/ (home page); else a button. */
export function atlasHtml(routes, { sel = "", link = false, id = "ra" } = {}) {
  const [W, H] = PROVINCE.vb, dots = areaDots(routes), total = routes.reduce((s, r) => s + r.km, 0), si = Math.max(0, dots.findIndex((d) => d.id === sel));
  const lms = PROVINCE.landmarks.map((l) => `<img class="ra-lm" src="/assets/routes/lm/${esc(l.key)}.svg" alt="" width="100" height="${Math.round(100 * l.ar)}" loading="lazy" decoding="async" style="left:${pct(l.at[0], W)};top:${pct(l.at[1], H)}">`).join("");
  const labs = PROVINCE.countries.map((c) => `<span class="ra-country" style="left:${pct(c.label[0], W)};top:${pct(c.label[1], H)}"><span class="ra-en">${esc(c.en)} · </span>${esc(c.th)}</span>`).join("")
    + `<span class="ra-city" style="left:${pct(PROVINCE.city.at[0], W)};top:${pct(PROVINCE.city.at[1], H)}">${esc(PROVINCE.city.name)}</span>`;
  const dotHtml = dots.map((d) => {
    const on = d.id === sel, inner = `<span class="ra-dot">${d.n}</span><span class="ra-tip">${esc(d.name)}</span>`;
    const style = `left:${pct(d.x, W)};top:${pct(d.y, H)}`, aria = esc(d.name + " " + d.n + " เส้นทาง");
    return link
      ? `<a class="ra-pin" href="/routes/?area=${esc(d.id)}#area-${esc(d.id)}" style="${style}" aria-label="${aria}" data-area="${esc(d.id)}">${inner}</a>`
      : `<button type="button" class="ra-pin${on ? " is-on" : ""}" style="${style}" aria-label="${aria}" aria-pressed="${on}" data-area="${esc(d.id)}">${inner}</button>`;
  }).join("");
  return `<figure class="ra" id="${esc(id)}" data-atlas data-vbw="${W}"${link ? " data-nozoom" : ""}>
<figcaption class="ra-top"><span class="ra-k">NORX · ROUTE ATLAS</span><span class="ra-t">CHIANG RAI</span><span class="ra-k ra-ink" data-ra-sum>${nRoutes(routes.length)} · ${int(total)} KM</span>${north(PROVINCE.north)}<span class="ra-n" aria-hidden="true">N</span></figcaption>
<div class="ra-body" style="--ar:${W}/${H}"><div class="ra-canvas" data-ra-canvas><picture><source media="(max-width: 699px)" srcset="/assets/routes/chiang-rai-m.svg" width="${W}" height="${H}"><img class="ra-base" src="/assets/routes/chiang-rai.svg" alt="แผนที่จังหวัดเชียงรายแบบภาพวาด ดอยซ้อนเป็นชั้นตามความสูงจริง จุดสีส้มคือพื้นที่ที่มีเส้นทางวิ่ง" width="${W}" height="${H}" decoding="async"></picture>${lms}${labs}${dotHtml}</div>
<div class="ra-zoom" hidden><button type="button" data-z="in" aria-label="ซูมเข้า">+</button><button type="button" data-z="out" aria-label="ซูมออก">−</button><button type="button" data-z="reset" class="ra-all" hidden>ทั้งจังหวัด</button></div>
<p class="ra-hint" hidden>ใช้สองนิ้วเพื่อเลื่อนหรือซูมแผนที่</p></div>
<div class="ra-bot"><span class="ra-coord"><span aria-hidden="true">+</span> 19.91° N 99.83° E<small>DEM COPERNICUS · © OPENSTREETMAP · ESA WORLDCOVER · ED. 2027.01</small></span>${scaleBar(PROVINCE.km10, "10 KM", 0.36)}<span class="ra-idx" aria-hidden="true"${dots.some((d) => d.id === sel) ? "" : " hidden"}><b data-ra-no>${String(si + 1).padStart(2, "0")} / ${String(dots.length).padStart(2, "0")}</b><span data-ra-cnt>${nRoutes(dots[si] ? dots[si].n : 0)}</span></span></div>
</figure>`;
}

// ---- one route's map ----
function routeMapHtml(r) {
  const t = r.tile, [W, H] = t.vb;
  const stops = stopList(r).map((s, i) => `<button type="button" class="rm-pin" data-stop="${i}" style="left:${pct(s.at[0], W)};top:${pct(s.at[1], H)}" aria-label="${esc(s.aria)}"><span class="rm-dot">${esc(s.short)}</span></button>`).join("");
  return `<figure class="ra rm" data-route-map data-vbw="${W}">
<figcaption class="ra-top"><span class="ra-k">ROUTE ${esc(r.no)} · ${r.type === "road" ? "ROAD" : "TRAIL"}</span><span class="ra-t">${esc(r.en)}</span><span class="ra-k ra-ink">${r.loop ? "LOOP · " : ""}${km1(r.km)} KM · +${int(r.up)} M</span>${north(t.north)}<span class="ra-n" aria-hidden="true">N</span></figcaption>
<div class="ra-body" style="--ar:${W}/${H}"><div class="ra-canvas" data-ra-canvas><img class="ra-base" src="/assets/routes/map/${esc(r.slug)}.svg" alt="${esc("แผนที่ภาพวาดภูมิประเทศรอบเส้นทาง " + r.name + " เส้นสีส้มคือเส้นทางวิ่ง")}" width="${W}" height="${H}" decoding="async">
<svg class="rm-line" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="rm-band" d="${t.line}"/><path class="rm-dash" d="${t.line}"/></svg>${stops}</div>
<div class="ra-zoom" hidden><button type="button" data-z="in" aria-label="ซูมเข้า">+</button><button type="button" data-z="out" aria-label="ซูมออก">−</button><button type="button" data-z="reset" class="ra-all" hidden>ทั้งเส้น</button></div>
<p class="ra-hint" hidden>ใช้สองนิ้วเพื่อเลื่อนหรือซูมแผนที่</p></div>
<div class="ra-bot"><span class="ra-coord"><span aria-hidden="true">+</span> ${r.start[1].toFixed(4)}° N ${r.start[0].toFixed(4)}° E<small>DEM COPERNICUS · ESA WORLDCOVER · CONTOUR ${t.interval} M</small></span>${scaleBar(t.km1, "1 KM", 0.36)}<span class="ra-idx" aria-hidden="true"><b>HIGH ${int(r.high)} M</b><span>LOW ${int(r.low)} M</span></span></div>
</figure>`;
}
/** Start, the owner's stops (water, take care ...) and the finish, each with its place on the map drawn from the GPX. */
export function stopList(r) {
  const at = (k) => r.tile.along[Math.max(0, Math.min(r.tile.along.length - 1, Math.round(k / 0.25)))];
  const rows = [{ km: 0, title: "จุดสตาร์ท", body: r.startNote || "", short: "S", aria: "จุดสตาร์ท" }];
  for (const s of r.stops) rows.push({ km: s.km, title: STOP_KINDS[s.kind], body: s.text, short: String(Math.round(s.km)), aria: STOP_KINDS[s.kind] + " กิโลเมตรที่ " + km1(s.km), kind: s.kind });
  if (!r.stops.length) for (let k = 5; k < r.km - 1.5; k += 5) rows.push({ km: k, title: "KM " + k, body: "", short: String(k), aria: "กิโลเมตรที่ " + k });
  rows.push({ km: r.km, title: r.loop ? "กลับถึงจุดสตาร์ท" : "จุดจบ", body: "", short: "F", aria: r.loop ? "กลับถึงจุดสตาร์ท" : "จุดจบ" });
  return rows.map((x) => ({ ...x, at: at(x.km) }));
}
/** The height graph from the GPX heights every 100 m. */
export function profileSvg(r, w = 740, h = 120) {
  const p = r.profile, lo = Math.min(...p), hi = Math.max(...p), span = Math.max(hi - lo, 40), top = 8;
  const xy = p.map((e, i) => [(i / Math.max(1, p.length - 1)) * w, h - ((e - lo) / span) * (h - top)]);
  const d = "M0 " + h + " " + xy.map(([x, y]) => "L" + x.toFixed(1) + " " + y.toFixed(1)).join(" ") + " L" + w + " " + h + " Z";
  const marks = stopList(r).map((s, i) => { const j = Math.min(p.length - 1, Math.round(s.km * 10)); const [x, y] = xy[j] || [0, h]; return `<circle data-stop="${i}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5"/>`; }).join("");
  return `<svg class="rt-prof" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${esc("กราฟความสูงตลอดเส้นทาง ต่ำสุด " + int(r.low) + " ม. สูงสุด " + int(r.high) + " ม.")}"><path d="${d}"/>${marks}</svg>`;
}
function thumbSvg(r) {
  return `<svg class="rt-thumb" viewBox="0 0 84 84" aria-hidden="true"><path class="rt-tb" d="${r.thumb}"/><path class="rt-td" d="${r.thumb}"/></svg>`;
}

// ---- /routes/ ----
const folio = (n, en, right = "NORX · 2027") => `<div class="rt-folio" aria-hidden="true"><span>(${String(n).padStart(2, "0")})&#160;&#160;${en}</span><span>${right}</span></div>`;
function checkedText(r) { return r.checkedOn ? "เช็กล่าสุด " + shortDate(r.checkedOn) : ""; }
export function listMain(routes, areas, clubs, { sel = "" } = {}) {
  const groups = areaOrder(routes), road = routes.filter((r) => r.type === "road").length;
  const areaCard = (a, i) => {
    const hosts = (areas[a.id]?.clubs || []).filter((s) => clubs.has(s));
    return `<div class="rt-area" data-area-card="${esc(a.id)}"${a.id === (sel || groups[0]?.id) ? "" : " hidden"}><span class="rt-ak">AREA ${String(i + 1).padStart(2, "0")}</span><strong>${esc(a.name)}</strong><span class="rt-am">${a.rs.length} เส้น · ${kmRange(a.rs)}</span>${hosts.length ? `<span class="rt-ah">คลับ host: ${hosts.map((s) => `<a href="/events/clubs/#club-${esc(s)}">${esc(clubs.get(s))}</a>`).join(", ")}</span>` : ""}<a class="rt-ago" href="#area-${esc(a.id)}">ดูเส้นในพื้นที่นี้</a></div>`;
  };
  const row = (r) => `<li class="rt-row" data-type="${r.type}" data-level="${r.level}" data-area="${esc(r.area)}"><a href="/routes/${esc(r.slug)}/"><span class="rt-no">${esc(r.no)}</span><span class="rt-b"><span class="rt-name">${esc(r.name)}</span><span class="rt-data">${km1(r.km)} KM · +${int(r.up)} M · ${r.type === "road" ? "ROAD" : "TRAIL"}</span><span class="rt-where">อ.${esc(r.district)} · ระดับ${LEVELS[r.level].name}${r.guide ? " · ควรมีคนนำทาง" : ""}${r.checkedOn ? " · " + esc(checkedText(r)) : ""}</span></span>${thumbSvg(r)}</a></li>`;
  const list = groups.map((a) => `<li class="rt-head" id="area-${esc(a.id)}" data-area-head="${esc(a.id)}"><h2>${esc(a.name)}</h2><span data-head-n>${a.rs.length} เส้น</span></li>${a.rs.map(row).join("")}`).join("");
  const chip = (g, v, label, on) => `<button type="button" class="rt-chip" data-g="${g}" data-v="${v}" aria-pressed="${on}">${label}</button>`;
  return `<div class="rt-top">${folio(1, "Running Routes", "CHIANG RAI · 2027")}<p class="rt-crumb"><a href="/events/">Events</a> / Routes</p><h1>Routes.</h1><p class="rt-lead">เส้นที่ NORX วิ่งจริงในเชียงราย ดูระยะ ขึ้นสะสม จุดสตาร์ท และโหลดไฟล์ GPX ลงนาฬิกา</p><p class="rt-meta">${nRoutes(routes.length)} · ${nAreas(groups.length)} · ${int(routes.reduce((t, r) => t + r.km, 0))} KM</p></div>
<div class="rt-grid"><div class="rt-mapcol">${atlasHtml(routes, { sel: sel || groups[0]?.id })}
<p class="rt-hint">แตะจุดส้มบนแผนที่ เพื่อดูเส้นทางในพื้นที่นั้น</p>
<ul class="rt-legend"><li><span class="rt-lg-dot" aria-hidden="true">4</span>พื้นที่วิ่ง ตัวเลขคือจำนวนเส้น</li><li><svg width="22" height="12" aria-hidden="true"><path d="M1 11 C6 3 16 3 21 11" fill="none" stroke="#161512"/><path d="M5 11 C8 6 14 6 17 11" fill="none" stroke="#161512"/></svg>ความสูงชั้นละ 200 ม.</li><li><svg width="22" height="2" aria-hidden="true"><path d="M0 1 H22" stroke="#161512" stroke-dasharray="3 3" opacity=".5"/></svg>เขตอำเภอ</li></ul>
${groups.map(areaCard).join("")}</div>
<div class="rt-listcol"><div class="rt-filters" data-filters hidden><div role="group" aria-label="พื้นทาง">${chip("type", "", "ทั้งหมด", true)}${chip("type", "road", "ถนน", false)}${chip("type", "trail", "เทรล", false)}</div><div role="group" aria-label="ระดับความยาก">${chip("level", "", "ทุกระดับ", true)}${Object.entries(LEVELS).map(([k, v]) => chip("level", k, v.name, false)).join("")}</div></div>
<p class="rt-count" data-count aria-live="polite">${routes.length} เส้น · ถนน ${road} · เทรล ${routes.length - road}</p>
<ul class="rt-list">${list}</ul>
<p class="rt-none" data-none hidden>ไม่มีเส้นที่ตรงกับตัวเลือกนี้ ลองเลือกใหม่อีกครั้ง</p>
<p class="rt-note">ข้อมูลช่วยเตรียมตัว ไม่ใช่ระบบนำทาง โหลดไฟล์ลงนาฬิกาก่อนออกจากบ้าน ถ้าเส้นไหนข้อมูลไม่ตรง <a href="${PAGE_FB}" target="_blank" rel="noopener noreferrer">เปิดเพจ NORX</a></p></div></div>`;
}

// ---- /routes/<slug>/ ----
export function routeMain(r, { routes, areas, clubs, library, runs, now = Date.now() }) {
  const area = areas[r.area] || { clubs: [], places: [] }, lvl = LEVELS[r.level];
  const hosts = area.clubs.filter((s) => clubs.has(s)).map((s) => `<a href="/events/clubs/#club-${esc(s)}">${esc(clubs.get(s))}</a>`);
  const stale = r.checkedOn && daysSince(r.checkedOn, now) > STALE_DAYS;
  const stat = (k, v, cls = "") => `<div><dt>${k}</dt><dd${cls ? ` class="${cls}"` : ""}>${v}</dd></div>`;
  const stops = stopList(r);
  const guide = r.guide ? `<section class="rt-guide"><h2>เส้นนี้ควรมีคนนำทาง</h2><p>${r.guideNote ? esc(r.guideNote) + " " : ""}ทักแชทเพจ NORX ได้ เราจะช่วยต่อให้คุยกับคนนำทางในพื้นที่</p>${hosts.length ? `<p class="rt-hosts">คลับ host ในพื้นที่นี้: ${hosts.join(", ")}</p>` : ""}<a class="rt-btn" href="${PAGE_FB}" target="_blank" rel="noopener noreferrer">เปิดเพจ NORX เพื่อหาคนนำทาง</a></section>` : "";
  const level = `<section class="rt-level"><p class="rt-lv"><strong>ระดับ${lvl.name}</strong></p><p>${esc(lvl.text)}</p><details><summary>ดูความหมายของทุกระดับ</summary><ul>${Object.entries(LEVELS).map(([k, v]) => `<li${k === r.level ? ' class="is-on"' : ""}><strong>${v.name}</strong><span>${esc(v.text)}</span></li>`).join("")}</ul></details></section>`;
  const along = `<section class="rt-along" aria-labelledby="along-h">${folio(1, "Along the way", "KM 0–" + km1(r.km))}<h2 id="along-h">ระหว่างทาง</h2><p class="rt-sub">แตะจุดไหน จุดนั้นจะขึ้นสีส้มบนแผนที่และกราฟ</p>${profileSvg(r)}<div class="rt-axis" aria-hidden="true"><span>KM 0</span><span>KM ${km1(r.km / 2)}</span><span>KM ${km1(r.km)}</span></div>
<ol class="rt-stops">${stops.map((s, i) => `<li><button type="button" data-stop="${i}" aria-pressed="false"><span class="rt-km">KM ${km1(s.km)}</span><span class="rt-st"><strong>${esc(s.title)}</strong>${s.body ? `<span>${esc(s.body)}</span>` : ""}</span></button></li>`).join("")}</ol>
${r.stops.length ? "" : `<p class="rt-small">จุดเติมน้ำและช่วงที่ต้องระวัง NORX จะเพิ่มหลังเช็กเส้นทาง</p>`}</section>`;
  // places the owner picked for this area, nearest to this route's start first
  const s0 = startLL(r), picked = area.places.map((id) => library.find((p) => p.id === id)).filter(Boolean)
    .map((p) => ({ p, at: latLng(p.point) })).map((x) => ({ ...x, km: x.at ? kmBetween(s0, x.at) : null })).sort((a, b) => (a.km ?? 99) - (b.km ?? 99));
  const kindName = { food: "ที่กิน", cafe: "กาแฟ", stay: "ที่พัก" };
  const places = picked.length ? `<section class="rt-places" aria-labelledby="pl-h">${folio(2, "Eat · Stay")}<h2 id="pl-h">กินพักใกล้จุดสตาร์ท</h2><ul>${picked.map(({ p, at, km }) => {
    const go = at ? `https://www.google.com/maps/dir/?api=1&origin=${s0.join(",")}&destination=${at.join(",")}` : "";
    return `<li><span class="rt-pk">${esc(kindName[p.kind] || "ที่แวะ")}</span><strong>${esc(p.name)}</strong>${km !== null ? `<span class="rt-pm">ห่างจุดสตาร์ท ${km1(km)} กม.</span>` : ""}${p.norx && p.norxNote ? `<span class="rt-pn">${esc(p.norxNote)}</span>` : ""}${go ? `<a href="${esc(go)}" target="_blank" rel="noopener noreferrer">เส้นทางจากจุดสตาร์ท</a>` : ""}</li>`;
  }).join("")}</ul></section>` : "";
  const runRow = (x) => `<li><a href="${esc(x.url)}"><span class="rt-rd">${esc(shortDate(x.date))}</span><span class="rt-rt">${esc(x.title)}</span></a></li>`;
  const group = runs.next.length || runs.past.length ? `<section class="rt-runs" aria-labelledby="run-h">${folio(3, "Run with us")}<h2 id="run-h">วิ่งกับกลุ่ม</h2>${runs.next.length ? `<p class="rt-sub">นัดวิ่งของ NORX บนเส้นนี้</p><ul>${runs.next.map(runRow).join("")}</ul>` : ""}${runs.past.length ? `<p class="rt-sub">NORX เคยวิ่งเส้นนี้</p><ul>${runs.past.map(runRow).join("")}</ul>` : ""}</section>` : "";
  const near = r.near.map((n) => routes.find((x) => x.slug === n.slug && x.visible)).filter(Boolean);
  const nearHtml = near.length ? `<section class="rt-near" aria-labelledby="near-h">${folio(4, "Nearby routes")}<h2 id="near-h">เส้นใกล้กัน</h2><ul>${near.map((x) => `<li><a href="/routes/${esc(x.slug)}/"><span class="rt-no">${esc(x.no)}</span><span class="rt-b"><span class="rt-name">${esc(x.name)}</span><span class="rt-data">${km1(x.km)} KM · ${x.type === "road" ? "ROAD" : "TRAIL"} · ห่าง ${km1(r.near.find((n) => n.slug === x.slug).km)} KM</span></span></a></li>`).join("")}</ul></section>` : "";
  const photo = r.photo ? `<figure class="rt-photo"><img src="${esc(r.photo.src)}" width="${r.photo.w}" height="${r.photo.h}" alt="${esc(r.photo.alt)}" loading="lazy" decoding="async"><figcaption>${esc(r.photo.cap)}</figcaption></figure>` : "";
  const startBox = r.startNote || r.parking ? `<section class="rt-start"><h2>จุดสตาร์ทและที่จอดรถ</h2>${r.startNote ? `<p>${esc(r.startNote)}</p>` : ""}${r.parking ? `<p><strong>ที่จอดรถ</strong> ${esc(r.parking)}</p>` : ""}</section>` : "";
  return `<div class="rt-one">
<div class="rt-hero">${folio(r.no, "Route · " + (r.type === "road" ? "Road" : "Trail"), "CHIANG RAI")}<p class="rt-crumb"><a href="/routes/">Routes</a> / ${esc(r.no)}</p><p class="rt-en" aria-hidden="true">${esc(r.en)}</p><h1>${esc(r.name)}</h1><p class="rt-dist">อ.${esc(r.district)} จ.เชียงราย${r.checkedOn ? " · " + esc(checkedText(r)) : ""}</p></div>
${routeMapHtml(r)}
<div class="rt-grid2"><div class="rt-side">
<dl class="rt-stats">${stat("ระยะ", km1(r.km) + " KM")}${stat("ขึ้นสะสม", "+" + int(r.up) + " M")}${stat("ลงสะสม", "−" + int(r.down) + " M")}${stat("จุดสูงสุด", int(r.high) + " M")}${stat("ชันสุด", r.steep + "%")}${stat("พื้นทาง", TYPE_NAME[r.type], "th")}</dl>
<p class="rt-small">ตัวเลขทั้งหมดคิดจากไฟล์ GPX ของ NORX · ชันสุดวัดช่วง 200 ม.</p>
<div class="rt-acts"><a class="rt-btn" href="/assets/routes/gpx/${esc(r.slug)}.gpx" download="${esc("NORX-" + r.slug + ".gpx")}">โหลดไฟล์ GPX ลงนาฬิกา</a><a class="rt-btn is-line" href="${esc(mapsDir(r))}" target="_blank" rel="noopener noreferrer">นำทางไปจุดสตาร์ทใน Google Maps</a><button type="button" class="rt-btn is-line" id="rt-share" hidden>แชร์เส้นนี้</button></div>
${stale ? `<p class="rt-stale"><strong>เส้นนี้เช็กล่าสุดนานแล้ว</strong> สภาพทางอาจเปลี่ยน ทักแชทเพจ NORX ถามก่อนไปได้</p>` : ""}
${guide}${level}${startBox}${!r.guide && hosts.length ? `<p class="rt-hosts">คลับ host ในพื้นที่นี้: ${hosts.join(", ")}</p>` : ""}
</div><div class="rt-mainc">
${r.note ? `<div class="rt-notebox"><p>${esc(r.note)}</p></div>` : ""}${along}${photo}${places}${group}${nearHtml}
<p class="rt-note">ข้อมูลช่วยเตรียมตัว ไม่ใช่ระบบนำทาง โหลดไฟล์ลงนาฬิกาก่อนออกจากบ้าน</p>
</div></div></div>
<script type="application/json" id="rt-data">${JSON.stringify({ stops: stops.length }).replace(/</g, "\\u003c")}</script>`;
}

// ---- the home page section (แมน "ทำรอบนี้เลย" 2 Jan 2027; mockup HomeRoutes) ----
/** Start here row 01 on the homepage (2 Jan 2027: replaces Community, which has its own section and menu entry). */
export function startRow(routes) {
  const shown = routes.filter((r) => r.visible);
  return `<li><a href="/routes/" data-internal><span class="hf-n" aria-hidden="true">01</span><span class="hf-b"><span class="hf-k">Running Routes</span><span class="hf-t">เส้นทางวิ่งในเชียงราย</span><span class="hf-m" data-hf="routes">${shown.length} เส้น ถนนและเทรล · โหลด GPX</span></span></a></li>`;
}
export function homeSection(routes) {
  const shown = routes.filter((r) => r.visible);
  if (!shown.length) return "";
  const groups = areaOrder(shown), road = shown.filter((r) => r.type === "road").length;
  return `<section id="routes" class="hf-routes" aria-labelledby="routes-h"><div class="hf-in"><div class="hr-text"><div class="ds-folio hr-folio" aria-hidden="true"><span>(02)&#160;&#160;Running Routes</span><span>NORX · <span class="ds-yr">2027</span></span></div><h2 id="routes-h" class="hf-h">วิ่งที่ไหน<span class="ac">ในเชียงราย</span></h2><p class="hf-sub">เส้นถนนและเทรลที่ NORX วิ่งจริง ดูระยะ ขึ้นสะสม จุดสตาร์ท และโหลดไฟล์ GPX ลงนาฬิกา</p>
<p class="hr-line">${nRoutes(shown.length)} · ${nAreas(groups.length)}${road ? " · ROAD " + road : ""}${shown.length - road ? " · TRAIL " + (shown.length - road) : ""}</p><a class="hf-btn" href="/routes/" data-internal>ดูเส้นทางทั้งหมด</a>
<ol class="hr-areas">${groups.map((a, i) => `<li><a href="/routes/?area=${esc(a.id)}#area-${esc(a.id)}" data-internal><span class="hr-n">${String(i + 1).padStart(2, "0")}</span><span class="hr-a">${esc(a.name)}</span><span class="hr-m">${a.rs.length} เส้น · ${kmRange(a.rs)}</span></a></li>`).join("")}</ol></div>
<div class="hr-map">${atlasHtml(shown, { link: true, id: "ra-home" })}<p class="rt-hint">แตะจุดส้มบนแผนที่ เพื่อดูเส้นทางในพื้นที่นั้น</p></div></div></section>`;
}

// ---- page shell and routing ----
function head({ title, desc, url, image, ld, preload }) {
  return `<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="NORX : Crafting Movement"><meta property="og:locale" content="th_TH">
<meta property="og:url" content="${esc(url)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(image)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
${preload === "/assets/routes/chiang-rai.svg" ? `<link rel="preload" href="/assets/routes/chiang-rai-m.svg" as="image" media="(max-width: 699px)"><link rel="preload" href="/assets/routes/chiang-rai.svg" as="image" media="(min-width: 700px)">` : preload ? `<link rel="preload" href="${esc(preload)}" as="image">` : ""}
${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>` : ""}`;
}
export const OG_VERSION = "1";
const SCRIPT = `<script src="/assets/routes/routes.js?v=1" defer></script>`;
async function shellText(env, origin) {
  let r = await env.ASSETS.fetch(new Request(origin + "/assets/routes/shell"));
  if (r.status >= 300 && r.status < 400 && r.headers.get("Location")) r = await env.ASSETS.fetch(new Request(new URL(r.headers.get("Location"), origin)));
  if (!r.ok) throw new Error("SHELL");
  return r.text();
}
const html = (body, method, status = 200, cache = "no-cache") => new Response(method === "HEAD" ? null : body, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": cache, "X-Content-Type-Options": "nosniff" } });
const unavailable = () => new Response("<!doctype html><meta charset=utf-8><title>NORX</title><p>โหลดหน้าเส้นทางไม่ได้ตอนนี้ ลองใหม่อีกครั้ง</p>", { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Retry-After": "300", "Cache-Control": "no-store" } });
const LIST = /^\/routes\/?$/, ONE = /^\/routes\/([a-z0-9][a-z0-9-]{1,59})(\/?)$/;

/** For the sitemap: every route that is shown. */
export async function routesSitemap(db) {
  const { routes } = await routeState(db);
  return routes.filter((r) => r.visible).map((r) => ({ slug: r.slug, lastmod: String(r.updatedAt || "").slice(0, 10) || null }));
}

export function listLd(routes, origin) {
  return { "@context": "https://schema.org", "@type": "ItemList", name: "เส้นทางวิ่งในเชียงราย โดย NORX", itemListElement: routes.map((r, i) => ({ "@type": "ListItem", position: i + 1, url: origin + "/routes/" + r.slug + "/", name: r.name })) };
}
export function routeLd(r, origin) {
  const url = origin + "/routes/" + r.slug + "/";
  return [{ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "NORX", item: origin + "/" }, { "@type": "ListItem", position: 2, name: "Routes", item: origin + "/routes/" }, { "@type": "ListItem", position: 3, name: r.name, item: url }] },
    { "@context": "https://schema.org", "@type": "Place", name: "จุดสตาร์ท " + r.name, url, geo: { "@type": "GeoCoordinates", latitude: +r.start[1].toFixed(6), longitude: +r.start[0].toFixed(6) },
      address: { "@type": "PostalAddress", addressLocality: "อำเภอ" + r.district, addressRegion: "เชียงราย", addressCountry: "TH" } }];
}
export const routeDesc = (r) => `${TYPE_NAME[r.type]} ${km1(r.km)} กม. ขึ้นสะสม ${int(r.up)} ม. ระดับ${LEVELS[r.level].name} จุดสตาร์ท อ.${r.district} จ.เชียงราย ดูแผนที่ กราฟความสูง และโหลดไฟล์ GPX ลงนาฬิกา · ${r.en} running route, Chiang Rai`;

export async function routesFetch(request, env, now = Date.now()) {
  const url = new URL(request.url), p = url.pathname;
  if (!LIST.test(p) && !ONE.test(p)) return null;
  if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  const origin = url.origin === PROD ? PROD : url.origin;
  if (p === "/routes") return Response.redirect(origin + "/routes/" + url.search, 301);
  let state, shell, clubs;
  try { [state, shell, clubs] = await Promise.all([routeState(env.EVENTS_DB), shellText(env, url.origin), shownClubs(env.EVENTS_DB)]); } catch { return unavailable(); }
  const shown = state.routes.filter((r) => r.visible);
  if (LIST.test(p)) {
    const sel = AREA_IDS.includes(url.searchParams.get("area")) ? url.searchParams.get("area") : "";
    const desc = "เส้นทางวิ่งถนนและเทรลในเชียงรายที่ NORX วิ่งจริง " + shown.length + " เส้น ดูระยะ ขึ้นสะสม ระดับความยาก จุดสตาร์ท และโหลดไฟล์ GPX · Running and trail routes in Chiang Rai";
    return html(fill(shell, head({ title: "เส้นทางวิ่งในเชียงราย · Routes — NORX", desc, url: origin + "/routes/", image: origin + "/assets/routes/og/routes.jpg?v=" + OG_VERSION, ld: listLd(shown, origin), preload: "/assets/routes/chiang-rai.svg" }), listMain(shown, state.areas, clubs, { sel }), SCRIPT), request.method);
  }
  const m = ONE.exec(p);
  if (!m[2]) return Response.redirect(origin + "/routes/" + m[1] + "/", 301);
  const r = shown.find((x) => x.slug === m[1]);
  if (!r) {
    return html(fill(shell, head({ title: "ไม่พบเส้นทางนี้ — NORX", desc: "ไม่พบเส้นทางนี้ใน Routes ของ NORX", url: origin + "/routes/", image: origin + "/assets/routes/og/routes.jpg?v=" + OG_VERSION }).replace(/<link rel="canonical"[^>]*>/, '<meta name="robots" content="noindex">'),
      `<div class="rt-top"><h1>ไม่พบเส้นทางนี้</h1><p class="rt-lead">เส้นทางอาจถูกซ่อนหรือย้ายแล้ว</p><p><a class="rt-btn" href="/routes/">ดูเส้นทางทั้งหมด</a></p></div>`), request.method, 404, "no-store");
  }
  let library = PLACES, runs = { next: [], past: [] };
  try { [library, runs] = await Promise.all([placeLibrary(env.EVENTS_DB), runsOnRoute(env.EVENTS_DB, r.slug, now)]); } catch { return unavailable(); }
  const title = r.name + " · เส้นทางวิ่ง" + TYPE_NAME[r.type] + " อ." + r.district + " เชียงราย — NORX Routes";
  return html(fill(shell, head({ title, desc: routeDesc(r), url: origin + "/routes/" + r.slug + "/", image: origin + "/assets/routes/og/" + r.slug + ".jpg?v=" + OG_VERSION, ld: routeLd(r, origin), preload: "/assets/routes/map/" + r.slug + ".svg" }),
    routeMain(r, { routes: shown, areas: state.areas, clubs, library, runs, now }), SCRIPT), request.method);
}
