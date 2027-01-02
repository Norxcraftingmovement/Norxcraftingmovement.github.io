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
/** The Routes block laid out as the approved mockup (canvas "NORX หน้าเส้นทางวิ่ง ภาพจำลอง", boards Cream*, แมน 2 Jan 2027:
 *  "ให้ดูการจัดวาง ไม่ได้ให้เปลี่ยนเว็บผม", "ลงโค้ดได้เลย"): heading and numbers, the framed map, legend, the chosen area with its
 *  routes on one distance scale, and the area index. `page` true: the /routes/ page (h1, folio 01); else the homepage (h2, folio 02). */
export function atlasBlock(routes, { sel = "", page = false, id = "ra" } = {}) {
  const [W, H] = PROVINCE.vb, dots = areaDots(routes), groups = areaOrder(routes), total = routes.reduce((s, r) => s + r.km, 0);
  if (!dots.length) return "";
  const on = dots.some((d) => d.id === sel) ? sel : dots[0].id, n2 = (v) => String(v).padStart(2, "0");
  const maxKm = Math.max(...routes.map((r) => r.km));
  const H_ = page ? "h1" : "h2";
  const arrow = (cls) => `<svg class="${cls}" viewBox="0 0 28 32" role="img" aria-label="ทิศเหนือ"><text x="14" y="7" text-anchor="middle">N</text><g transform="rotate(${Number(PROVINCE.north).toFixed(1)} 14 20)"><path d="M14 10 L22 30 L14 25 L6 30 Z"/></g></svg>`;
  const stat = (v, k) => `<div class="cx-st"><b>${v}</b><span>${k}</span></div>`;
  const head = `<div class="cx-fol" aria-hidden="true"><span><b>(${page ? "01" : "02"})</b>/ Running routes</span><span class="cx-fm">[ TH · 57 ]</span><span class="cx-fd">Chiang Rai / NORX 2027</span></div>
<div class="cx-head"><${H_} class="cx-h" id="${page ? "routes-h1" : "routes-h"}">Routes<span class="cx-pt" aria-hidden="true">.</span><span class="vh"> เส้นทางวิ่งในเชียงราย</span></${H_}>${arrow("cx-nm")}
<div class="cx-side"><p class="cx-th" aria-hidden="true">เส้นทางวิ่ง<span class="cx-ac">ในเชียงราย</span></p><div class="cx-stats" data-cx-stats>${stat(n2(routes.length), routes.length === 1 ? "Route" : "Routes")}${stat(n2(groups.length), groups.length === 1 ? "Area" : "Areas")}${stat(int(total), "KM")}</div></div></div>`;
  const lms = PROVINCE.landmarks.map((l) => `<img class="ra-lm" src="/assets/routes/lm/${esc(l.key)}.svg" alt="" width="100" height="${Math.round(100 * l.ar)}" loading="lazy" decoding="async" style="left:${pct(l.at[0], W)};top:${pct(l.at[1], H)}">`).join("");
  // แมน 2 Jan 14:56: "คัดลาวเมียนม่าออก ใส่ ชร" — no neighbour names; the province's own name sits in the empty corner
  const mm = PROVINCE.countries.find((c) => /myanmar/i.test(c.en)) || { label: [300, 90] };
  const labs = `<span class="ra-country cx-prov" style="left:${pct(mm.label[0], W)};top:${pct(mm.label[1], H)}" lang="en">Chiang Rai</span>`;
  const pins = dots.map((d) => `<button type="button" class="ra-pin${d.id === on ? " is-on" : ""}" style="left:${pct(d.x, W)};top:${pct(d.y, H)}" aria-label="${esc(d.name + " " + d.n + " เส้นทาง")}" aria-pressed="${d.id === on}" data-area="${esc(d.id)}" data-x="${d.x.toFixed(1)}" data-y="${d.y.toFixed(1)}"><span class="ra-dot ds-n">${d.n}</span></button>`).join("");
  const sd = dots.find((d) => d.id === on), tag = tagAt(sd, W, false);
  const map = `<figure class="cx-map ra" id="${esc(id)}" data-atlas data-vbw="${W}" data-vbh="${H}">
<div class="cx-ticks" aria-hidden="true"></div><span class="cx-coord" aria-hidden="true">+ 19.91° N 99.83° E</span>${arrow("cx-nd")}
<div class="ra-body" style="--ar:${W}/${H}"><div class="ra-canvas" data-ra-canvas><picture><source media="(max-width: 699px)" srcset="/assets/routes/chiang-rai-m.svg" width="${W}" height="${H}"><img class="ra-base" src="/assets/routes/chiang-rai.svg" alt="แผนที่จังหวัดเชียงรายแบบภาพวาด ดอยซ้อนเป็นชั้นตามความสูงจริง จุดสีส้มคือพื้นที่ที่มีเส้นทางวิ่ง" width="${W}" height="${H}" decoding="async"></picture>${lms}${labs}
<svg class="cx-lead" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path data-cx-line d="${tag.d}"/></svg>${pins}<span class="cx-tag${tag.left ? " is-left" : ""}" data-cx-tag aria-hidden="true" style="left:${pct(tag.lx, W)};top:${pct(tag.ly, H)}">${esc(sd.name)}</span></div>
<p class="ra-hint" hidden>ใช้สองนิ้วเพื่อเลื่อนหรือซูมแผนที่</p></div>
<div class="ra-zoom" hidden><button type="button" data-z="in" aria-label="ซูมเข้า">+</button><button type="button" data-z="out" aria-label="ซูมออก">−</button><button type="button" data-z="reset" class="ra-all" hidden>ทั้งจังหวัด</button></div></figure>`;
  const legend = `<div class="cx-leg"><span><span class="cx-ld ds-n" aria-hidden="true">3</span>จำนวนเส้นทาง</span><span><svg width="20" height="12" aria-hidden="true"><path d="M1 11 C5 1 15 1 19 11" fill="none" stroke="#161512" stroke-width="1.3"/></svg>เส้นชั้นความสูง</span><span><svg width="24" height="4" aria-hidden="true"><path d="M0 2 H24" stroke="#161512" stroke-dasharray="3 3"/></svg>เขตอำเภอ</span><small class="cx-cred">Fig. 01 · DEM Copernicus · © OpenStreetMap · ESA WorldCover</small></div>`;
  const panels = groups.map((g, i) => {
    const rows = g.rs.map((r) => `<li data-type="${r.type}" data-level="${r.level}"${page ? ` data-km="${r.km}" data-search="${esc([r.name, r.en, r.district, g.name, r.slug, km1(r.km) + " กม."].join(" "))}"` : ""}><a href="/routes/${esc(r.slug)}/"><span class="cx-rn">${esc(r.name)}<span class="cx-rm">${TYPE_NAME[r.type]} · ${LEVELS[r.level].name}${r.guide ? " · ควรมีคนนำทาง" : ""}</span></span><span class="cx-bar" aria-hidden="true"><i style="width:${((r.km / maxKm) * 100).toFixed(1)}%"></i></span><span class="cx-rk">${km1(r.km)} KM</span></a></li>`).join("");
    return `<div class="cx-area" data-area-card="${esc(g.id)}"${g.id === on ? "" : " hidden"}><div class="cx-al"><p class="cx-ano">AREA ${n2(i + 1)} / ${n2(groups.length)}</p><h3 class="cx-an">${esc(g.name)}</h3><p class="cx-asum">${g.rs.length} เส้นทาง · ${g.rs.length > 6 ? kmRange(g.rs).replace(/ KM$/, "") : g.rs.map((r) => km1(r.km)).join(" / ")} กม.</p></div>
<div class="cx-ar"><p class="cx-dk">Distance / km<span> · same scale for every area</span></p><ul class="cx-rs">${rows}</ul>${page ? `<a class="cx-more" data-area-link="${esc(g.id)}" href="#all-h" hidden>ดูเส้นทางในพื้นที่นี้</a>` : `<a class="cx-more" href="/routes/?area=${encodeURIComponent(g.id)}#all-h" hidden>ดูเส้นทางในพื้นที่นี้</a>`}</div></div>`;
  }).join("");
  const idx = `<div class="cx-idx"><span class="cx-il"><span class="cx-im">Area index</span><span class="cx-id">Select area</span></span><div class="cx-ib" role="group" aria-label="เลือกพื้นที่">${page ? `<button class="cx-every" type="button" data-pick="" aria-label="ทุกพื้นที่" aria-pressed="${!sel}">ทั้งหมด</button>` : ""}${groups.map((g, i) => `<button type="button" data-pick="${esc(g.id)}" aria-pressed="${g.id === (page ? sel : on)}" aria-label="${esc("พื้นที่ " + (i + 1) + " " + g.name)}">${n2(i + 1)}</button>`).join("")}</div><span class="cx-id cx-ie">NORX / Route atlas</span></div>`;
  // the area index sits right under the map, above the list it changes, so it stays put when a longer or shorter list opens
  // (แมน 2 Jan 14:44: "กดปุ้บ ถ้ารายชื่อยาว ต้องเลื่อนลงมาดู ละเลื่อนขึ้น")
  return `<div class="cx" data-cx>${head}${map}${legend}${idx}${panels}</div>`;
}
/** Where the chosen area's name box sits (map units), as in the mockup: beside the dot, up, inside the frame. */
export function tagAt(d, W, mob) {
  const left = d.x >= (mob ? 500 : 720), lx = d.x + (left ? -40 : 40), ly = Math.max(mob ? 95 : 60, d.y - (mob ? 70 : 80));
  return { left, lx, ly, d: `M${d.x.toFixed(1)} ${d.y.toFixed(1)} L${lx.toFixed(1)} ${ly.toFixed(1)}` };
}

// ---- one route's map ----
function routeMapHtml(r) {
  const t = r.tile, [W, H] = t.vb;
  const stops = stopList(r).map((s, i) => `<button type="button" class="rm-pin" data-stop="${i}" style="left:${pct(s.at[0], W)};top:${pct(s.at[1], H)}" aria-label="${esc(s.aria)}"><span class="rm-dot ds-n">${esc(s.short)}</span></button>`).join("");
  // 2 Jan 14:55 (แมน: "ดูการจัดวางตัวหนังสือ"): the same map sheet as the province map; the name stays in the page head only
  return `<div class="rm-wrap"><figure class="cx-map ra rm" data-route-map data-vbw="${W}" data-vbh="${H}">
<div class="cx-ticks" aria-hidden="true"></div><span class="cx-coord" aria-hidden="true">+ ${r.start[1].toFixed(4)}° N ${r.start[0].toFixed(4)}° E</span>
<div class="ra-body" style="--ar:${W}/${H}"><div class="ra-canvas" data-ra-canvas><img class="ra-base" src="/assets/routes/map/${esc(r.slug)}.svg" alt="${esc("แผนที่ภาพวาดภูมิประเทศรอบเส้นทาง " + r.name + " เส้นสีส้มคือเส้นทางวิ่ง")}" width="${W}" height="${H}" decoding="async">
<svg class="rm-line" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="rm-band" d="${t.line}"/><path class="rm-dash" d="${t.line}"/></svg>${stops}</div>
<p class="ra-hint" hidden>ใช้สองนิ้วเพื่อเลื่อนหรือซูมแผนที่</p></div>
<div class="ra-zoom" hidden><button type="button" data-z="in" aria-label="ซูมเข้า">+</button><button type="button" data-z="out" aria-label="ซูมออก">−</button><button type="button" data-z="reset" class="ra-all" hidden>ทั้งเส้น</button></div></figure>
<div class="cx-leg rm-leg"><span class="rm-hl">High ${int(r.high)} m · Low ${int(r.low)} m</span>${north(t.north)}<small class="cx-cred">Fig. 01 · ${r.loop ? "Loop · " : ""}${km1(r.km)} km · +${int(r.up)} m · DEM Copernicus · ESA WorldCover · contour ${t.interval} m</small></div></div>`;
}
/** Start, the owner's stops (water, take care ...) and the finish, each with its place on the map drawn from the GPX. */
export function stopList(r) {
  const at = (k) => r.tile.along[Math.max(0, Math.min(r.tile.along.length - 1, Math.round(k / 0.25)))];
  const rows = [{ km: 0, title: "จุดสตาร์ท", body: r.startNote || "", short: "S", aria: "จุดสตาร์ท" }];
  for (const s of r.stops) rows.push({ km: s.km, title: STOP_KINDS[s.kind], body: s.text, short: String(Math.round(s.km)), aria: STOP_KINDS[s.kind] + " กิโลเมตรที่ " + km1(s.km), kind: s.kind });
  if (!r.stops.length) for (let k = 5; k < r.km - 1.5; k += 5) rows.push({ km: k, title: "", body: "", short: String(k), aria: "กิโลเมตรที่ " + k });
  rows.push({ km: r.km, title: r.loop ? "กลับถึงจุดสตาร์ท" : "จุดจบ", body: "", short: "F", aria: r.loop ? "กลับถึงจุดสตาร์ท" : "จุดจบ" });
  return rows.map((x) => ({ ...x, at: at(x.km) }));
}
/** The height graph from the GPX heights every 100 m. */
export function profileSvg(r, w = 740, h = 120) {
  const p = r.profile, lo = Math.min(...p), hi = Math.max(...p), span = Math.max(hi - lo, 40), top = 8;
  const xy = p.map((e, i) => [(i / Math.max(1, p.length - 1)) * w, h - ((e - lo) / span) * (h - top)]);
  const d = "M0 " + h + " " + xy.map(([x, y]) => "L" + x.toFixed(1) + " " + y.toFixed(1)).join(" ") + " L" + w + " " + h + " Z";
  // the stop marks sit over the graph as round dots; inside the stretched SVG they came out as ovals (แมน's screenshot, 2 Jan)
  const marks = stopList(r).map((s, i) => { const j = Math.min(p.length - 1, Math.round(s.km * 10)); const [x, y] = xy[j] || [0, h]; return `<span class="rt-pm ds-n" data-stop="${i}" style="left:${(x / w * 100).toFixed(2)}%;top:${(y / h * 100).toFixed(2)}%"></span>`; }).join("");
  return `<div class="rt-pw"><svg class="rt-prof" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${esc("กราฟความสูงตลอดเส้นทาง ต่ำสุด " + int(r.low) + " ม. สูงสุด " + int(r.high) + " ม.")}"><path d="${d}"/></svg>${marks}</div>`;
}

// ---- /routes/ ----
const folio = (n, en, right = "NORX · 2027") => `<div class="cx-fol" aria-hidden="true"><span><b>(${String(n).padStart(2, "0")})</b>/ ${en}</span><span>${right}</span></div>`;
function checkedText(r) { return r.checkedOn ? "เช็กล่าสุด " + shortDate(r.checkedOn) : ""; }
export function listMain(routes, areas, clubs, { sel = "" } = {}) {
  const groups = areaOrder(routes), n2 = (v) => String(v).padStart(2, "0");
  let k = 0;
  const row = (r) => `<li class="rt-row" data-type="${r.type}" data-level="${r.level}" data-area="${esc(r.area)}" data-km="${r.km}" data-search="${esc([r.name, r.en, r.district, AREAS[r.area], r.slug, km1(r.km) + " กม."].join(" "))}"><a href="/routes/${esc(r.slug)}/"><span class="rt-no">${n2(++k)}</span><span class="rt-b"><span class="rt-name">${esc(r.name)}</span>${listTags(r)}</span><span class="rt-lk">${km1(r.km)}<small>KM</small></span></a></li>`;
  const list = groups.map((a, i) => {
    const hosts = (areas[a.id]?.clubs || []).filter((s) => clubs.has(s));
    return `<li class="rt-area" id="area-${esc(a.id)}" data-route-group="${esc(a.id)}"><details data-area-fold="${esc(a.id)}"${a.id === sel ? " open" : ""}><summary class="rt-head" data-area-head="${esc(a.id)}"><span class="rt-area-title"><span class="rt-hn">AREA ${n2(i + 1)}</span><strong>${esc(a.name)}</strong></span><span class="rt-area-count"><span data-head-n>${nRoutes(a.rs.length)}</span><span class="rt-area-icon" aria-hidden="true"></span></span></summary><ul class="rt-area-list">${hosts.length ? `<li class="rt-hosts">คลับ host: ${hosts.map((s) => `<a href="/events/clubs/#club-${esc(s)}">${esc(clubs.get(s))}</a>`).join(", ")}</li>` : ""}${a.rs.map(row).join("")}</ul><div class="rt-pages" data-route-pages hidden><p data-route-progress></p><button type="button" class="rt-btn is-line" data-route-more hidden>ดูเส้นทางเพิ่มเติม</button></div></details></li>`;
  }).join("");
  const chip = (g, v, label, on) => `<button type="button" class="rt-chip" data-g="${g}" data-v="${v}" aria-pressed="${on}">${label}</button>`;
  return `<div class="rt-wrap">${atlasBlock(routes, { sel, page: true })}
<section class="rt-all" aria-labelledby="all-h"><div class="cx-fol"><span><b>(02)</b>/ <span id="all-h">All routes</span></span><span data-count aria-live="polite">${nRoutes(routes.length)}</span></div>
<div class="rt-filters" data-filters hidden>
  <div class="rt-find"><label class="rt-find-q">ค้นหาเส้นทาง<input type="search" data-route-q placeholder="ชื่อเส้นทาง หรือพื้นที่" maxlength="100" autocomplete="off"></label><label>พื้นที่<select data-route-area><option value="">ทุกพื้นที่</option>${groups.map((a) => `<option value="${esc(a.id)}"${a.id === sel ? " selected" : ""}>${esc(a.name)}</option>`).join("")}</select></label><label>ระยะทาง<select data-route-distance><option value="">ทุกระยะ</option><option value="short">ต่ำกว่า 10 กม.</option><option value="medium">10–20 กม.</option><option value="long">มากกว่า 20 กม.</option></select></label></div>
  <div class="rt-chipline" role="group" aria-label="พื้นทาง">${chip("type", "", "ทุกแบบ", true)}${chip("type", "road", "ถนน", false)}${chip("type", "trail", "เทรล", false)}</div><div class="rt-chipline" role="group" aria-label="ระดับความยาก">${chip("level", "", "ทุกระดับ", true)}${Object.entries(LEVELS).map(([k, v]) => chip("level", k, v.name, false)).join("")}</div>
  <button type="button" class="rt-clear" data-route-clear hidden>ล้างตัวกรอง</button>
</div>
<ul class="rt-list">${list}</ul>
<p class="rt-none" data-none hidden>ไม่มีเส้นที่ตรงกับตัวเลือกนี้ ลองเลือกใหม่อีกครั้ง</p>
<p class="rt-note">ข้อมูลช่วยเตรียมตัว ไม่ใช่ระบบนำทาง โหลดไฟล์ลงนาฬิกาก่อนออกจากบ้าน ถ้าเส้นไหนข้อมูลไม่ตรง <a href="${PAGE_FB}" target="_blank" rel="noopener noreferrer">เปิดเพจ NORX</a></p></section></div>`;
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
<ol class="rt-stops">${stops.map((s, i) => `<li><button type="button" data-stop="${i}" aria-pressed="false"><span class="rt-km">KM ${km1(s.km)}</span><span class="rt-st">${s.title ? `<strong>${esc(s.title)}</strong>` : ""}${s.body ? `<span>${esc(s.body)}</span>` : ""}</span></button></li>`).join("")}</ol>
${r.stops.length ? "" : `<p class="rt-small">จุดเติมน้ำและช่วงที่ต้องระวัง NORX จะเพิ่มหลังเช็กเส้นทาง</p>`}</section>`;
  // places the owner picked for this area, nearest to this route's start first
  const s0 = startLL(r), picked = area.places.map((id) => library.find((p) => p.id === id)).filter(Boolean)
    .map((p) => ({ p, at: latLng(p.point) })).map((x) => ({ ...x, km: x.at ? kmBetween(s0, x.at) : null })).sort((a, b) => (a.km ?? 99) - (b.km ?? 99));
  // [Luna] Keep the picked places and their exact map links. Separate food/cafe from stays and put distance upfront.
  const kindName = { food: "ร้านอาหาร", cafe: "คาเฟ่", stay: "ที่พัก" };
  const placeRow = ({ p, at, km }) => {
    const go = at ? `https://www.google.com/maps/dir/?api=1&origin=${s0.join(",")}&destination=${at.join(",")}` : "";
    const where = [p.area, p.district && "อ." + p.district].filter(Boolean).join(" ");
    const dist = km !== null ? `<span class="rt-pm" title="ห่างจุดสตาร์ท ${km1(km)} กม. (เส้นตรง)">${km < 0.1 ? "น้อยกว่า 100 ม." : km1(km) + " กม."} <small>เส้นตรง</small></span>` : "";
    return `<li><div class="rt-pl-top"><span class="rt-pk">${esc(kindName[p.kind] || "ที่แวะ")}${p.norx ? ' <span class="rt-pl-pick">NORX แนะนำ</span>' : ""}</span>${dist}</div><h4>${esc(p.name)}</h4>${where ? `<p class="rt-pwhere">${esc(where)}</p>` : ""}${p.norx && p.norxNote ? `<p class="rt-pn">${esc(p.norxNote)}</p>` : ""}${go ? `<a href="${esc(go)}" target="_blank" rel="noopener noreferrer">เส้นทางจากจุดสตาร์ท</a>` : ""}</li>`;
  };
  const placeGroup = (key, label, list) => list.length ? `<div class="rt-pl-group" data-group="${key}"><h3>${label}<small>${list.length} ที่</small></h3><ul>${list.map(placeRow).join("")}</ul></div>` : "";
  const places = picked.length ? `<section class="rt-places" aria-labelledby="pl-h">${folio(2, "Eat · Stay")}<h2 id="pl-h">ที่กินและที่พักใกล้จุดสตาร์ท</h2>${picked.some((x) => x.km !== null) ? '<p class="rt-places-context">ระยะจากจุดสตาร์ท (เส้นตรง)</p>' : ""}${placeGroup("eat", "ที่กิน", picked.filter((x) => x.p.kind !== "stay"))}${placeGroup("stay", "ที่พัก", picked.filter((x) => x.p.kind === "stay"))}</section>` : "";
  const runRow = (x) => `<li><a href="${esc(x.url)}"><span class="rt-rd">${esc(shortDate(x.date))}</span><span class="rt-rt">${esc(x.title)}</span></a></li>`;
  const group = runs.next.length || runs.past.length ? `<section class="rt-runs" aria-labelledby="run-h">${folio(3, "Run with us")}<h2 id="run-h">วิ่งกับกลุ่ม</h2>${runs.next.length ? `<p class="rt-sub">นัดวิ่งของ NORX บนเส้นนี้</p><ul>${runs.next.map(runRow).join("")}</ul>` : ""}${runs.past.length ? `<p class="rt-sub">NORX เคยวิ่งเส้นนี้</p><ul>${runs.past.map(runRow).join("")}</ul>` : ""}</section>` : "";
  const near = r.near.map((n) => routes.find((x) => x.slug === n.slug && x.visible)).filter(Boolean);
  const nearHtml = near.length ? `<section class="rt-near" aria-labelledby="near-h">${folio(4, "Nearby routes")}<h2 id="near-h">เส้นใกล้กัน</h2><ul>${near.map((x) => `<li><a href="/routes/${esc(x.slug)}/"><span class="rt-no">${esc(x.no)}</span><span class="rt-b"><span class="rt-name">${esc(x.name)}</span><span class="rt-data">${km1(x.km)} KM · ${x.type === "road" ? "ROAD" : "TRAIL"} · ห่าง ${km1(r.near.find((n) => n.slug === x.slug).km)} KM</span></span></a></li>`).join("")}</ul></section>` : "";
  const photo = r.photo ? `<figure class="rt-photo"><img src="${esc(r.photo.src)}" width="${r.photo.w}" height="${r.photo.h}" alt="${esc(r.photo.alt)}" loading="lazy" decoding="async"><figcaption>${esc(r.photo.cap)}</figcaption></figure>` : "";
  const startBox = r.startNote || r.parking ? `<section class="rt-start"><h2>จุดสตาร์ทและที่จอดรถ</h2>${r.startNote ? `<p>${esc(r.startNote)}</p>` : ""}${r.parking ? `<p><strong>ที่จอดรถ</strong> ${esc(r.parking)}</p>` : ""}</section>` : "";
  return `<div class="rt-one">
<div class="rt-hero"><div class="cx-fol"><span><b>(${esc(r.no)})</b>/ ${r.type === "road" ? "Road" : "Trail"} route</span><span class="rt-crumb"><a href="/routes/">Routes</a> / ${esc(r.no)}</span></div><p class="rt-en" aria-hidden="true">${esc(r.en)}</p><h1>${esc(r.name)}</h1><p class="rt-dist"><b class="rt-d">อ.${esc(r.district)} จ.เชียงราย</b>${r.checkedOn ? " · " + esc(checkedText(r)) : ""}</p>${tagsHtml(r)}</div>
${routeMapHtml(r)}
<div class="rt-grid2"><div class="rt-side">
<dl class="rt-stats">${stat("ระยะ", km1(r.km) + " KM")}${stat("ขึ้นสะสม", "+" + int(r.up) + " M")}${stat("ลงสะสม", "−" + int(r.down) + " M")}${stat("จุดสูงสุด", int(r.high) + " M")}${stat("ชันสุด", r.steep + "%")}${stat("พื้นทาง", TYPE_NAME[r.type], "th")}</dl>
<p class="rt-small">ตัวเลขทั้งหมดคิดจากไฟล์ GPX ของ NORX · ชันสุดวัดช่วง 200 ม.</p>
<div class="rt-acts">${r.guide ? `<a class="rt-btn" href="${PAGE_FB}" target="_blank" rel="noopener noreferrer">ทักเพจ NORX เพื่อขอคนนำทาง</a>` : `<a class="rt-btn" href="/assets/routes/gpx/${esc(r.slug)}.gpx" download="${esc("NORX-" + r.slug + ".gpx")}">โหลดไฟล์ GPX ลงนาฬิกา</a>`}<a class="rt-btn is-line" href="${esc(mapsDir(r))}" target="_blank" rel="noopener noreferrer">นำทางไปจุดสตาร์ทใน Google Maps</a><button type="button" class="rt-btn is-line" id="rt-share" hidden>แชร์เส้นนี้</button></div>
${stale ? `<p class="rt-stale"><strong>เส้นนี้เช็กล่าสุดนานแล้ว</strong> สภาพทางอาจเปลี่ยน ทักแชทเพจ NORX ถามก่อนไปได้</p>` : ""}
${guide}${level}${startBox}${!r.guide && hosts.length ? `<p class="rt-hosts">คลับ host ในพื้นที่นี้: ${hosts.join(", ")}</p>` : ""}
</div><div class="rt-mainc">
${r.note ? `<div class="rt-notebox"><p>${esc(r.note)}</p></div>` : ""}${along}${photo}${places}${group}${nearHtml}
<p class="rt-note">ข้อมูลช่วยเตรียมตัว ไม่ใช่ระบบนำทาง ${r.guide ? "ติดต่อคนนำทางในพื้นที่ก่อนออกวิ่ง" : "โหลดไฟล์ลงนาฬิกาก่อนออกจากบ้าน"}</p>
</div></div></div>
<script type="application/json" id="rt-data">${JSON.stringify({ stops: stops.length }).replace(/</g, "\\u003c")}</script>`;
}

// ---- the home page section (แมน "ทำรอบนี้เลย" 2 Jan 2027; mockup HomeRoutes) ----
/** Start here row 01 on the homepage (2 Jan 2027: replaces Community, which has its own section and menu entry). */
export function startRow(routes) {
  const shown = routes.filter((r) => r.visible);
  return `<li><a href="/routes/" data-internal><span class="hf-n" aria-hidden="true">01</span><span class="hf-b"><span class="hf-k">Running Routes</span><span class="hf-t">เส้นทางวิ่งในเชียงราย</span><span class="hf-m" data-hf="routes">${shown.length} เส้น ถนนและเทรล · ดูเส้นทาง</span></span></a></li>`;
}
export function homeSection(routes) {
  const shown = routes.filter((r) => r.visible);
  if (!shown.length) return "";
  return `<section id="routes" class="hf-routes" aria-labelledby="routes-h"><div class="hf-in">${atlasBlock(shown, { id: "ra-home" })}
<div class="cx-go"><a class="hf-btn" href="/routes/" data-internal>ดูเส้นทางทั้งหมด</a><span>แตะจุดส้มหรือเลขพื้นที่ เพื่อดูเส้นในพื้นที่นั้น</span></div></div></section>`;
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
export const OG_VERSION = "2";
const SCRIPT = `<script src="/assets/routes/routes.js?v=19" defer></script>`;
async function shellText(env, origin) {
  let r = await env.ASSETS.fetch(new Request(origin + "/assets/routes/shell"));
  if (r.status >= 300 && r.status < 400 && r.headers.get("Location")) r = await env.ASSETS.fetch(new Request(new URL(r.headers.get("Location"), origin)));
  if (!r.ok) throw new Error("SHELL");
  return r.text();
}
const html = (body, method, status = 200, cache = "no-cache") => new Response(method === "HEAD" ? null : body, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": cache, "X-Content-Type-Options": "nosniff" } });
const unavailable = () => new Response("<!doctype html><meta charset=utf-8><title>NORX</title><p>โหลดหน้าเส้นทางไม่ได้ตอนนี้ ลองใหม่อีกครั้ง</p>", { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Retry-After": "300", "Cache-Control": "no-store" } });
// 2 Jan 16:02 (แมน: "พื้นที่คนนำทางควรมีไม่ให้ดาวโหลด ควรติดต่อ norx"): a route that needs a guide gives no GPX file.
// The worker runs first for /assets/routes/gpx/* (wrangler run_worker_first), reads the owner's guide tick, and serves the file only when no guide is needed.
const GPX = /^\/assets\/routes\/gpx\/([a-z0-9][a-z0-9-]{1,59})\.gpx$/;
async function gpxFetch(request, env, slug) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  let state;
  try { state = await routeState(env.EVENTS_DB); } catch { return new Response("ตอนนี้โหลดไฟล์ไม่ได้ ลองใหม่อีกครั้ง", { status: 503, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "retry-after": "60" } }); }
  const r = state.routes.find((x) => x.slug === slug);
  if (!r || !r.visible || r.guide) return new Response("เส้นนี้ควรมีคนนำทาง ทักเพจ NORX เพื่อขอคนนำทาง", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
  const res = await env.ASSETS.fetch(request);
  const h = new Headers(res.headers); h.set("cache-control", "no-store");
  return new Response(res.body, { status: res.status, headers: h });
}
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
// 2 Jan 15:24 (แมน: "ระดับความยากป้ายดำ คนนำทางป้ายส้ม เหมือนป้ายตรงรันคลับ"): same tags as the Run Clubs cards (.cb-tags)
// 2 Jan 15:29 (แมน "ปรับตามนี้"): a list row is only name, short tags and km, so the eye scans down; district and checked date live on the route page
export const listTags = (r) => `<ul class="rt-tags" aria-label="แบบ ระดับ และคนนำทาง"><li>${TYPE_NAME[r.type]}</li><li>${LEVELS[r.level].name}</li>${r.guide ? '<li class="g">ควรมีคนนำทาง</li>' : ""}</ul>`;
export const tagsHtml = (r) => `<ul class="rt-tags" aria-label="ระดับและคนนำทาง"><li>ระดับ${LEVELS[r.level].name}</li>${r.guide ? '<li class="g">ควรมีคนนำทาง</li>' : ""}</ul>`;
export const routeDesc = (r) => `${TYPE_NAME[r.type]} ${km1(r.km)} กม. ขึ้นสะสม ${int(r.up)} ม. ระดับ${LEVELS[r.level].name} จุดสตาร์ท อ.${r.district} จ.เชียงราย ดูแผนที่ กราฟความสูง ${r.guide ? "และคำแนะนำเรื่องคนนำทาง" : "และโหลดไฟล์ GPX ลงนาฬิกา"} · ${r.en} running route, Chiang Rai`;

export async function routesFetch(request, env, now = Date.now()) {
  const url = new URL(request.url), p = url.pathname;
  // Codex #148: check the decoded path, so /assets/routes/gpx/likhai-13k%2Egpx or //assets//routes/gpx/… cannot slip past the guide check.
  let dp = p; try { dp = decodeURIComponent(p); } catch { dp = p; }
  dp = dp.replace(/\/{2,}/g, "/");
  if (/^\/assets\/routes\/gpx(\/|$)/i.test(dp)) {
    const gm = p === dp ? GPX.exec(p) : null;
    return gm ? gpxFetch(request, env, gm[1]) : new Response("ไม่พบไฟล์", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
  }
  if (!LIST.test(p) && !ONE.test(p)) return null;
  if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  const origin = url.origin === PROD ? PROD : url.origin;
  if (p === "/routes") return Response.redirect(origin + "/routes/" + url.search, 301);
  let state, shell, clubs;
  try { [state, shell, clubs] = await Promise.all([routeState(env.EVENTS_DB), shellText(env, url.origin), shownClubs(env.EVENTS_DB)]); } catch { return unavailable(); }
  const shown = state.routes.filter((r) => r.visible);
  if (LIST.test(p)) {
    const sel = AREA_IDS.includes(url.searchParams.get("area")) ? url.searchParams.get("area") : "";
    const desc = "เส้นทางวิ่งถนนและเทรลในเชียงรายที่ NORX วิ่งจริง " + shown.length + " เส้น ดูระยะ ขึ้นสะสม ระดับความยาก จุดสตาร์ท และวิธีเตรียมตัว · Running and trail routes in Chiang Rai";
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
