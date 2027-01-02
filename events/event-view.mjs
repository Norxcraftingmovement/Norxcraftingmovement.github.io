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
    ["เข้าร่วม", (practice(ev) ? "Group Run" : fee(c)) + (ev.registration.open ? " · " + openTxt(ev) : "")], ["ร่วมกับ", c.partner]].filter(([, v]) => v);
};

/** Only http(s) links from the back office go into a page. */
export const safeUrl = (u) => (typeof u === "string" && /^https?:\/\//i.test(u) ? u : null);

/** One Events-page card (#upcoming). data-slug lets the browser swap the Worker's card for a fresh one. */
export function card(ev, h) {
  const c = ev.content, regTxt = ev.registration.open ? openTxt(ev) : ev.registration.full ? "เต็มแล้ว" : practice(ev) ? "ปิดลงชื่อแล้ว" : "ปิดรับสมัครแล้ว";
  const row = (field, dt, dd) => dd ? h("div", { "data-field": field }, h("dt", {}, dt), h("dd", {}, dd)) : null;
  const map = safeUrl(c.mapUrl);
  const place = c.place || c.area ? h("dd", { class: "ev-place" }, [c.place, c.area].filter(Boolean).join(" · "), ...(map ? [" · ", h("a", { class: "nw", href: map, target: "_blank", rel: "noopener" }, "เปิดแผนที่")] : [])) : null;
  const st = h("p", { class: "ev-status" + (ev.registration.open ? " is-open" : ""), role: "status" }, regTxt);
  // Sign-up count, shown from the first person (แมน, 18 Dec 2026: "โชว์ทุกจำนวน").
  const n = ev.registration.signedUp || 0, count = n ? h("p", { class: "ev-count", style: "margin:8px 0 0;font-size:14px;font-weight:700" }, (practice(ev) ? "ลงชื่อแล้ว " : "สมัครแล้ว ") + n + " คน") : null;
  return h("article", { class: "event next", "data-until": ev.showUntil, "data-source": "back-office", "data-slug": ev.slug },
    ev.poster ? h("img", { class: "ev-ph ev-poster", src: ev.poster, width: "959", height: "1200", alt: "โปสเตอร์ " + c.title, loading: "lazy", decoding: "async" }) : null,
    h("div", { class: "ev-tx" }, h("p", { class: "meta" }, [practice(ev) ? "Group Run" : "", longDate(c.date), c.area].filter(Boolean).join(" · ")), h("h3", { style: "overflow-wrap:anywhere;text-wrap:balance" }, c.title),
      h("dl", { class: "ev-facts" }, row("time", "เวลา", time(c)), row("route", "เส้นทาง", [c.route, route(c)].filter(Boolean).join(" · ")), practice(ev) ? null : row("fee", "ค่าสมัคร", fee(c)), row("fit", "เหมาะกับ", c.fit),
        place ? h("div", { "data-field": "place" }, h("dt", {}, "จุดนัดพบ"), place) : null), st, count),
    h("a", { href: ev.url, class: "button" }, cta(ev)));
}

/** Homepage rule: a back-office event wins only when the hand-written Next Run has ended or comes later. */
export function homeWinner(list, staticUntil, staticEmpty, now) {
  if (!list.length) return null;
  return staticEmpty || !(staticUntil > now) || Date.parse(list[0].startsAt) < staticUntil ? list[0] : null;
}

/** [Claude] 19 Dec 2026, แมน: the big run name on the homepage broke mid-word on a computer ("RUNNIN / G").
 * The homepage sheet sizes the name for short words (MOVE KIDS); a name typed in /admin can be long.
 * These numbers let the sheet shrink the name until its longest word fits the column and the name fits in about 4 lines.
 * --fit-w: letters in the longest word (a Thai run counts as 6, the browser breaks Thai between words)
 * --fit-t: letters in the whole name · --fit-lh: line height (Thai needs room for marks above and below) */
export function titleFit(title) {
  const t = String(title || "").trim();
  const thai = /[\u0E00-\u0E7F]/.test(t);
  const words = t.split(/\s+/).filter(Boolean);
  const w = Math.max(4, ...words.map((x) => (/[\u0E00-\u0E7F]/.test(x) ? Math.min(x.length, 6) : x.length)));
  return "--fit-w:" + w + ";--fit-t:" + Math.max(8, t.length) + ";--fit-lh:" + (thai ? "1.15" : ".86");
}

/** [Claude] "กิจกรรมที่ผ่านมา" on the Events page (แมน picked layout A, 22 Dec 2026). One row per meetup that has ended,
 * from publicPast() in src/event-catalog.mjs: picture, date and kind, name, a short line, and a link to its own page.
 * No sign-up count (signing up is not the same as coming). The first PAST_SHOWN rows show; the rest wait behind a button. */
export const PAST_SHOWN = 6;
export const PAST_LEAD = "นัดวิ่งของ NORX ที่ผ่านมา เรียงจากครั้งล่าสุด";
export const pastMoreText = (n) => "ดูเพิ่มอีก " + n + " ครั้ง";
export function pastRow(ev, h, hidden = false) {
  const line = [ev.kind === "trail" ? "Trail" : ev.kind === "road" ? "Road" : "", ev.distanceKm && "ประมาณ " + ev.distanceKm + " กม.", ev.area].filter(Boolean).join(" · ");
  return h("article", { class: "event past" + (ev.picture ? "" : " noph"), "data-source": "back-office", "data-slug": ev.slug, hidden: hidden ? "" : null },
    ev.picture ? h("img", { class: "ev-ph", src: ev.picture, width: "96", height: "96", alt: "", loading: "lazy", decoding: "async" })
      : h("div", { class: "ev-ph ev-ph-none", "aria-hidden": "true" }, "NORX"),
    h("div", { class: "ev-tx" }, h("p", { class: "meta" }, longDate(ev.date) + " · " + (ev.type === "practice" ? "Group Run" : "Event")),
      h("h3", { style: "overflow-wrap:anywhere;text-wrap:balance" }, ev.title), line ? h("p", { class: "ev-line" }, line) : null),
    // One button per row (batch 2, 23 Dec 2026): the meetup page now holds its photos and story, so it is the one place to go.
    h("a", { class: "button ghost", href: ev.url, "aria-label": "ดูรายละเอียด " + ev.title }, "ดูรายละเอียด"));
}

/* ---------- a local run club's run (content.type "other", Jira KAN-20 / LM-1, แมน picked layout A on 21 Dec 2026) ----------
 * Shown in the Local Run Clubs section under the NORX runs (#others). Wording follows แมน's "Local Run Clubs &
 * Community Communication Direction" (22 Dec 2026): category COMMUNITY RUN, the club's own name with nothing in
 * front of it, and a button "ดูรายละเอียดจาก <club>" that opens the club's post. No "กลุ่มอื่น" or "NORX ไม่ได้เป็นผู้จัด".
 * The card shows only what the club's post says. A box the post leaves out reads "ไม่ระบุในประกาศ" instead of a guess. */
// Data Contract P0-02 (Phase 3 handover, 23 Dec 2026): the "no next run" box says there is no run only after the run list
// answered. When it could not be read, the same box says so instead (wording proposed by Claude, for แมน to check).
export const NONE_TEXT = "ตอนนี้ NORX ยังไม่มีนัดวิ่งครั้งถัดไป";
export const UNAVAILABLE_TEXT = "ตอนนี้โหลดรายการนัดวิ่งไม่ได้ ลองรีเฟรชหน้านี้อีกครั้ง";
// Shown above runs that are still on the page when the browser refresh failed, so they don't pass for the current list.
export const STALE_TEXT = "ข้อมูลที่แสดงอาจไม่เป็นปัจจุบัน ลองรีเฟรชอีกครั้ง";
// Events page #others (Local Run Clubs) always shows (24 Dec 2026); its own "no club runs" line, which only a good answer
// may show (P0-02 for Run Clubs, 25 Dec 2026). When the list could not be read it says UNAVAILABLE_TEXT instead.
export const OTHERS_NONE_TEXT = "ตอนนี้ยังไม่มีนัดวิ่งจากรันคลับในเชียงราย";
export const isOther = (ev) => ev?.content?.type === "other";
export const UNKNOWN = "ไม่ระบุในประกาศ";
const otherTime = (c) => (c.startTime ? c.startTime + (c.endTime ? "–" + c.endTime : "") + " น." : "");
const otherFee = (c) => (c.fee === null || c.fee === undefined ? "" : c.fee ? c.fee.toLocaleString("en-US") + " บาท" : "ฟรี");
const otherKind = (c) => (c.kind === "trail" ? "Trail" : c.kind === "road" ? "Road" : "");
/** Rows of the card: [field, label, text]. Empty text = the post does not say. */
export const otherRows = (c) => [["time", "เวลา", otherTime(c)], ["distance", "ระยะ", c.distanceKm ? c.distanceKm + " กม." : ""],
  ["place", "จุดนัดพบ", [c.place, c.area].filter(Boolean).join(" · ")]];
// 24 Dec 2026 (แมน): a club's card says only that the run is on and where; fee, how to join and terrain stay in the
// club's own post (the button), so the card never shows "ไม่ระบุในประกาศ" for them or goes stale when the club changes them.
/** "20 ธ.ค. 2026" style check date for the line under the facts. */
const thaiShort = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
export const checkedDate = (d) => { const [y, m, day] = String(d || "").split("-").map(Number); return y && m ? day + " " + thaiShort[m - 1] + " " + y : ""; };
export const NORX_PAGE = "https://www.facebook.com/profile.php?id=61587303667289";
/** A club's run sent in through a group chat (content.source "chat", 26 Dec 2026) has no post to open: the card says the
 *  details came through NORX, and its button opens the NORX page so people can ask. A poster shows as a small picture
 *  beside the name (แมน picked "รูปย่อข้างชื่อนัด"); tapping it opens the whole poster (events-live.mjs). */
export function otherCard(ev, h) {
  const c = ev.content, chat = c.source === "chat", src = chat ? null : safeUrl(c.sourceUrl), page = safeUrl(c.organizerUrl);
  const poster = typeof ev.poster === "string" && /^\/media\/events\/e\/[a-z0-9-]+\/poster$/.test(ev.poster) ? ev.poster : null;
  const row = ([field, dt, dd]) => h("div", { "data-field": field }, h("dt", {}, dt), dd ? h("dd", {}, dd) : h("dd", { class: "unk" }, UNKNOWN));
  const head = [h("p", { class: "club" }, c.organizer), h("h3", { style: "overflow-wrap:anywhere;text-wrap:balance" }, c.title)];
  const from = (chat ? "ข้อมูลจาก " + c.organizer + " แจ้งผ่าน NORX" : "ข้อมูลจากโพสต์ของ " + c.organizer) + (c.checked ? " · ตรวจล่าสุด " + checkedDate(c.checked) : "");
  return h("article", { class: "event other" + (poster ? " has-poster" : ""), id: "club-" + ev.slug, "data-until": ev.showUntil, "data-source": "back-office", "data-slug": ev.slug },
    h("div", { class: "ev-tx" },
      h("p", { class: "meta" }, "COMMUNITY RUN · " + longDate(c.date)),
      poster ? h("div", { class: "oc-head" }, h("div", {}, ...head),
        h("button", { type: "button", class: "oc-thumb", "data-poster": poster, "aria-label": "ดูโปสเตอร์ " + c.title },
          h("img", { src: poster, alt: "", width: "76", height: "95", loading: "lazy", decoding: "async" }))) : null,
      ...(poster ? [] : head),
      h("dl", { class: "ev-facts" }, ...otherRows(c).map(row)),
      c.note ? h("p", { class: "note" }, c.note) : null,
      h("p", { class: "src" }, from)),
    h("div", { class: "acts" },
      src ? h("a", { href: src, class: "button", target: "_blank", rel: "noopener" }, "ดูรายละเอียดจาก " + c.organizer)
        : chat ? h("a", { href: NORX_PAGE, class: "button", target: "_blank", rel: "noopener" }, "ทักถามที่เพจ NORX") : null,
      page ? h("a", { href: page, class: "page", target: "_blank", rel: "noopener" }, "เพจ " + c.organizer) : null,
      // [Claude] 26 Dec 2026 (แมน picked "ลิงก์ขึ้นรูปของนัด" and the story card, layout A): share this club run.
      h("button", { type: "button", class: "oc-share", "data-share-club": ev.slug }, "แชร์นัดนี้")));
}

/* ---------- sharing a club's run (แมน, 26 Dec 2026, mockup "ลิงก์ส่งนัดวิ่งและแชร์นัดคลับ", layout A) ----------
 * A club run has no NORX page (Brand Voice 5). Its share link /events/c/<slug>/ is a small page that chats and Facebook
 * read for the title and the link picture, kept out of Google (robots tag on that page, not in the sitemap); a person who opens it goes to
 * the run's card on the Events page. */
export const clubShareUrl = (slug) => "/events/c/" + slug + "/";
export const clubAnchor = (slug) => "/events/#club-" + slug;
const shortThai = (d) => { const [y, m, day] = String(d || "").split("-").map(Number); return y && m ? day + " " + thaiShort[m - 1] + " " + y : ""; };
/** Facts for /events/share-og.mjs (the 1200x630 link picture, same layout as a NORX run): club name on top, poster on the right. */
export function clubOg(ev) {
  const c = ev.content, [y, m, day] = String(c.date || "").split("-").map(Number);
  return {
    slug: ev.slug, rev: ev.shareRev || "", title: c.title, past: false, photos: 0,
    label: "COMMUNITY RUN · " + (c.organizer || ""),
    date: y ? DAYS[new Date(Date.UTC(y, m - 1, day)).getUTCDay()] + " " + shortThai(c.date) : "",
    line: [c.startTime ? c.startTime + " น." : "", c.distanceKm ? c.distanceKm + " กม." : "", c.area || c.place || ""].filter(Boolean).join(" · "),
    km: c.distanceKm || null, elev: null, kind: c.kind === "trail" ? "Trail" : "Road",
    picture: ev.poster || "", pic: ev.poster ? ev.posterV || "poster" : "", photo: "",
  };
}
/** Facts for the story card (/events/share-card.mjs draw functions), from what the club card already shows. */
export function clubStory(ev, origin = "https://norxcraftingmovement.com") {
  const c = ev.content, url = origin + clubShareUrl(ev.slug);
  return {
    // The band shows the short site address; the run's own link goes in IG's link sticker (แมน 26 Dec, story card screenshot).
    url, show: url.replace(/^https?:\/\//, "").replace(/\/c\/.*$/, ""), title: c.title, label: "COMMUNITY RUN",
    date: c.date ? longDate(c.date) : "", dateShort: shortThai(c.date), time: otherTime(c), start: c.startTime ? c.startTime + " น." : "",
    place: [c.place, c.area].filter(Boolean).join(" · "), area: [c.place, c.area].filter(Boolean).join(" · "),
    km: c.distanceKm || null, elev: null, cta: "ข้อมูลจาก " + (c.organizer || "รันคลับ"), poster: ev.poster || "", file: "norx-club-" + ev.slug,
  };
}

/* ---------- homepage strip of local run clubs' runs under Next Run (batch 2, แมน "ตามที่แนะนำทั้ง 7 ข้อ" 23 Dec 2026) ----------
 * At most CLUBS_SHOWN runs, soonest first, only facts from the club's post (no "จัดโดย", no NORX sign-up button, Brand Voice 5-6).
 * A light card, so it never reads as a NORX run. The Worker writes it into the first HTML; events-live.mjs refreshes it. */
export const CLUBS_SHOWN = 2;
/** Homepage reading order (Codex QA round 1, P3-01). With no NORX run and club runs on, and only after a good answer
 *  (no data-events mark), the club strip comes before the quiet "no NORX run" line, in the page itself and not only on
 *  screen, so Tab follows what people see. Any other state puts #next first again. Works on the page (doc) in the browser. */
export function clubsFirst(nextClass, nextMarked, clubsShown) {
  return /(^|\s)is-empty(\s|$)/.test(nextClass || "") && !nextMarked && !!clubsShown;
}
export function pairOrder(doc) {
  const n = doc.getElementById("next"), c = doc.getElementById("clubs");
  if (!n || !c || n.parentNode !== c.parentNode) return;
  const want = clubsFirst(n.className, n.hasAttribute("data-events"), !c.hidden);
  const isFirst = !!(n.compareDocumentPosition(c) & 2); // 2 = c comes before n
  if (want && !isFirst) n.before(c); else if (!want && isFirst) c.before(n);
}
// [Claude] 26 Dec 2026 (แมน approved Mockup V1, Design System V1): the date stands big on the left with a thin line beside it;
// time, distance and area on one line, the run's name, then the club's name with no "จัดโดย" (Brand Voice 5-6). The whole card
// is one link to this run's card on the Events page; its last line looks like the black button ("ดูรายละเอียดนัดนี้").
// A poster shows small under the date ("รักษารูปย่อโปสเตอร์").
const shortMonths = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
/** Date block parts for "2026-12-27": ["อาทิตย์", "27", "ธ.ค. 2026"]. แมน chose ค.ศ. for the whole site (26 Dec 2026), so the
 *  mockup's "ธ.ค. 69" became the full Christian-era year (a 2-digit "26" would read like a day). */
export function dateParts(d) {
  const [y, m, day] = String(d || "").split("-").map(Number);
  if (!y || !m || !day) return null;
  return [DAYS[new Date(Date.UTC(y, m - 1, day)).getUTCDay()], String(day), shortMonths[m - 1] + " " + y];
}
export const CLUB_CTA = "ดูรายละเอียดนัดนี้";
/** Link text beside the "Local Run Clubs" heading on the homepage. The count now stands in the heading itself
 *  ("นัดวิ่ง 3 นัดจากคลับในเชียงราย", C2, 26 Dec 2026), so the link reads the same whatever the number. */
export const clubsAllText = () => "ดูนัดวิ่งทั้งหมด";
/** The heading's number: "3 นัด" (C2: a number always stands with what it counts). */
export const clubsCountText = (n) => (n > 0 ? n + " นัด" : "");
// [Claude] 26 Dec 2026, C2 (แมน "สวยเลย", then "H3 + แถบดำ"): the date stands big on the left with a line beside it, then two
// numbers that each say what they are ("ระยะ 6 กม." and "เริ่ม 06:30 น."), the run's name, and the club with the area in orange.
// A number never stands alone. The whole card is one link; its last line looks like the black button. data-when gives the
// homepage hero its "Next Run" line (day, date, start, distance, area) from the same facts.
export function clubCard(ev, h) {
  const c = ev.content, parts = dateParts(c.date);
  const area = c.area || c.place || "";
  const poster = typeof ev.poster === "string" && /^\/media\/events\/e\/[a-z0-9-]+\/poster$/.test(ev.poster) ? ev.poster : null;
  const thumb = poster ? h("img", { class: "club-thumb", src: poster, alt: "", width: "56", height: "70", loading: "lazy", decoding: "async" }) : null;
  const date = parts ? h("span", { class: "cc-date ds-date" }, h("span", { class: "dow" }, parts[0]), h("span", { class: "num ds-date-num" }, parts[1]), h("span", { class: "mon" }, parts[2]), thumb)
    : h("span", { class: "cc-date ds-date" }, thumb);
  const stat = (label, num, unit) => h("span", { class: "cc-stat" }, h("span", { class: "l" }, label), h("span", { class: "v" }, h("span", { class: "n" }, num), h("span", { class: "u" }, unit)));
  const stats = [c.distanceKm ? stat("ระยะ", String(c.distanceKm), "กม.") : null, c.startTime ? stat("เริ่ม", c.startTime, "น.") : null].filter(Boolean);
  const when = [parts ? parts[0] + " " + parts[1] + " " + parts[2].split(" ")[0] : "", c.startTime ? c.startTime + " น." : "", c.distanceKm ? c.distanceKm + " กม." : "", area].filter(Boolean).join(" · ");
  const who = c.organizer || area ? h("span", { class: "club-name" }, c.organizer || "", c.organizer && area ? " · " : "", area ? h("span", { class: "cc-area" }, area) : null) : null;
  return h("a", { class: "club-card" + (poster ? " has-poster" : ""), href: clubAnchor(ev.slug), "data-slug": ev.slug, "data-until": ev.showUntil, "data-when": when || null },
    date,
    h("span", { class: "cc-body" },
      stats.length ? h("span", { class: "cc-stats" }, ...stats) : null,
      h("h3", {}, c.title),
      who),
    h("span", { class: "cc-cta ds-btn is-block" }, CLUB_CTA));
}
