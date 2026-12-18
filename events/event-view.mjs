// [Claude] Shared words and card layout for back-office events (event system).
// Used by the browser (events-live.mjs builds DOM nodes) and by the Worker (src/home-next-run.mjs builds HTML text),
// so the first HTML a visitor, a link preview or Google gets says the same thing the page shows after it loads.
// No DOM here: the caller passes `h(tag, attrs, ...kids)`.
export const DAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
export const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
export const longDate = (d) => { const [y, m, day] = d.split("-").map(Number); return DAYS[new Date(Date.UTC(y, m - 1, day)).getUTCDay()] + " " + day + " " + MONTHS[m - 1] + " " + y; };
export const fee = (c) => (c.fee ? c.fee.toLocaleString("en-US") + " บาท" : "ฟรี");
export const route = (c) => [c.kind === "trail" ? "Trail" : "Road", c.distanceKm && "ประมาณ " + c.distanceKm + " กม.", c.elevationM && "ขึ้นเขาสะสม +" + c.elevationM + " ม."].filter(Boolean).join(" · ");
export const time = (c) => [c.meetTime && "นัดพบ " + c.meetTime + " น.", c.startTime && "ออกวิ่ง " + c.startTime + " น."].filter(Boolean).join(" · ");
// Invite sign-up only while registration is open; otherwise the same link just opens the details.
// A practice run (content.type "practice", แมน 18 Dec 2026) says ลงชื่อ instead of สมัคร and shows no fee.
export const practice = (ev) => ev.content.type === "practice";
export const cta = (ev) => (ev.registration.open ? (practice(ev) ? "ดูรายละเอียดและลงชื่อ" : "ดูรายละเอียดและสมัคร") : "ดูรายละเอียด");
export const openTxt = (ev) => (practice(ev) ? "เปิดลงชื่อ" : "เปิดรับสมัคร");

/** Homepage Next Run detail rows: [label, text] pairs, empty ones left out. */
export const homeRows = (ev) => {
  const c = ev.content;
  return [["เวลา", time(c)], ["ระยะ", [c.route, route(c)].filter(Boolean).join(" · ")], ["เหมาะกับ", c.fit], ["จุดนัดพบ", [c.place, c.area].filter(Boolean).join(" ")],
    ["เข้าร่วม", (practice(ev) ? "นัดซ้อม" : fee(c)) + (ev.registration.open ? " · " + openTxt(ev) : "")], ["ร่วมกับ", c.partner]].filter(([, v]) => v);
};

/** Only http(s) links from the back office go into a page. */
export const safeUrl = (u) => (typeof u === "string" && /^https?:\/\//i.test(u) ? u : null);

/** One Events-page card (#upcoming). data-slug lets the browser swap the Worker's card for a fresh one. */
export function card(ev, h) {
  const c = ev.content, regTxt = ev.registration.open ? openTxt(ev) : ev.registration.full ? "เต็มแล้ว" : practice(ev) ? "ตอนนี้ปิดลงชื่อ" : "ตอนนี้ปิดรับสมัคร";
  const row = (field, dt, dd) => dd ? h("div", { "data-field": field }, h("dt", {}, dt), h("dd", {}, dd)) : null;
  const map = safeUrl(c.mapUrl);
  const place = c.place || c.area ? h("dd", { class: "ev-place" }, [c.place, c.area].filter(Boolean).join(" · "), ...(map ? [" · ", h("a", { class: "nw", href: map, target: "_blank", rel: "noopener" }, "เปิดแผนที่")] : [])) : null;
  const st = h("p", { class: "ev-status" + (ev.registration.open ? " is-open" : ""), role: "status" }, regTxt);
  // Sign-up count, shown from the first person (แมน, 18 Dec 2026: "โชว์ทุกจำนวน").
  const n = ev.registration.signedUp || 0, count = n ? h("p", { class: "ev-count", style: "margin:8px 0 0;font-size:14px;font-weight:700" }, (practice(ev) ? "ลงชื่อแล้ว " : "สมัครแล้ว ") + n + " คน") : null;
  return h("article", { class: "event next", "data-until": ev.showUntil, "data-source": "back-office", "data-slug": ev.slug },
    ev.poster ? h("img", { class: "ev-ph ev-poster", src: ev.poster, width: "959", height: "1200", alt: "โปสเตอร์ " + c.title, loading: "lazy", decoding: "async" }) : null,
    h("div", { class: "ev-tx" }, h("p", { class: "meta" }, [practice(ev) ? "นัดซ้อม" : "", longDate(c.date), c.area].filter(Boolean).join(" · ")), h("h3", { style: "overflow-wrap:anywhere;text-wrap:balance" }, c.title),
      h("dl", { class: "ev-facts" }, row("time", "เวลา", time(c)), row("route", "เส้นทาง", [c.route, route(c)].filter(Boolean).join(" · ")), practice(ev) ? null : row("fee", "ค่าสมัคร", fee(c)), row("fit", "เหมาะกับ", c.fit),
        place ? h("div", { "data-field": "place" }, h("dt", {}, "จุดนัด"), place) : null), st, count),
    h("a", { href: ev.url, class: "button" }, cta(ev)));
}

/** Homepage rule: a back-office event wins only when the hand-written Next Run has ended or comes later. */
export function homeWinner(list, staticUntil, staticEmpty, now) {
  if (!list.length) return null;
  return staticEmpty || !(staticUntil > now) || Date.parse(list[0].startsAt) < staticUntil ? list[0] : null;
}
