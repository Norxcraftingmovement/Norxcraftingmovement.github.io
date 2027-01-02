// Server-rendered page for an event from the central `events` table: /events/<slug>/.
// Same shell as the MOVE KIDS page (v9 header/footer, events.css), so Google sees the full text.
// Round-1 fixes from the plan: one year style on the page (ค.ศ., like the rest of the site — Claude's pick,
// not yet confirmed by แมน), photo consent names this event, experience wording follows trail/road,
// optional items say "ไม่บังคับ".
import { BRING_ITEMS, NEARBY_KINDS, typeOf } from "./event-catalog.mjs";
import { PLACES } from "./places-library.mjs";
import { ROUTE_NAMES, isRouteSlug } from "./route-slugs.mjs";
const DAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Chat room link: one-colour app icon that follows the button's text colour
// (dark on light backgrounds, light on dark). Icon outlines: Simple Icons, CC0.
const CHAT_ICONS = {
  messenger: "M12 0C5.24 0 0 4.952 0 11.64c0 3.499 1.434 6.521 3.769 8.61a.96.96 0 0 1 .323.683l.065 2.135a.96.96 0 0 0 1.347.85l2.381-1.053a.96.96 0 0 1 .641-.046A13 13 0 0 0 12 23.28c6.76 0 12-4.952 12-11.64S18.76 0 12 0m6.806 7.44c.522-.03.971.567.63 1.094l-4.178 6.457a.707.707 0 0 1-.977.208l-3.87-2.504a.44.44 0 0 0-.49.007l-4.363 3.01c-.637.438-1.415-.317-.995-.966l4.179-6.457a.706.706 0 0 1 .977-.21l3.87 2.505c.15.097.344.094.491-.007l4.362-3.008a.7.7 0 0 1 .364-.13",
  line: "M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63.346 0 .628.285.628.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.282.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314",
};
export function chatApp(url) {
  let host = "";
  try { host = new URL(url).hostname.toLowerCase(); } catch { return ""; }
  if (host === "m.me" || host === "messenger.com" || host.endsWith(".messenger.com")) return "messenger";
  if (host === "line.me" || host.endsWith(".line.me") || host === "lin.ee") return "line";
  return "";
}
function chatLink(url, cls) {
  const app = chatApp(url);
  const icon = app ? `<svg class="chat-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="currentColor" d="${CHAT_ICONS[app]}"/></svg>` : "";
  return `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${icon}<span>เข้าห้องพูดคุย</span></a>`;
}
const parts = (d) => { const [y, m, day] = d.split("-").map(Number); return { y, m, day, wd: new Date(Date.UTC(y, m - 1, day)).getUTCDay() }; };
export const longDate = (d) => { const p = parts(d); return DAYS[p.wd] + " " + p.day + " " + MONTHS[p.m - 1] + " " + p.y; };
export const shortDate = (d) => { const p = parts(d); return p.day + " " + SHORT[p.m - 1] + " " + p.y; };
const stamp = (iso) => { const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(iso); return m ? shortDate(m[1]) + " " + m[2] + " น." : ""; };
// Batch 4 (แมน 23 Dec 2026): when no cut-off and no meet or start time was entered, the system's stand-in time is not
// a time anyone chose, so the page gives the day only.
const closeStamp = (c, iso) => (c.cutoff || c.startTime || c.meetTime ? stamp(iso) : shortDate(c.date));
export const feeText = (c) => (c.fee ? c.fee.toLocaleString("en-US") + " บาท" : "ฟรี");
export const routeText = (c) => [c.kind === "trail" ? "Trail" : "Road", c.distanceKm ? "ประมาณ " + c.distanceKm + " กม." : "", c.elevationM ? "ขึ้นเขาสะสม +" + c.elevationM + " ม." : ""].filter(Boolean).join(" · ");
const BRING_LABEL = new Map(BRING_ITEMS);
// Schedule shown on the page: meet and start times come from their own fields, extra rows are added,
// and rows at the same time are joined into one line (แมน, 18 Dec 2026).
export function fullSchedule(c) {
  const rows = [c.meetTime && { time: c.meetTime, text: "นัดพบ" }, c.startTime && { time: c.startTime, text: "ออกวิ่ง" }, ...(c.schedule || [])].filter(Boolean);
  const out = [];
  for (const r of rows) {
    const same = r.time && out.find((o) => o.time === r.time);
    if (!same) { out.push({ time: r.time || "", text: r.text || "" }); continue; }
    if (r.text && !same.text.split(" · ").includes(r.text)) same.text = same.text ? same.text + " · " + r.text : r.text;
  }
  if (!(c.schedule || []).length) return [];
  return [...out.filter((r) => r.time).sort((a, b) => a.time.localeCompare(b.time)), ...out.filter((r) => !r.time)];
}
export const timeText = (c) => [c.meetTime && "นัดพบ " + c.meetTime + " น.", c.startTime && "ออกวิ่ง " + c.startTime + " น."].filter(Boolean).join(" · ");
export const EXPERIENCE = {
  trail: [["regular", "เคยวิ่งเทรลเป็นประจำ"], ["some", "เคยวิ่งเทรลบ้าง"], ["new", "มือใหม่ ยังไม่เคยวิ่งเทรล"]],
  road: [["regular", "วิ่งเป็นประจำ"], ["some", "วิ่งบ้างเป็นครั้งคราว"], ["new", "มือใหม่ เพิ่งเริ่มวิ่ง"]],
};
export const consentText = (c) => "ยินยอมให้ NORX" + (c.partner ? " และ " + c.partner : "") + " ถ่ายภาพและวิดีโอในกิจกรรม " + c.title + " เพื่อใช้ประชาสัมพันธ์";
const paras = (t) => esc(t).split(/\n{2,}/).map((p) => "<p>" + p.replace(/\n/g, "<br>") + "</p>").join("");
const PAGE_FB = "https://www.facebook.com/profile.php?id=61587303667289";

// Words that differ between a full event and a practice run (แมน, 18 Dec 2026: two forms, picked when the meetup is made).
export const WORDS = {
  event: { heading: "สมัครเข้าร่วม", open: "เปิดรับสมัคร", closed: "ปิดรับสมัครแล้ว", see: "ดูรายละเอียดการสมัคร", jump: "สมัครเลย", submit: "ส่งใบสมัคร",
    row: "รับสมัคร", closes: "ปิดรับ ", done: "ลงทะเบียนสำเร็จ!", ref: "หมายเลขการสมัคร", again: "สมัครให้อีกคน", checking: "กำลังตรวจสอบสถานะการรับสมัคร…" },
  practice: { heading: "ลงชื่อเข้าร่วม", open: "เปิดลงชื่อ", closed: "ปิดลงชื่อแล้ว", see: "ลงชื่อเข้าร่วม", jump: "ลงชื่อเข้าร่วม", submit: "ลงชื่อ",
    row: "ลงชื่อ", closes: "ปิดลงชื่อ ", done: "ลงชื่อแล้ว เจอกัน!", ref: "หมายเลขลงชื่อ", again: "ลงชื่อให้อีกคน", checking: "กำลังตรวจสอบการลงชื่อ…" },
};
// Short sign-up for a practice run: name, phone, emergency contact, one safety tick, optional photo consent.
function practiceForm(c) {
  // The run's things to bring, shown right above the self-care tick (แมน, 18 Dec 2026).
  const kit = [...(c.bringItems || []).map((k) => BRING_LABEL.get(k)).filter(Boolean), ...String(c.bring || "").split(/\n+/).map((t) => t.trim()).filter(Boolean)];
  return `          <p class="form-intro">ลงชื่อไว้ให้ทีมรู้ว่าใครมาวิ่งด้วยกันบ้าง ใช้เวลาไม่ถึงนาที<br>ข้อมูลใช้ติดต่อและดูแลความปลอดภัยในวันวิ่งเท่านั้น</p>
          <fieldset>
            <legend><span class="form-number">01</span> ข้อมูลผู้เข้าร่วม</legend>
            <div class="field-grid">
              <label class="field-wide">ชื่อ หรือชื่อเล่น <input name="fullName" maxlength="120" autocomplete="name" required></label>
              <label class="field-wide">เบอร์โทรศัพท์ <input name="phone" maxlength="25" type="tel" inputmode="tel" autocomplete="tel" required></label>
            </div>
          </fieldset>
          <fieldset>
            <legend><span class="form-number">02</span> ผู้ติดต่อฉุกเฉิน</legend>
            <p class="form-hint">ทีมงานจะใช้เมื่อจำเป็นเท่านั้น</p>
            <div class="field-grid">
              <label>ชื่อผู้ติดต่อ <input name="emergencyName" maxlength="120" autocomplete="off" required></label>
              <label>เบอร์โทรศัพท์ <input name="emergencyPhone" maxlength="25" type="tel" inputmode="tel" autocomplete="off" required></label>
            </div>
          </fieldset>
          <fieldset>
            <legend><span class="form-number">03</span> ก่อนออกวิ่ง</legend>
${kit.length ? `            <p class="form-hint">สิ่งที่ต้องเตรียม</p>
            <ul class="bring">${kit.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
` : ""}            <label class="choice check"><input name="safetyAccepted" type="checkbox" required><span>${kit.length ? "เข้าใจว่าเป็นการวิ่งแบบดูแลตัวเอง และจะเตรียมของตามรายการนี้มาเอง" : "เข้าใจว่าเป็นการวิ่งแบบดูแลตัวเอง และจะเตรียมน้ำ อาหาร และยาประจำตัว (ถ้ามี) มาเอง"}</span></label>
            <label class="choice check"><input name="mediaConsent" type="checkbox"><span>${esc(consentText(c))} <span class="optional">ไม่บังคับ</span></span></label>
          </fieldset>
`;
}
// Food and places to stay near the meet point (แมน picked list B, 18 Dec 2026; same way as the Mae Mon draft):
// his note, then places checked from public pages, nearest first, straight-line distance from the meet-point pin.
const latLng = (p) => { const m = /^(-?[\d.]+), (-?[\d.]+)$/.exec(p || ""); return m ? [Number(m[1]), Number(m[2])] : null; };
export function kmBetween(a, b) {
  const r = (d) => (d * Math.PI) / 180, dLat = r(b[0] - a[0]), dLng = r(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
export const distanceText = (km) => (km < 0.1 ? "น้อยกว่า 100 ม. จากจุดนัดพบ" : "ประมาณ " + (km < 10 ? km.toFixed(1) : Math.round(km)) + " กม. จากจุดนัดพบ");
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
// "ตับเต่า อ.เทิง": where a library place is, from its ตำบล and อำเภอ.
export const placeWhere = (p) => [p.area, p.district && "อ." + p.district].filter(Boolean).join(" ");
export const NEAR_RADIUS_KM = 15, NEAR_PER_GROUP = 4, NEAR_FIRST = 2;
// Manual places for this meetup plus open places from the NORX library within 15 km (แมน: "สร้างตามแบบนี้", 18 Dec 2026):
// at most 4 places to stay and 4 places to eat or drink, NORX picks first, then nearest.
// Section name Local Guide (แมน, 22 Dec 2026), a general name so more kinds of places can join later.
// Shown in two parts, ที่กิน then ที่พัก (แมน: "ที่กินส่วนที่กิน ที่พักส่วนที่พักสิ", 19 Dec 2026). Phone shows the first 2
// of each part; the rest open with that part's "ดูอีก N ที่". Desktop shows all in two columns.
export function nearbyPlaces(c, library = PLACES) {
  const meet = latLng(c.meetPoint);
  const own = (c.nearby || []).filter((n) => n.name).map((n) => ({ ...n, own: true }));
  const names = new Set(own.map((n) => n.name.trim().toLowerCase()));
  const lib = meet ? library.filter((p) => p.status === "open" && p.name && p.kind in NEARBY_KINDS && !names.has(p.name.trim().toLowerCase()))
    .map((p) => ({ kind: p.kind, name: p.name, gid: /^ChIJ[\w-]+$/.test(p.gid || "") ? p.gid : "", point: p.point, phone: p.phone, where: placeWhere(p), source: (p.sources || [])[0], checked: p.checked, norxNote: p.norx ? p.norxNote : "", note: p.added ? p.note || "" : "", norx: !!p.norx })) : [];
  const rows = [...own, ...lib].map((n) => { const at = latLng(n.point); return { ...n, at, km: meet && at ? kmBetween(meet, at) : null }; })
    .filter((r) => r.own || (r.km !== null && r.km <= NEAR_RADIUS_KM))
    .sort((a, b) => (b.own || b.norx ? 1 : 0) - (a.own || a.norx ? 1 : 0) || (a.km ?? Infinity) - (b.km ?? Infinity));
  const count = { stay: 0, eat: 0 };
  return rows.filter((r) => { const g = r.kind === "stay" ? "stay" : "eat"; return ++count[g] <= NEAR_PER_GROUP; });
}
export function nearbySection(c, library = PLACES) {
  const meet = latLng(c.meetPoint);
  const rows = nearbyPlaces(c, library);
  if (!rows.length && !c.nearbyNote && !meet) return "";
  const card = (r, i) => {
    const go = r.at ? (meet ? `https://www.google.com/maps/dir/?api=1&origin=${meet.join(",")}&destination=${r.at.join(",")}` : `https://www.google.com/maps/search/?api=1&query=${r.at.join(",")}`) : "";
    const tel = String(r.phone || "").replace(/[^\d+]/g, "");
    // Reviews stay on Google Maps: its terms do not allow keeping its star ratings here.
    // Google's own Maps URL format, so the app and the website open the same place (แมน, 19 Dec 2026: links jumped elsewhere):
    // the place ID opens that exact place; without one, a pin at the place's own point (never a name search).
    const review = r.gid ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.name)}&query_place_id=${r.gid}` : r.at ? `https://www.google.com/maps/search/?api=1&query=${r.at.join(",")}` : "";
    const links = [go && `<a class="button" href="${esc(go)}" target="_blank" rel="noopener noreferrer">${meet ? "เส้นทางจากจุดนัดพบ" : "เปิดแผนที่"}</a>`,
      tel.length >= 9 && `<a class="button outline" href="tel:${esc(tel)}">โทร</a>`,
      review && `<a class="button outline" href="${esc(review)}" target="_blank" rel="noopener noreferrer">รีวิว</a>`,
      !review && r.source && `<a class="button outline" href="${esc(r.source)}" target="_blank" rel="noopener noreferrer">ดูข้อมูลที่นี่</a>`].filter(Boolean).join("");
    const src = [r.source && `แหล่งข้อมูล: <a href="${esc(r.source)}" target="_blank" rel="noopener noreferrer">${esc(host(r.source))}</a>`, r.checked && "ตรวจ " + esc(shortDate(r.checked))].filter(Boolean).join(" · ");
    const kind = r.kind === "cafe" ? "คาเฟ่" : NEARBY_KINDS[r.kind];
    // [Luna] 2 Jan 2027: quick scan, not another big information card. Exact distance qualifier stays accessible and below the group.
    const dist = r.km !== null ? `<p class="near-dist" title="${esc(distanceText(r.km))} (เส้นตรง)"><strong>${esc(distanceText(r.km).replace(/ จากจุดนัดพบ$/, ""))}</strong><span>เส้นตรง</span></p>` : "";
    return `<li class="near-card${i >= NEAR_FIRST ? " near-extra" : ""}" data-kind="${esc(r.kind)}"><div class="near-card-top"><p class="near-kind">${esc(kind)}${r.norx ? ` <span class="near-pick">NORX แนะนำ</span>` : ""}</p>${dist}</div><h4>${esc(r.name)}</h4>${r.where ? `<p class="near-where">${esc(r.where)}</p>` : ""}${r.note ? `<p class="near-note">${esc(r.note)}</p>` : ""}${r.norxNote ? `<p class="near-note"><b>NORX:</b> ${esc(r.norxNote)}</p>` : ""}${links ? `<div class="near-actions">${links}</div>` : ""}${src ? `<details class="near-source"><summary>แหล่งข้อมูลและวันตรวจ</summary><p class="near-src">${src}</p></details>` : ""}</li>`;
  };
  // The meet point is where people gather, so this opens a pin exactly on it (แมน, 19 Dec 2026: "จุดนัดมันคือจุดที่คนต้องไปรวมตัว
  // นายจะมั่วไม่ได้"). Google's own format; the @lat,lng search it replaced could open around the phone's location instead.
  // From the pin, Google's ร้านอาหาร / โรงแรม buttons search around the meet point.
  const around = () => `https://www.google.com/maps/search/?api=1&query=${meet.join(",")}`;
  const parts = [["eat", "ที่กิน", "ดูร้านอาหารรอบจุดนัดพบ", (r) => r.kind !== "stay"], ["stay", "ที่พัก", "ดูที่พักรอบจุดนัดพบ", (r) => r.kind === "stay"]];
  const groups = parts.map(([key, head, label, pick]) => {
    const list = rows.filter(pick), extra = Math.max(0, list.length - NEAR_FIRST);
    if (!list.length && !meet) return "";
    const more = meet ? `<p class="near-more"><a class="button outline" href="${esc(around())}" target="_blank" rel="noopener noreferrer">${label}</a></p>` : "";
    const none = !list.length ? `<p class="near-empty">ยังไม่มี${head}ที่ NORX ตรวจแล้วรอบจุดนัดพบนี้</p>` : "";
    return `<div class="near-group" data-group="${key}"><h3 class="near-head">${head} <span>${list.length ? list.length + " ที่" : ""}</span></h3>${list.length ? `<ul class="near-list">${list.map(card).join("")}</ul>` : ""}${extra ? `<button type="button" class="near-show" hidden>ดูอีก ${extra} ที่</button>` : ""}${none}${more}</div>`;
  }).join("");
  const lib = rows.filter((r) => !r.own && r.checked).map((r) => r.checked).sort().pop();
  const foot = rows.length ? `<p class="near-foot">${rows.some((r) => r.km !== null) ? "ระยะวัดเป็นเส้นตรงจากจุดนัดพบ ทางรถจริงไกลกว่านี้ " : ""}${lib ? "ข้อมูลจากคลัง NORX ตรวจล่าสุด " + esc(shortDate(lib)) + " " : ""}ห้องว่างและเวลาเปิดให้โทรถามก่อนเดินทาง</p>` : "";
  const script = rows.length > NEAR_FIRST ? `<script>(()=>{document.querySelectorAll("#nearby-section .near-group").forEach((g)=>{const l=g.querySelector(".near-list"),m=g.querySelector(".near-show");if(l&&m){l.dataset.collapsed="";m.hidden=false;m.addEventListener("click",()=>{delete l.dataset.collapsed;m.hidden=true;});}});})();</script>` : "";
  return `<section class="nearby" id="nearby-section" aria-labelledby="nearby"><h2 id="nearby">Local Guide</h2><p class="near-lead">ร้านอาหาร คาเฟ่ และที่พักใกล้จุดนัดพบ</p>${c.nearbyNote ? paras(c.nearbyNote) : ""}${rows.some((r) => r.km !== null) ? '<p class="near-context">ระยะจากจุดนัดพบ (เส้นตรง)</p>' : ""}${groups}${meet ? '<p class="near-hint">หากต้องการค้นหาเพิ่มเติม ให้เปิดหมุดจุดนัดพบใน Google Maps แล้วเลือก “ร้านอาหาร” หรือ “โรงแรม”</p>' : ""}${foot}</section>${script}`;
}
// Share card (แมน, 19 Dec 2026: "ใช้โปสเตอร์ถ้ามี"): the facts already on this page, for /events/share-card.mjs
// to draw a story (1080x1920) and a post (1080x1350) picture in the browser. Nothing about the people who signed up.
export function shareCard(ev, origin = "https://norxcraftingmovement.com") {
  const c = ev.content, P = typeOf(c) === "practice", url = origin + ev.url;
  const open = !!ev.registration?.open;
  return {
    url, show: url.replace(/^https?:\/\//, ""), title: c.title,
    label: c.partner ? "NORX × " + c.partner : (P ? "Group Run · " : "") + (c.kind === "trail" ? "Trail" : "Road"),
    date: longDate(c.date), dateShort: shortDate(c.date), time: timeText(c), start: c.startTime ? "ออกวิ่ง " + c.startTime + " น." : "",
    place: [c.place, c.area].filter(Boolean).join(" · "), area: c.area || "",
    km: c.distanceKm || null, elev: c.elevationM || null,
    cta: !open ? "ดูรายละเอียดที่เว็บ NORX" : P ? "ลงชื่อเข้าร่วมที่เว็บ NORX" : "สมัครที่เว็บ NORX · " + (c.fee ? "ค่าสมัคร " : "") + feeText(c),
    poster: ev.poster || "", file: "norx-" + ev.slug,
    // Post text (แมน, mockup 19 Dec 2026, "ทำเลย" 22 Dec): facts for the ready-to-copy Group post and short chat message.
    type: P ? "Group Run" : "Event", kind: c.kind === "trail" ? "Trail" : "Road",
    route: [c.distanceKm ? "ประมาณ " + c.distanceKm + " กม." : "", c.elevationM ? "ขึ้นเขาสะสม +" + c.elevationM + " ม." : ""].filter(Boolean).join(" · "),
    bring: [...(c.bringItems || []).map((k) => BRING_LABEL.get(k)).filter(Boolean), ...String(c.bring || "").split(/\n+/).map((t) => t.trim()).filter(Boolean)].slice(0, 12),
  };
}
// Link picture and words for chats, Facebook and Google (แมน, 25 Dec 2026, "ระบบทำรูปให้เอง" on the mockup
// "ลิงก์หน้านัด NORX ตอนแชร์และตอนค้นเจอ"). The page's own words are built from the meetup's facts only: the subtitle
// is left out because it is often tied to a day ("อาทิตย์นี้ชวนไป…") and reads wrong after the run.
export function metaDesc(ev) {
  const c = ev.content, P = typeOf(c) === "practice", past = ev.past === true;
  const kind = (P ? "Group Run" : "Event") + " " + (c.kind === "trail" ? "เทรล" : "ถนน");
  const route = [c.distanceKm ? "ประมาณ " + c.distanceKm + " กม." : "", c.elevationM ? "ขึ้นเขาสะสม +" + c.elevationM + " ม." : ""].filter(Boolean).join(" ");
  if (past) {
    const n = (ev.card?.photos || []).length;
    return ["Past Run", [kind, route].filter(Boolean).join(" ") + " เมื่อวัน" + longDate(c.date) + (c.area ? " ที่" + c.area : ""),
      n ? "ดูรูปจากวันนั้น " + n + " รูป และเรื่องเล่าจากทีม NORX" : ""].filter(Boolean).join(" · ");
  }
  const when = [longDate(c.date), c.meetTime ? "นัดพบ " + c.meetTime + " น." : c.startTime ? "ออกวิ่ง " + c.startTime + " น." : ""].filter(Boolean).join(" ");
  const cta = ev.registration?.open ? (P ? "ลงชื่อได้ที่หน้านี้" : "ค่าสมัคร " + feeText(c) + " สมัครได้ที่หน้านี้") : "";
  return [[kind, route].filter(Boolean).join(" "), when, [c.place, c.area].filter(Boolean).join(" "), cta].filter(Boolean).join(" · ");
}
// Facts for /events/share-og.mjs, which draws the 1200x630 link picture in the owner's browser and saves it.
// After the run the picture is the first photo from that day; before, the poster; with neither, the distance in big type.
export function ogCard(ev, opts = {}) {
  const c = ev.content, P = typeOf(c) === "practice", past = ev.past === true && !opts.draft;
  const photo = past ? (ev.card?.photos || [])[0] : null;
  return {
    slug: ev.slug, rev: ev.shareRev || "", title: c.title, past, photos: past ? (ev.card?.photos || []).length : 0,
    label: past ? "Past Run · " + shortDate(c.date) : c.partner ? "NORX × " + c.partner : "NORX · " + (P ? "Group Run · " : "") + (c.kind === "trail" ? "Trail" : "Road"),
    date: (DAYS[parts(c.date).wd] + " " + shortDate(c.date)),
    line: past ? [c.area, (c.kind === "trail" ? "Trail" : "Road") + (c.distanceKm ? " " + c.distanceKm + "K" : "")].filter(Boolean).join(" · ")
      : [c.meetTime ? "นัดพบ " + c.meetTime : c.startTime ? "ออกวิ่ง " + c.startTime : "", c.area].filter(Boolean).join(" · "),
    km: c.distanceKm || null, elev: c.elevationM || null, kind: c.kind === "trail" ? "Trail" : "Road",
    picture: photo ? photo.url : ev.poster || "",
    // Changes when the poster file changes (its address stays the same), so the saved picture is drawn again.
    pic: photo ? photo.url : ev.posterKey ? fnv(ev.posterKey) : "",
    // Which Community photo the picture was drawn from, so the website stops showing it if that photo is taken off.
    photo: photo ? String(photo.url).split("/").pop() : "",
  };
}
const fnv = (t) => { let h = 0x811c9dc5; for (const ch of String(t)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
// A meetup whose day has ended, Thai time (ev.past, same rule as the Events list): the page keeps the details,
// the map and the chat room, says the meetup is over, and points to the next one. No sign-up form, no "wait for sign-ups"
// words, and the sign-up count is not shown, because names written down are not the people who came (แมน, 21 Dec 2026).
// next = the soonest upcoming meetup from the Events list, or null (then the button opens the Events page).
export function pastSection(ev, next) {
  const c = ev.content, short = [shortDate(c.date), c.area].filter(Boolean).join(" · ");
  const nextLine = next ? `<p class="past-next">Next Run <b>${esc(next.content.title)}</b> · ${esc(longDate(next.content.date))}</p>` : `<p class="past-next">ตอนนี้ NORX ยังไม่มีนัดวิ่งครั้งถัดไป</p>`;
  return `<section class="section registration past-run" id="past" aria-labelledby="past-title">
      <div class="registration-shell">
        <p class="registration-eyebrow">${esc(c.title)}</p>
        <h2 id="past-title">Past Run</h2>
        <p class="registration-summary">${esc(short)}</p>
        <div class="registration-message">
          <p>นัดนี้วิ่งกันไปเมื่อวัน${esc(longDate(c.date))} ${ev.card ? "รายละเอียดและแผนที่ยังเปิดดูได้ในรายละเอียดนัดวันนั้น" : "รายละเอียดและแผนที่ด้านบนยังเปิดดูได้"}</p>
          ${nextLine}
          ${!next && ev.clubRuns ? `<p class="past-clubs">นัดจากรันคลับในเชียงราย ดูได้ที่ <a href="/events/#others">Local Run Clubs</a></p>` : ""}
          <a class="button" href="${esc(nextHref(next))}">${next ? "ดูรายละเอียด" : "All Runs"}</a>
        </div>
      </div>
    </section>`;
}
const nextHref = (next) => (next ? next.url : "/events/");
const safeHttps = (u) => { try { const x = new URL(u); return x.protocol === "https:" && !x.username && !x.password ? x.href : ""; } catch { return ""; } };
// Batch 2 (แมน "ตามที่แนะนำทั้ง 7 ข้อ", 23 Dec 2026): one page per meetup. When its after-meetup card is on Community, the page
// of a meetup that is over opens with the card's photos and story; the day's details fold away under "รายละเอียดนัดวันนั้น".
// card comes from publicGet() and is null unless the card is on Community, so hidden photos never show here.
export function storySection(ev) {
  const a = ev.card, name = String(ev.content.title || "").trim();
  const figures = a.photos.map((p, i) => {
    const alt = p.alt || "ภาพจาก " + name + " รูปที่ " + (i + 1);
    const wh = p.w && p.h ? ` width="${p.w}" height="${p.h}"` : "";
    return `<figure><a class="zoom" href="${esc(p.url)}" aria-label="ดูภาพเต็ม: ${esc(alt)}"><img src="${esc(p.url)}"${wh} alt="${esc(alt)}" ${i ? 'loading="lazy" ' : ""}decoding="async"></a></figure>`;
  }).join("");
  const fb = safeHttps(a.fbUrl);
  return `<section class="past-story" id="story" aria-labelledby="story-h">
      <h2 id="story-h" class="sr-only">รูปและเรื่องเล่า</h2>
      <div class="story-gallery" tabindex="0" role="group" aria-label="ภาพจากงาน ${esc(name)} ${a.photos.length} ภาพ">${figures}</div>
      ${a.photos.length > 1 ? `<p class="story-hint">เลื่อนดู ${a.photos.length} รูป · แตะรูปเพื่อดูรูปเต็ม</p>` : ""}
      ${a.story ? `<div class="story-text">${paras(a.story)}</div>` : ""}
      ${a.credit ? `<p class="story-credit">ภาพ: ${esc(a.credit)}</p>` : ""}
      <div class="story-actions"><a class="button" href="/community/#run-${esc(ev.slug)}">ดูรูปทั้งหมดใน Community</a>${fb ? `<a class="button outline" href="${esc(fb)}" target="_blank" rel="noopener noreferrer">ดูรูปทั้งหมดบน Facebook</a>` : ""}</div>
      <dialog class="lightbox" id="lightbox" aria-label="ภาพเต็ม"><img alt=""><p class="lb-cap"></p><button type="button" class="lb-btn lb-close">ปิด</button><button type="button" class="lb-btn lb-prev" aria-label="ภาพก่อนหน้า">ก่อนหน้า</button><button type="button" class="lb-btn lb-next" aria-label="ภาพถัดไป">ถัดไป</button></dialog>
      <script>(()=>{const d=document.getElementById("lightbox"),g=document.querySelector("#story .story-gallery");if(!d||!g||!d.showModal)return;const im=d.querySelector("img"),cap=d.querySelector(".lb-cap");let set=[],i=0;const show=()=>{const a=set[i];im.src=a.href;im.alt=a.querySelector("img").alt;cap.textContent=im.alt+"  ("+(i+1)+"/"+set.length+")";};g.addEventListener("click",(e)=>{const a=e.target.closest("a.zoom");if(!a)return;e.preventDefault();set=[...g.querySelectorAll("a.zoom")];i=set.indexOf(a);show();d.showModal();});const step=(n)=>{i=(i+n+set.length)%set.length;show();};d.querySelector(".lb-close").onclick=()=>d.close();d.querySelector(".lb-prev").onclick=()=>step(-1);d.querySelector(".lb-next").onclick=()=>step(1);d.addEventListener("click",(e)=>{if(e.target===d)d.close();});d.addEventListener("keydown",(e)=>{if(e.key==="ArrowLeft")step(-1);if(e.key==="ArrowRight")step(1);});let x0=null;d.addEventListener("touchstart",(e)=>{x0=e.touches[0].clientX;},{passive:true});d.addEventListener("touchend",(e)=>{if(x0===null)return;const dx=e.changedTouches[0].clientX-x0;if(Math.abs(dx)>40)step(dx<0?1:-1);x0=null;});})();</script>
    </section>`;
}
// ---- Draft preview (owner only) ----
const DRAFT_STATE = { draft: ["ร่าง ยังไม่แสดงบนเว็บ", "หน้านี้เห็นเฉพาะคนที่ล็อกอินหลังบ้าน คนทั่วไปยังเปิดไม่ได้"],
  archived: ["เก็บเข้าคลังแล้ว ไม่แสดงบนเว็บ", "หน้านี้เห็นเฉพาะคนที่ล็อกอินหลังบ้าน"],
  published: ["แสดงบนเว็บอยู่", "นี่คือหน้าตัวอย่างในหลังบ้าน หน้าจริงเปิดได้จากปุ่มดูหน้าเว็บ"] };
export const DRAFT_CSS = ".draft-bar{background:#EEEAE1;color:#161512;border-bottom:4px solid #161512;padding:12px 5.6vw}"
  + ".draft-in{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 16px}"
  + ".draft-bar p{margin:0;display:flex;flex-direction:column;gap:2px;line-height:1.45}.draft-bar strong{font-size:16px}.draft-bar span{font-size:14px;color:#4A4740}"
  + ".draft-back{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 20px;border:1px solid #161512;border-radius:999px;background:#161512;color:#EEEAE1;font-size:15px;font-weight:700;text-decoration:none}"
  + ".draft-back:hover{background:#4A4740;border-color:#4A4740}.draft-back:focus-visible{outline:3px solid #161512;outline-offset:3px}"
  + "@media (max-width:660px){.draft-back{width:100%}}"
  + ".detail-head .draft-off{display:inline-flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:52px;margin:22px 0 16px;padding:6px 22px;border:1px dashed #CFC9BC;border-radius:999px;color:#CFC9BC;font-size:15px;font-weight:700;line-height:1.3;text-align:center}"
  + ".detail-head .draft-off small{font-size:13px;font-weight:400}@media (max-width:660px){.detail-head .draft-off{display:flex;width:100%;box-sizing:border-box}}";
export function draftBar(ev) {
  const [head, line] = DRAFT_STATE[ev.status] || DRAFT_STATE.draft;
  return `<div class="draft-bar" role="region" aria-label="หน้าตัวอย่าง"><div class="draft-in"><p><strong>${head}</strong><span>${line}</span></p>`
    + `<a class="draft-back" href="/admin/event-manager/?id=${encodeURIComponent(ev.id)}">กลับไปแก้</a></div></div>`;
}
function draftRegistration(c, W, short) {
  return `<section class="section registration" id="register" aria-labelledby="register-title">
      <div class="registration-shell">
        <p class="registration-eyebrow">${esc(c.title)}</p>
        <h2 id="register-title">${W.heading}</h2>
        <p class="registration-summary">${esc(short)}</p>
        <div class="registration-message"><p>ฟอร์ม${W.row}จะขึ้นตรงนี้ หลังกดแสดงบนเว็บและ${W.open}ในหน้าแก้นัด</p></div>
      </div>
    </section>`;
}
// opts.draft (แมน, "ทำเลย" 22 Dec 2026): the owner's preview at /admin/events/preview/<id>/, behind the admin sign-in.
// Same page, with a bar on top that says it is not on the website yet and a way back to the edit page. No sign-up form,
// no share button and no scripts that talk to the public sign-up address, and search engines are told to skip it.
export function renderEventPage(ev, origin = "https://norxcraftingmovement.com", library = PLACES, next = null, opts = {}) {
  const c = ev.content, url = origin + ev.url, title = c.title + (c.partner ? " | NORX × " + c.partner : " | NORX");
  const type = typeOf(c), P = type === "practice", W = WORDS[type], past = ev.past === true, draft = opts.draft === true;
  const story = past && !draft && !!ev.card && (ev.card.photos || []).length > 0;
  const desc = metaDesc(ev), share = origin + "/media/events/e/" + ev.slug + "/share";
  const ld = { "@context": "https://schema.org", "@type": "SportsEvent", name: c.title, description: desc, startDate: ev.startsAt,
    eventStatus: "https://schema.org/EventScheduled", eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode", isAccessibleForFree: !c.fee,
    location: { "@type": "Place", name: c.place || c.area || "เชียงราย", address: { "@type": "PostalAddress", addressRegion: c.area || "เชียงราย", addressCountry: "TH" }, ...(c.mapUrl ? { hasMap: c.mapUrl } : {}) },
    organizer: { "@type": "Organization", name: "NORX : Crafting Movement", url: origin + "/" }, url, ...(ev.poster ? { image: [origin + ev.poster] } : {}) };
  const facts = [["วันที่", `<time datetime="${esc(c.date)}">${esc(longDate(c.date))}</time>`], ["เวลา", esc(timeText(c))], ["จุดนัดพบ", esc([c.place, c.area].filter(Boolean).join(" · "))],
    ["เส้นทาง", esc([c.route, routeText(c)].filter(Boolean).join(" · ")) + (isRouteSlug(c.routeSlug) ? `${c.route || routeText(c) ? "<br>" : ""}<a href="/routes/${esc(c.routeSlug)}/" data-internal>ดูแผนที่ ${esc(ROUTE_NAMES[c.routeSlug].name)} และโหลด GPX</a>` : "")], ["ค่าสมัคร", P ? "" : esc(feeText(c) + (c.feeNote ? " · " + c.feeNote : ""))], ["เหมาะกับ", esc(c.fit)],
    past ? ["สถานะ", "จบแล้ว"] : draft ? [W.row, W.open + "หลังแสดงบนเว็บ"] : [W.row, esc(ev.registration.open ? (ev.registration.spotsLeft !== null ? "เหลือ " + ev.registration.spotsLeft + " ที่ · " : "") + W.closes + closeStamp(c, ev.registration.closesAt) : ev.registration.full ? "เต็มแล้ว" : W.closed)]]
    .filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
  const plan = fullSchedule(c);
  const sched = plan.length ? `<section aria-labelledby="schedule"><h2 id="schedule">Schedule</h2><dl class="facts">${plan.map((s) => `<div><dt>${esc(s.time || "–")}</dt><dd>${esc(s.text)}</dd></div>`).join("")}</dl><p>เวลาอาจเปลี่ยนตามสภาพเส้นทาง</p></section>` : "";
  const items = (c.bringItems || []).map((k) => BRING_LABEL.get(k)).filter(Boolean);
  const bringList = [...items, ...String(c.bring || "").split(/\n+/).map((t) => t.trim()).filter(Boolean)];
  const bring = items.length ? `<h3>What to Bring</h3><ul class="bring">${bringList.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : c.bring ? `<h3>What to Bring</h3>${paras(c.bring)}` : "";
  const exp = EXPERIENCE[c.kind].map(([v, t], i) => `<label class="choice"><input name="experience" type="radio" value="${v}"${i ? "" : " required"}><span>${t}</span></label>`).join("");
  const short = [shortDate(c.date), c.area, P ? "" : feeText(c)].filter(Boolean).join(" · ");
  const success = [["วันที่", longDate(c.date)], ["เวลา", timeText(c)], ["จุดนัดพบ", c.place]].filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("");
  const registration = past ? pastSection(ev, next) : draft ? draftRegistration(c, W, short) : `<section class="section registration" id="register" aria-labelledby="register-title" data-slug="${esc(ev.slug)}" data-type="${type}">
      <div class="registration-shell">
        <p class="registration-eyebrow">${esc(c.title)}</p>
        <h2 id="register-title">${W.heading}</h2>
        <p class="registration-summary">${esc(short)}</p>
        <div class="registration-status" role="status" aria-live="polite" tabindex="-1">${W.checking}</div>
        <div id="registration-closed" class="registration-message" hidden>
          <p id="closed-text">ติดตามประกาศ${P ? "เปิดลงชื่อ" : "เปิดรับสมัคร"}ได้ทางเพจ NORX</p>
          <a href="${PAGE_FB}" target="_blank" rel="noopener noreferrer">ไปที่เพจ NORX</a>
        </div>
        <form class="registration-form" hidden novalidate>
${P ? practiceForm(c) : `          <p class="form-intro">ช่องที่เขียนว่า "ไม่บังคับ" เว้นว่างได้<br>ข้อมูลใช้สำหรับจัดกิจกรรม ติดต่อ และดูแลความปลอดภัยเท่านั้น</p>
          <fieldset>
            <legend><span class="form-number">01</span> ข้อมูลผู้สมัคร</legend>
            <div class="field-grid">
              <label class="field-wide">ชื่อ–นามสกุล <input name="fullName" maxlength="120" autocomplete="name" required></label>
              <label>ชื่อเล่น <span class="optional">ไม่บังคับ</span> <input name="nickname" maxlength="60" autocomplete="nickname"></label>
              <label>อายุ (ปี) <input name="age" type="number" inputmode="numeric" min="1" max="120" step="1" required></label>
              <label class="field-wide">เบอร์โทรศัพท์ <input name="phone" maxlength="25" type="tel" inputmode="tel" autocomplete="tel" required aria-describedby="phone-hint"><small id="phone-hint">เบอร์ที่ทีมงานติดต่อได้</small></label>
            </div>
            <div class="experience-options" role="group" aria-labelledby="experience-title">
              <p id="experience-title" class="field-title">ประสบการณ์${c.kind === "trail" ? "วิ่งเทรล" : "วิ่ง"}</p>
              ${exp}
            </div>
          </fieldset>
          <fieldset>
            <legend><span class="form-number">02</span> ผู้ติดต่อฉุกเฉิน</legend>
            <p class="form-hint">กรุณาแจ้งผู้ติดต่อก่อนกรอกข้อมูล ทีมงานจะใช้ข้อมูลนี้เมื่อจำเป็น</p>
            <div class="field-grid">
              <label class="field-wide">ชื่อผู้ติดต่อ <input name="emergencyName" maxlength="120" autocomplete="off" required></label>
              <label>เบอร์โทรศัพท์ <input name="emergencyPhone" maxlength="25" type="tel" inputmode="tel" autocomplete="off" required></label>
              <label>ความสัมพันธ์ <span class="optional">ไม่บังคับ</span> <input name="emergencyRelationship" maxlength="60" placeholder="เช่น เพื่อน, พี่น้อง"></label>
            </div>
          </fieldset>
          <fieldset>
            <legend><span class="form-number">03</span> เตรียมตัวก่อนเข้าร่วม</legend>
            <p class="form-hint">อ่านและทำเครื่องหมายรับทราบทั้ง 2 ข้อ</p>
            <label class="choice check"><input name="termsAccepted" type="checkbox" required><span>จะมาเช็กชื่อก่อนเริ่ม ทำตามที่ทีมงานบรีฟ และเคารพชุมชนและสิ่งแวดล้อม</span></label>
            <label class="choice check"><input name="safetyAccepted" type="checkbox" required><span>ดูแลตัวเองเป็นหลัก และเตรียมน้ำ อาหาร และยาประจำตัว (ถ้ามี) มาเอง</span></label>
          </fieldset>
          <fieldset>
            <legend><span class="form-number">04</span> การถ่ายภาพและวิดีโอ <span class="optional">ไม่บังคับ</span></legend>
            <label class="choice check"><input name="mediaConsent" type="checkbox"><span>${esc(consentText(c))}</span></label>
            <p class="form-hint">ไม่ยินยอมก็สมัครได้</p>
          </fieldset>
`}
          <details class="privacy-note">
            <summary>การใช้ข้อมูลส่วนบุคคล</summary>
            <p>ทีมงาน NORX ใช้ข้อมูลผู้สมัครเพื่อจัดการรายชื่อ ติดต่อและดูแลความปลอดภัยในกิจกรรม ส่วนข้อมูลผู้ติดต่อฉุกเฉินใช้เมื่อจำเป็น สอบถามหรือขอแก้ไขข้อมูลได้ทางเพจ NORX</p>
          </details>
          <p id="form-feedback" class="form-feedback" role="alert" tabindex="-1" hidden></p>
          <button class="button registration-submit" type="submit">${W.submit}</button>
          <p class="submit-note">ไม่ต้องสร้างบัญชีหรือใช้รหัสยืนยันวันงาน</p>
        </form>
        <section id="registration-success" class="registration-message success" aria-labelledby="success-title" hidden>
          <div class="success-mark" aria-hidden="true">✓</div>
          <h3 id="success-title" tabindex="-1">${W.done}</h3>
          <p>${W.ref} <b id="success-ref"></b> · ${P ? "วันวิ่งแจ้งชื่อกับทีม NORX ที่จุดนัดพบได้เลย" : "วันงานแจ้งชื่อกับทีมงาน NORX เพื่อเช็กอินได้เลย"}</p>
          <dl class="success-facts">${success}</dl>
          ${c.hashtag ? `<p>แท็กรูปของคุณด้วย <b>#${esc(c.hashtag)}</b></p>` : ""}
          ${c.chatUrl ? chatLink(c.chatUrl, "button chat") : ""}
          ${c.mapUrl ? `<a class="button${c.chatUrl ? " outline" : ""}" href="${esc(c.mapUrl)}" target="_blank" rel="noopener noreferrer">เปิดแผนที่</a>` : ""}
          <button type="button" class="success-back" id="register-another">${W.again}</button>
        </section>
      </div>
    </section>
    <a class="jump-register" id="jump-register" href="#register" hidden>${W.jump}</a>`;
  return `<!doctype html>
<html lang="th">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(desc)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="NORX : Crafting Movement">
  <meta property="og:locale" content="th_TH">
  <meta property="og:url" content="${esc(url)}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(desc)}">
  ${draft ? "" : `<meta property="og:image" content="${esc(share)}">
  <meta property="og:image:alt" content="${esc(c.title + " · " + longDate(c.date))}">
  <meta name="twitter:card" content="summary_large_image">`}
  ${draft ? `<meta name="robots" content="noindex, nofollow">\n  <style>${DRAFT_CSS}</style>` : `<link rel="canonical" href="${esc(url)}">`}
  <link rel="stylesheet" href="/events/events.css">
  <link rel="stylesheet" href="/events/event-page.css">
  <link rel="preload" href="/assets/fonts/Arimo-Bold-latin.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/assets/editorial/v9-shell.css"><link rel="stylesheet" href="/assets/editorial/v9-header.css"><link rel="stylesheet" href="/assets/editorial/v9-buttons.css"><link rel="stylesheet" href="/assets/editorial/norx-ds.css"><script src="/assets/editorial/v9-header.js" defer></script>
  <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
</head>
<body class="v9-skin">
  <a class="skip" href="#main">ข้ามไปเนื้อหา</a>
  <header class="hdr bar"><div class="in"><a class="logo" href="/" aria-label="NORX หน้าแรก"><img decoding="async" src="/assets/editorial/logo-white.png" alt="NORX Crafting Movement" width="96" height="32"></a><div class="hr"><nav class="hnav" aria-label="เมนูหลัก"><a href="/#shop">Shop</a><a href="/events/" aria-current="page">Events</a><a href="/community/">Community</a><a href="/journal/">Journal</a><a href="/story/">About</a></nav><a class="hb" href="/cart/" data-internal>ตะกร้า<span class="cc">(<span data-cart-count>0</span>)</span></a><button type="button" class="hb mbtn" aria-expanded="false" aria-controls="norx-menu">เมนู</button></div></div></header><div class="menu" id="norx-menu" role="dialog" aria-modal="true" aria-label="เมนู" hidden><div class="in">
<div class="top"><a href="/" data-internal aria-label="NORX หน้าแรก"><img src="/assets/editorial/logo-white.png" alt="NORX Crafting Movement" width="96" height="32"></a><button type="button" class="hb mclose">ปิด</button></div>
<ul class="mlist">
<li><a class="mbig" href="/#shop">Shop</a><div class="msub"><a href="/home-terrain/" data-internal>Home Terrain</a><a href="/woven-stride/" data-internal>Woven Stride</a><a href="/help/" data-internal>วิธีสั่งซื้อ</a></div></li>
<li><a class="mbig" href="/events/" data-internal>Events</a><div class="msub"><a href="/events/#upcoming" data-internal>Upcoming Runs</a><a href="/events/clubs/" data-internal>Run Clubs</a><a href="/routes/" data-internal>Routes</a><a href="/events/races/" data-internal>Race Calendar</a><a href="/events/#past" data-internal>Past Runs</a></div></li>
<li><a class="mbig" href="/community/" data-internal>Community</a><div class="msub"><a href="/community/#hosted" data-internal>Our Runs</a><a href="/community/#on-the-trail" data-internal>On the Trail</a><a href="/community/#behind-the-run" data-internal>Behind the Run</a></div></li>
<li><a class="mbig" href="/journal/" data-internal>Journal</a></li>
<li><a class="mbig" href="/story/" data-internal>About</a><div class="msub"><a href="/story/" data-internal>Our Story</a></div></li>
</ul>
<div class="mfoot"><a class="msecondary" href="/cart/" data-internal>ตะกร้า (<span data-cart-count>0</span>)</a><a class="msecondary" href="${PAGE_FB}" target="_blank" rel="noopener noreferrer">เปิดเพจ NORX</a></div>
</div></div><main id="main">${draft ? draftBar(ev) : ""}
    <section class="detail-head">
      <a class="back" href="/events/">All Runs</a>
      <p class="meta">${esc(c.partner ? "NORX × " + c.partner : "NORX · " + (P ? "Group Run · " : "") + (c.kind === "trail" ? "Trail" : "Road"))}</p>
      <h1>${esc(c.title)}</h1>
      ${story ? `<p class="past-when">${esc([longDate(c.date), c.area].filter(Boolean).join(" · "))}</p>${ev.card.tags.length ? `<ul class="past-tags">${ev.card.tags.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}` : c.subtitle ? `<p>${esc(c.subtitle)}</p>` : ""}
      ${ev.registration.signedUp && !past && !draft ? `<p class="reg-count"><strong>${ev.registration.signedUp}</strong> <span>${P ? "คนลงชื่อแล้ว" : "คนสมัครแล้ว"}</span></p>` : ""}
      ${past ? `<p class="reg-state past">Past Run</p>` : draft ? `<p class="draft-off">${W.see}<small>ใช้ได้หลังแสดงบนเว็บ</small></p>` : ev.registration.open ? `<a class="button" href="#register">${W.see}</a>` : `<p class="reg-state">${ev.registration.full ? "เต็มแล้ว" : W.closed}</p>`}
      ${draft ? "" : `<button type="button" class="button share-open" hidden><svg class="share-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.6" y1="13.5" x2="15.4" y2="17.5"/><line x1="15.4" y1="6.5" x2="8.6" y2="10.5"/></svg><span>แชร์</span></button>
      <script type="application/json" id="share-card-data">${JSON.stringify(shareCard(ev, origin)).replace(/</g, "\\u003c")}</script>`}
    </section>
    ${story ? storySection(ev) + `
    <details class="past-details" id="details"><summary>รายละเอียดนัดวันนั้น</summary>
    ${c.subtitle ? `<p class="past-subtitle">${esc(c.subtitle)}</p>` : ""}` : ""}
    ${ev.poster ? `<figure class="event-poster" style="margin:0 auto;max-width:1000px;padding:24px 20px 0"><img src="${esc(ev.poster)}" alt="โปสเตอร์กิจกรรม ${esc(c.title)}" ${story ? 'loading="lazy" ' : ""}style="display:block;max-width:100%;height:auto;margin:auto"></figure>` : ""}
    <div class="section detail">
      <section aria-labelledby="info">
        <h2 id="info">Run Details</h2>
        ${paras(c.description)}
        <dl class="facts">${facts}</dl>
        ${bring}
        ${c.hashtag ? `<p>แท็กรูปของคุณด้วย <b>#${esc(c.hashtag)}</b></p>` : ""}
        ${c.mapUrl || c.chatUrl ? `<div class="detail-actions">${c.chatUrl ? chatLink(c.chatUrl, "button chat") : ""}${c.mapUrl ? `<a class="button${c.chatUrl ? " outline" : ""}" href="${esc(c.mapUrl)}" target="_blank" rel="noopener noreferrer">เปิดแผนที่</a>` : ""}</div>` : ""}
        ${nearbySection(c, library)}
      </section>
      ${sched}
    </div>${story ? "\n    </details>" : ""}
    ${registration}
  </main>
  <footer class="ft"><div class="in"><div class="grid"><div><p class="lab">NORX : Crafting Movement</p><p class="root">Rooted in<br>Chiang Rai.</p><div class="cbox"><p style="font-size:16px;font-weight:700;line-height:1.5">สอบถามเรื่องไซส์ การสั่งซื้อ หรือกิจกรรมวิ่ง</p><a href="${PAGE_FB}" target="_blank" rel="noopener noreferrer">เปิดเพจ NORX</a></div></div><nav class="fnav" aria-label="ลิงก์ท้ายหน้า"><div><p class="h"><a href="/#shop" data-internal>Shop</a></p><ul><li><a href="/home-terrain/" data-internal>Home Terrain</a></li><li><a href="/woven-stride/" data-internal>Woven Stride</a></li><li><a href="/help/" data-internal>วิธีสั่งซื้อ</a></li></ul></div><div><p class="h"><a href="/events/" data-internal>Events</a></p><ul><li><a href="/events/#upcoming" data-internal>Upcoming Runs</a></li><li><a href="/events/clubs/" data-internal>Run Clubs</a></li><li><a href="/routes/" data-internal>Routes</a></li><li><a href="/events/races/" data-internal>Race Calendar</a></li><li><a href="/events/#past" data-internal>Past Runs</a></li><li><a href="/events/?send=1#send-run" data-internal>ส่งนัดวิ่ง</a></li></ul></div><div><p class="h"><a href="/community/" data-internal>Community</a></p><ul><li><a href="/community/#hosted" data-internal>Our Runs</a></li><li><a href="/community/#on-the-trail" data-internal>On the Trail</a></li><li><a href="/community/#behind-the-run" data-internal>Behind the Run</a></li><li><a href="/journal/" data-internal>Journal</a></li></ul></div><div><p class="h"><a href="/story/" data-internal>About</a></p><ul><li><a href="/story/" data-internal>Our Story</a></li></ul></div><div class="ffollow"><p class="h">Follow</p><p class="fsoc"><a href="${PAGE_FB}" target="_blank" rel="noopener noreferrer" aria-label="NORX บน Facebook"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path fill="currentColor" d="M14 6h3V2h-3c-2.8 0-4.5 1.8-4.5 4.6V9H7v4h2.5v9h4v-9h3l.5-4h-3.5V7c0-.6.4-1 1-1z"/></svg></a><a href="https://www.instagram.com/norx.craftingmovement/" target="_blank" rel="noopener noreferrer" aria-label="NORX บน Instagram"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1.2" fill="currentColor" stroke="none"/></svg></a><a href="https://www.tiktok.com/@norx.craftingmovement" target="_blank" rel="noopener noreferrer" aria-label="NORX บน TikTok"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path fill="currentColor" d="M16 2c.3 2.6 1.9 4.4 4.5 4.6v3.5c-1.7 0-3.2-.5-4.5-1.4v6.6A6.3 6.3 0 1 1 9.7 9v3.6a2.8 2.8 0 1 0 2.6 2.8V2z"/></svg></a></p></div></nav></div><div class="fbot"><img decoding="async" src="/assets/editorial/logo-white.png" alt="NORX Crafting Movement" width="120" height="40"><p>Road · Trail · Community</p></div></div></footer>
  ${past || draft ? "" : `<script type="module" src="/events/event-register.mjs"></script>`}
  ${draft ? "" : `<script type="module" src="/events/share-card.mjs"></script>`}
  <script type="application/json" id="og-card-data">${JSON.stringify(ogCard(ev, { draft })).replace(/</g, "\\u003c")}</script>
  <script type="module" src="/events/share-og.mjs"></script>
<script>window.NORX_API="/api/orders";window.NORX_PAGE={"root":"/"};</script><script src="/shop.js?v=9"></script><script src="/assets/editorial/v9-menu.js" defer></script></body>
</html>
`;
}
