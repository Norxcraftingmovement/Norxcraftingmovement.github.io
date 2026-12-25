// Turn a Google Maps link into "lat, lng" for the meet-point field (แมน: "ได้นะ ทำวันนี้เลย", 19 Dec 2026),
// so he can paste the same link he puts in "ลิงก์แผนที่". Free: no Maps API, only the link itself.
// Reads, in order: plain numbers, the place's own !3d<lat>!4d<lng> (never the @lat,lng map centre),
// q / query / destination / ll = lat,lng, then a Plus Code. A short maps.app.goo.gl link is opened once
// (redirects only, never a page script) to find where it points.
const A = "23456789CFGHJMPQRVWX";
// Short Plus Codes ("VJWC+M84") drop the first 4 characters; they are recovered near this point,
// the middle of Chiang Rai province where NORX meets (good within about 50 km of it).
export const PLUS_REF = [20.0, 99.9];
const fix = (lat, lng) => (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180 ? lat.toFixed(6) + ", " + lng.toFixed(6) : "");
const NUM = /^\(?\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*\)?$/;

function decodeFull(code) {
  let lat = -90, lng = -180, r = 20;
  for (let i = 0; i < 10; i += 2) { lat += A.indexOf(code[i]) * r; lng += A.indexOf(code[i + 1]) * r; if (i < 8) r /= 20; }
  let latR = r, lngR = r;
  if (code.length > 10) { const c = A.indexOf(code[10]); latR = r / 5; lngR = r / 4; lat += Math.floor(c / 4) * latR; lng += (c % 4) * lngR; }
  return [lat + latR / 2, lng + lngR / 2];
}
function encodePrefix(lat, lng, n) {
  lat += 90; lng += 180; let s = "", r = 20;
  for (let i = 0; i < 5; i++) { const a = Math.floor(lat / r), b = Math.floor(lng / r); s += A[a] + A[b]; lat -= a * r; lng -= b * r; r /= 20; }
  return s.slice(0, n);
}
/** "7MFXVJWC+M84" or "VJWC+M84" -> "lat, lng" (short codes recovered near PLUS_REF), else "". */
export function plusCodePoint(token, ref = PLUS_REF) {
  const m = /^([2-9CFGHJMPQRVWX]{4,8})\+([2-9CFGHJMPQRVWX]{2,3})$/i.exec(String(token || "").trim());
  if (!m || m[1].length % 2) return "";
  const head = m[1].toUpperCase(), tail = m[2].toUpperCase();
  if (head.length === 8) { const [lat, lng] = decodeFull(head + tail); return fix(lat, lng); }
  // Same steps as the Open Location Code reference "recoverNearest": pick the cell nearest the reference point.
  const pad = 8 - head.length, step = pad === 2 ? 0.05 : pad === 4 ? 1 : 20, half = step / 2;
  let [lat, lng] = decodeFull(encodePrefix(ref[0], ref[1], pad) + head + tail);
  if (ref[0] + half < lat && lat - step >= -90) lat -= step; else if (ref[0] - half > lat && lat + step <= 90) lat += step;
  if (ref[1] + half < lng) lng -= step; else if (ref[1] - half > lng) lng += step;
  return fix(lat, lng);
}
/** Coordinates written in a pasted text or Google Maps link, without opening it. "" when none. */
export function pointFromText(v) {
  const t = String(v ?? "").trim();
  if (!t) return "";
  const n = NUM.exec(t);
  if (n) return fix(Number(n[1]), Number(n[2]));
  const d = /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/.exec(t);
  if (d) return fix(Number(d[1]), Number(d[2]));
  let u;
  try { u = new URL(t); } catch { u = null; }
  if (u) {
    for (const k of ["q", "query", "destination", "ll"]) {
      const q = (u.searchParams.get(k) || "").trim();
      const qn = NUM.exec(q);
      if (qn) return fix(Number(qn[1]), Number(qn[2]));
      // A Plus Code at the start ("VJWC+M84 ลานกางเต้นท์..."); its "+" reads as a space in a query.
      const pc = /^([2-9CFGHJMPQRVWX]{4,8})[+ ]([2-9CFGHJMPQRVWX]{2,3})(?=\s|$)/i.exec(q);
      const p = pc ? plusCodePoint(pc[1] + "+" + pc[2]) : "";
      if (p) return p;
    }
    const path = decodeURIComponent(u.pathname).split("/").map((s) => s.replace(/\+/g, " ").trim().split(/\s+/)[0]);
    for (const s of path) { const p = plusCodePoint(s); if (p) return p; }
    return "";
  }
  return plusCodePoint(t.split(/\s+/)[0]);
}
const MAP_HOSTS = /^(?:maps\.app\.goo\.gl|goo\.gl|(?:www\.)?google\.[a-z.]+|maps\.google\.[a-z.]+)$/i;
const isMapLink = (u) => u.protocol === "https:" && MAP_HOSTS.test(u.hostname) && (u.hostname !== "goo.gl" || u.pathname.startsWith("/maps")) &&
  (!/google\./i.test(u.hostname) || u.hostname.startsWith("maps.") || u.pathname.startsWith("/maps"));
/** Text or a Google Maps link -> "lat, lng"; a short link is followed (at most 3 redirects, Google hosts only). "" when none. */
export async function resolvePoint(v, fetchImpl = fetch) {
  const here = pointFromText(v);
  if (here) return here;
  let u;
  try { u = new URL(String(v ?? "").trim()); } catch { return ""; }
  for (let hop = 0; hop < 3 && isMapLink(u); hop++) {
    let res;
    try { res = await fetchImpl(u.toString(), { redirect: "manual", headers: { "user-agent": "Mozilla/5.0 (compatible; NORX admin)" } }); } catch { return ""; }
    const loc = res.headers.get("location");
    if (!loc) return "";
    try { u = new URL(loc, u); } catch { return ""; }
    if (!isMapLink(u)) return "";
    const p = pointFromText(u.toString());
    if (p) return p;
  }
  return "";
}

/** The place's own name from a Google Maps place link (/maps/place/<name>/...), "" when the link has none. */
export function placeNameFromUrl(s) {
  let u;
  try { u = new URL(String(s ?? "").trim()); } catch { return ""; }
  const parts = u.pathname.split("/");
  const i = parts.indexOf("place");
  if (i < 0 || !parts[i + 1]) return "";
  let n;
  try { n = decodeURIComponent(parts[i + 1].replace(/\+/g, " ")); } catch { return ""; }
  n = n.replace(/\s+/g, " ").trim();
  if (!n || /^-?\d{1,2}(?:\.\d+)?\s*,\s*-?\d{1,3}(?:\.\d+)?$/.test(n) || n.length > 80) return "";
  return n;
}
/** A Google Maps link (short or long) -> { point, name }: the place's pin and, when the link carries it, its name.
 *  Same rules as resolvePoint: Google hosts only, at most 3 redirects, no page is read. */
export async function resolveMapLink(v, fetchImpl = fetch) {
  const direct = pointFromText(v);
  let u;
  try { u = new URL(String(v ?? "").trim()); } catch { return { point: direct, name: "" }; }
  let name = placeNameFromUrl(u.toString());
  if (direct) return { point: direct, name };
  for (let hop = 0; hop < 3 && isMapLink(u); hop++) {
    let res;
    try { res = await fetchImpl(u.toString(), { redirect: "manual", headers: { "user-agent": "Mozilla/5.0 (compatible; NORX admin)" } }); } catch { break; }
    const loc = res.headers.get("location");
    if (!loc) break;
    try { u = new URL(loc, u); } catch { break; }
    if (!isMapLink(u)) break;
    name = placeNameFromUrl(u.toString()) || name;
    const p = pointFromText(u.toString());
    if (p) return { point: p, name };
  }
  return { point: "", name };
}
