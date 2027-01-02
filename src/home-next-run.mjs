// [Claude] First HTML of the homepage (/) and the Events page (/events/) shows the current run, not a hand-written one that ended.
// Why: link previews, Google and slow phones read the first HTML before events-live.mjs runs (18 Dec 2026: "/" still said MOVE KIDS 13 Dec).
// How: the Worker takes the static page and writes the back-office event into it with the same words and layout as events-live.mjs
// (shared module events/event-view.mjs). If anything is missing or the database can't be read, the static page goes out unchanged.
import { longDate, cta, homeRows, safeUrl, card, homeWinner, titleFit, pastRow, PAST_SHOWN, PAST_LEAD, pastMoreText, isOther, otherCard, clubCard, clubsAllText, clubsFirst, CLUBS_SHOWN, NONE_TEXT, UNAVAILABLE_TEXT, OTHERS_NONE_TEXT } from "../events/event-view.mjs";
import { routeState, homeSection as routesSection, startRow } from "./routes-public.mjs";
import { publicList, publicPast, publicCommunity } from "./event-catalog.mjs";
import { renderCommunity } from "./event-community.mjs";
import { OTHERS_DEMO, wantsOthersDemo } from "./others-demo.mjs";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** HTML text version of the h(tag, attrs, ...kids) helper used by the browser. */
const raw = (html) => ({ html });
export const hs = (tag, attrs = {}, ...kids) => {
  const a = Object.entries(attrs).filter(([, v]) => v !== undefined && v !== null && v !== false).map(([k, v]) => " " + k + '="' + esc(v) + '"').join("");
  const inner = kids.filter((k) => k !== null && k !== undefined && k !== "").map((k) => (typeof k === "object" && "html" in k ? k.html : esc(k))).join("");
  return raw(tag === "img" ? "<img" + a + ">" : "<" + tag + a + ">" + inner + "</" + tag + ">");
};

// Inline styles that events-live.mjs sets on the run name; written here too so the page does not jump when the script runs.
const css = (o) => Object.entries(o).map(([k, v]) => k + ":" + v + "!important").join(";");
const POSTER_TITLE = css({ position: "static", left: "auto", right: "auto", top: "auto", bottom: "auto", "mix-blend-mode": "normal", "text-shadow": "none", "overflow-wrap": "anywhere", "text-wrap": "balance" });
const PLAIN_TITLE = css({ position: "static", left: "auto", right: "auto", top: "auto", bottom: "auto", "grid-column": "1 / -1", "grid-row": "2", "font-size": "clamp(30px, 6vw, 56px)",
  "line-height": "1.1", "letter-spacing": "-0.02em", "overflow-wrap": "anywhere", "text-wrap": "balance", margin: "12px 0 0", padding: "0 20px", "mix-blend-mode": "normal" });
// Phone look for a poster-only name (events-live.mjs sets these when the screen is 1023px or narrower).
const PHONE_CSS = '<style data-from="worker">@media (max-width:1023px){#next .pic.poster-only>#next-h{color:#161512!important;font-size:clamp(30px,8vw,56px)!important;line-height:1.1!important;letter-spacing:-0.02em!important;margin:0 0 16px!important;padding:0 20px!important}}</style>';

/** The one <section id="..."> ... </section> block of a page, or null. */
function section(html, id) {
  const start = html.indexOf('<section id="' + id + '"');
  if (start < 0) return null;
  const end = html.indexOf("</section>", start);
  return end < 0 ? null : { start, end: end + "</section>".length, text: html.slice(start, end + "</section>".length) };
}
/** Replace exactly one match; null when the static page no longer looks as expected. */
const one = (s, re, f) => { const m = s.match(re); return m && s.match(new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g")).length === 1 ? s.replace(re, f) : null; };

/** Homepage #next with the back-office run written in (mirrors homepage() in events-live.mjs). Returns null if the markup is not as expected. */
export function homeSection(sec, ev) {
  const c = ev.content;
  const picture = ev.cover || ev.poster;
  let s = one(sec, /<section id="next"([^>]*)>/, (m, a) => '<section id="next"' + a.replace(/\sdata-until="[^"]*"/, "").replace(/\saria-labelledby="[^"]*"/, "").replace(/\sclass="([^"]*)"/, (x, cl) => ' class="' + cl.split(/\s+/).filter((k) => k !== "is-empty").join(" ") + '"')
    + ' aria-labelledby="next-h" data-until="' + esc(ev.showUntil) + '" data-slug="' + esc(ev.slug) + '">');
  const pic = s && one(s, /<div class="pic">([\s\S]*?)<h2 id="next-h"[^>]*>[\s\S]*?<\/h2><\/div>/, (m) => m);
  if (!pic) return null;
  const imgTag = (s.match(/<div class="pic"><div class="im">(<img[^>]*>)<\/div>/) || [])[1];
  if (!imgTag) return null;
  let newPic;
  if (picture) {
    const alt = (ev.cover ? "ภาพ " : "โปสเตอร์ ") + c.title;
    const img = imgTag.replace(/\s(srcset|sizes|src|alt)="[^"]*"/g, "").replace(/^<img/, '<img src="' + esc(picture) + '" alt="' + esc(alt) + '"');
    if (ev.cover) newPic = '<div class="pic has-poster"><div class="im">' + img + '</div><h2 id="next-h" class="disp2 x" style="' + titleFit(c.title) + '">' + esc(c.title) + "</h2></div>";
    else newPic = PHONE_CSS + '<div class="pic has-poster poster-only"><h2 id="next-h" class="disp2 x" style="' + POSTER_TITLE + ";" + titleFit(c.title) + '">' + esc(c.title) + '</h2><div class="im">' + img + "</div></div>";
  } else {
    newPic = '<h2 id="next-h" class="disp2 x" style="' + PLAIN_TITLE + '">' + esc(c.title) + '</h2><div class="pic no-poster" style="display:none"></div>';
  }
  s = one(s, /<div class="pic">[\s\S]*?<h2 id="next-h"[^>]*>[\s\S]*?<\/h2><\/div>/, () => newPic);
  if (s && !picture) s = one(s, /<div class="info">/, () => '<div class="info" style="grid-row:3">');
  s = s && one(s, /<p class="when">[\s\S]*?<\/p>/, () => '<p class="when">' + esc(longDate(c.date)) + "</p>");
  s = s && one(s, /<dl class="lines">[\s\S]*?<\/dl>/, () => '<dl class="lines">' + homeRows(ev).map(([k, v]) => "<div><dt>" + esc(k) + "</dt><dd>" + esc(v) + "</dd></div>").join("") + "</dl>");
  s = s && one(s, /(<div class="info"[^>]*>[\s\S]*?<div class="act">)<a class="btn solid" href="[^"]*"([^>]*)>[\s\S]*?<\/a>/, (m, a, rest) => a + '<a class="btn solid" href="' + esc(ev.url) + '"' + rest + ">" + esc(cta(ev)) + "</a>");
  const map = safeUrl(c.mapUrl);
  s = s && one(s, /<a class="arrow" href="[^"]*"([^>]*)>([^<]*)<\/a>/, (m, rest, txt) => (map ? '<a class="arrow" href="' + esc(map) + '"' + rest + ">" + txt + "</a>" : ""));
  if (s) s = one(s, /<div class="fn-none([^"]*)"[^>]*>/, (m, cl) => '<div class="fn-none' + cl + '" hidden>');
  return s;
}

/** Homepage #next when no run is on: the "no next run" message, as the inline script would show it. */
export function emptyHomeSection(sec) {
  let s = one(sec, /<section id="next"([^>]*)>/, (m, a) => '<section id="next"' + a.replace(/\saria-labelledby="[^"]*"/, ' aria-labelledby="next-none-h"').replace(/\sclass="([^"]*)"/, (x, cl) => ' class="' + (cl.includes("is-empty") ? cl : cl + " is-empty") + '"') + ">");
  s = s && one(s, /<div class="fn-none([^"]*)"\s+hidden>/, (m, cl) => '<div class="fn-none' + cl + '">');
  return s;
}

/** Homepage strip "Local Run Clubs" under Next Run (batch 2, 23 Dec 2026): up to CLUBS_SHOWN club runs that have not ended.
 *  Hidden (as the static page has it) when there are none. */
export function renderClubs(html, others) {
  const sec = section(html, "clubs");
  if (!sec || !others.length) return html;
  let s = one(sec.text, /<div class="clubs-list"><\/div>/, () => '<div class="clubs-list">' + others.slice(0, CLUBS_SHOWN).map((ev) => clubCard(ev, hs).html).join("") + "</div>");
  s = s && one(s, /(<section id="clubs"[^>]*?)\shidden>/, (m, a) => a + ">");
  // Link beside the heading says how many club runs the Events page has (Mockup V1: "ดูทั้ง 2 นัด").
  s = s && one(s, /(<a class="clubs-all[^"]*"[^>]*>)[^<]*(<\/a>)/, (m, a, b) => a + esc(clubsAllText(others.length)) + b);
  return s ? html.slice(0, sec.start) + s + html.slice(sec.end) : html;
}

// Homepage "Community · Field notes" (#runs, batch 2): the same runs as the Community page, newest first, 5 cards.
// Cards from /admin open the meetup's own page; the older hand-written cards keep their photo viewer. A meetup that has
// both keeps the /admin one. Dates of the hand-written cards come from their data-date.
const FIELD_SHOWN = 5;
const SHORT_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const dayMonth = (d) => { const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(d || ""); return m ? +m[2] + " " + SHORT_MONTH[+m[1] - 1] : ""; };
const PHOTO_LOOK = "filter: saturate(0.8) contrast(1.06) brightness(0.96) sepia(0.06);";
export function fieldCard(ev) {
  const n = (ev.photos || []).length, first = ev.photos[0], name = String(ev.title || "").trim();
  const when = [dayMonth(ev.date), ev.area || ev.place].filter(Boolean).join(" · ");
  const facts = (ev.tags || []).join(" · ");
  const label = [n + " รูป", when, name, facts, "ดูรายละเอียด"].filter(Boolean).join(" ");
  const wh = first.w && first.h ? ' width="' + first.w + '" height="' + first.h + '"' : ' width="640" height="640"';
  return '<div role="listitem" id="field-' + esc(ev.slug) + '" data-date="' + esc(ev.date) + '"><a class="rc" href="' + esc(ev.url) + '" aria-label="' + esc(label) + '" style="text-decoration:none">'
    + '<span class="im"><img' + wh + ' loading="lazy" decoding="async" src="' + esc(first.url) + '" alt="" style="' + PHOTO_LOOK + '"><span class="badge">' + n + ' รูป</span></span> '
    + '<span class="d">' + esc(when) + '</span> <span class="t">' + esc(name) + "</span>" + (facts ? ' <span class="f">' + esc(facts) + "</span>" : "") + "</a></div>";
}
export function renderFieldNotes(html, cards) {
  if (!cards || !cards.length) return html;
  const sec = section(html, "runs");
  if (!sec) return html;
  const rail = sec.text.match(/(<div class="rail"[^>]*>)([\s\S]*?)(<\/div><div class="more">)/);
  if (!rail) return html;
  const items = [...rail[2].matchAll(/<div role="listitem" id="([^"]+)" data-date="(\d{4}-\d{2}-\d{2})">[\s\S]*?<\/button><\/div>/g)];
  if (!items.length || items.map((m) => m[0]).join("") !== rail[2]) return html; // the static rail no longer looks as expected
  const mine = cards.filter((c) => c.photos && c.photos.length).map((c) => ({ date: c.date, html: fieldCard(c), key: c.slug }));
  const keys = new Set(mine.map((m) => m.key));
  const old = items.filter((m) => !keys.has(m[1])).map((m) => ({ date: m[2], html: m[0] }));
  const all = [...mine, ...old].sort((a, b) => b.date.localeCompare(a.date)).slice(0, FIELD_SHOWN);
  const s = sec.text.replace(rail[0], () => rail[1].replace(/aria-label="[^"]*"/, 'aria-label="นัดวิ่งที่ผ่านมา ' + all.length + ' ครั้ง"') + all.map((a) => a.html).join("") + rail[3]);
  return html.slice(0, sec.start) + s + html.slice(sec.end);
}

/** Whole homepage. list = upcoming published events (soonest first); show = ?show= value; cards = Community cards from /admin. */
export function renderHome(html, list, now, show, cards) {
  html = renderFieldNotes(html, cards);
  html = renderClubs(html, show === "none" ? [] : list.filter((ev) => isOther(ev) && Date.parse(ev.showUntil) > now));
  const sec = section(html, "next");
  if (!sec) return html;
  const staticUntil = Date.parse((sec.text.match(/<section id="next"[^>]*\sdata-until="([^"]*)"/) || [])[1] || "");
  let out = null;
  list = list.filter((ev) => !isOther(ev)); // the homepage Next Run is always a NORX run
  if (show === "none") out = emptyHomeSection(sec.text);
  else {
    const win = homeWinner(list, staticUntil, false, now);
    if (win) out = homeSection(sec.text, win);
    else if (show !== "open" && staticUntil && now > staticUntil) out = emptyHomeSection(sec.text);
  }
  if (out) html = html.slice(0, sec.start) + out + html.slice(sec.end);
  return pairOrderHtml(html);
}
/** Same reading order as pairOrder() in the browser (Codex QA round 1, P3-01): club strip first when NORX has no run,
 *  the strip has cards and the list answered. markUnavailable() runs later and only on an unreadable list, which leaves
 *  the strip hidden, so the order stays #next first there. */
export function pairOrderHtml(html) {
  const n = section(html, "next"), c = section(html, "clubs");
  if (!n || !c || n.end !== c.start) return html;
  const open = n.text.match(/<section id="next"([^>]*)>/), copen = c.text.match(/<section id="clubs"([^>]*)>/);
  const cls = ((open && open[1].match(/\sclass="([^"]*)"/)) || [])[1];
  const want = clubsFirst(cls, /\sdata-events=/.test(open ? open[1] : ""), copen && !/\shidden(\s|$|=)/.test(copen[1]));
  return want ? html.slice(0, n.start) + c.text + n.text + html.slice(c.end) : html;
}

/** Whole Events page: back-office cards first, ended hand-written cards hidden (mirrors events-live.mjs and the page's inline script). */
export function renderEvents(html, list, now, show) {
  const others = list.filter((ev) => isOther(ev) && Date.parse(ev.showUntil) > now);
  html = renderOthers(html, show === "none" ? [] : others);
  list = list.filter((ev) => !isOther(ev));
  const sec = section(html, "upcoming");
  if (!sec) return html;
  let s = sec.text, left = 0;
  s = s.replace(/<article class="event next" data-until="([^"]*)"([^>]*)>/g, (m, until, rest) => {
    const u = Date.parse(until);
    if (show === "none" || (u && now > u)) return /\shidden\b/.test(rest) ? m : '<article class="event next" data-until="' + until + '"' + rest + " hidden>";
    if (!/\shidden\b/.test(rest)) left++;
    return m;
  });
  const cards = show === "none" ? [] : list.filter((ev) => Date.parse(ev.showUntil) > now);
  if (cards.length) {
    const at = s.search(/<article class="event next"|<div class="first-time"|<div class="ev-none"/);
    if (at < 0) return html;
    s = s.slice(0, at) + cards.map((ev) => card(ev, hs).html).join("") + s.slice(at);
    left += cards.length;
  }
  if (!left) {
    s = s.replace(/<div class="ev-none"\s+hidden>/, '<div class="ev-none">').replace(/<section id="upcoming" class="([^"]*)"/, (m, cl) => '<section id="upcoming" class="' + (cl.includes("is-empty") ? cl : cl + " is-empty") + '"');
  }
  return html.slice(0, sec.start) + s + html.slice(sec.end);
}

/** Events page #others: runs other Chiang Rai groups organise (layout A, แมน 21 Dec 2026).
 *  24 Dec 2026: the section always shows; with no club runs the static line "ตอนนี้ยังไม่มีนัดวิ่ง…" stays, otherwise it is hidden. */
export function renderOthers(html, others) {
  const sec = section(html, "others");
  if (!sec || !others.length) return html;
  let s = one(sec.text, /<div class="others-list"><\/div>/, () => '<div class="others-list">' + others.map((ev) => otherCard(ev, hs).html).join("") + "</div>");
  s = s && one(s, /<p class="others-none">/, () => '<p class="others-none" hidden>');
  return s ? html.slice(0, sec.start) + s + html.slice(sec.end) : html;
}

/** Events page "กิจกรรมที่ผ่านมา" (#past): meetups from /admin whose day has ended, newest first (แมน, 22 Dec 2026).
 *  No past meetups: the section stays exactly as the static page (heading + Community button). */
export function renderPast(html, past) {
  if (!past || !past.length) return html;
  const sec = section(html, "past");
  if (!sec) return html;
  const rows = past.map((ev, i) => pastRow(ev, hs, i >= PAST_SHOWN).html).join("");
  const more = past.length > PAST_SHOWN ? '<button type="button" class="button ghost past-more">' + esc(pastMoreText(past.length - PAST_SHOWN)) + "</button>" : "";
  const s = one(sec.text, /(<h2>[^<]*<\/h2>)/, (m, h2) => h2 + '<p class="past-lead">' + esc(PAST_LEAD) + '</p><div class="past-list">' + rows + "</div>" + more);
  return s ? html.slice(0, sec.start) + s + html.slice(sec.end) : html;
}
const eventsPage = (html, list, now, show, past) => renderPast(renderEvents(html, list, now, show), past);

const PAGES = { "/": renderHome, "/events/": eventsPage, "/community/": (html, list, now, show, extra) => renderCommunity(html, extra) };

/** Worker route for "/", "/events/" and "/community/" (run_worker_first). Returns null for any other path. */
export async function livePageFetch(request, env, now = Date.now()) {
  const url = new URL(request.url);
  const render = PAGES[url.pathname];
  if (!render) return null;
  if (request.method !== "GET" || !env.ASSETS) return env.ASSETS ? env.ASSETS.fetch(request) : null;
  // Ask the asset server for the whole page (no If-None-Match), since the body changes below.
  const asset = await env.ASSETS.fetch(new Request(url.toString(), { method: "GET", headers: { Accept: "text/html" } }));
  if (asset.status !== 200 || !(asset.headers.get("Content-Type") || "").includes("text/html")) return env.ASSETS.fetch(request);
  const html = await asset.text();
  const show = url.searchParams.get("show");
  // Community page: only the after-meetup cards from /admin; if they can't be read the static page goes out as it is.
  if (url.pathname === "/community/") {
    let cards = [];
    if (env.EVENTS_DB) { try { cards = await publicCommunity(env.EVENTS_DB, now); } catch { cards = []; } }
    let out = html;
    try { out = render(html, [], now, show, cards); } catch { out = html; }
    return page(out, asset);
  }
  let list = [];
  if (show !== "none") {
    // No binding, no table or a read error: the run list is unknown, not empty (Data Contract P0-02, 23 Dec 2026).
    // The static page goes out with its "no next run" box saying the list could not be loaded; events-live.mjs still
    // tries in the browser and puts the normal wording back when the list answers.
    if (!env.EVENTS_DB) list = null;
    else { try { list = await publicList(env.EVENTS_DB, now); } catch { list = null; } }
  }
  // Past meetups for the Events page, Community cards for the homepage's Field notes; if they can't be read, that part
  // stays as the static page.
  let past = [];
  if (url.pathname === "/events/" && env.EVENTS_DB) { try { past = await publicPast(env.EVENTS_DB, now); } catch { past = []; } }
  if (url.pathname === "/" && env.EVENTS_DB) { try { past = await publicCommunity(env.EVENTS_DB, now); } catch { past = []; } }
  if (list && wantsOthersDemo(url)) list = [...list, OTHERS_DEMO];
  // Running Routes (2 Jan 2027): routes hidden in /admin leave the homepage map, counts and Start here row. Without the
  // tables every route shows, as in the static page; a read error keeps the static part.
  let routes = null;
  if (url.pathname === "/") { try { routes = (await routeState(env.EVENTS_DB)).routes; } catch { routes = null; } }
  const withRoutes = (h) => (routes ? liveRoutes(h, routes) : h);
  let out = html;
  if (list) { try { out = render(html, list, now, show, past); } catch { out = html; } out = withRoutes(out); }
  else if (list === null) {
    // P0-02 SSR (Codex QA on a8b57d2, 23 Dec 2026): the run list is unknown, so the page is drawn as the empty state
    // would be (ended hand-written runs hidden, the "no next run" box shown, homepage section named by that box), with
    // the box saying the list could not be loaded. A hand-written run that has not ended stays, as it would anyway.
    try { out = render(html, [], now, show, past); } catch { out = html; }
    return page(markUnavailable(withRoutes(out)), asset, "no-store");
  }
  if (!list) out = withRoutes(out);
  return page(out, asset);
}
/** The run list could not be read: the "no next run" boxes of the homepage (#next .fn-none) and the Events page
 *  (#upcoming .ev-none) say so instead of saying there is no run, and the section carries data-events="unavailable".
 *  Only the wording and the mark change here; which parts show is decided by render() with an empty list first. */
export function markUnavailable(html) {
  let s = html;
  s = s.replace(/(<p class="fn-none-t"[^>]*>)([^<]*)(<\/p>)/, (m, a, t, b) => (t.trim() === NONE_TEXT ? a + UNAVAILABLE_TEXT + b : m));
  s = s.replace(/(<div class="ev-none"[^>]*><p>)([^<]*)(<\/p>)/, (m, a, t, b) => (t.trim() === NONE_TEXT ? a + UNAVAILABLE_TEXT + b : m));
  // Run Clubs (25 Dec 2026, P0-02 for #others): the section always shows, so its "no club runs" line says the list could
  // not be loaded instead. The homepage club strip stays hidden (it claims nothing when it is not there).
  s = s.replace(/(<p class="others-none"[^>]*>)([^<]*)(<\/p>)/, (m, a, t, b) => (t.trim() === OTHERS_NONE_TEXT ? a + UNAVAILABLE_TEXT + b : m));
  s = s.replace(/<section id="(next|upcoming|others)"/g, '<section id="$1" data-events="unavailable"');
  return s;
}
/** Homepage Running Routes parts from the live route list; the page stays as it was where it no longer looks as expected. */
export function liveRoutes(html, routes) {
  let out = html;
  const sec = section(out, "routes");
  if (sec) out = out.slice(0, sec.start) + routesSection(routes) + out.slice(sec.end);
  const row = /<li><a href="\/routes\/" data-internal><span class="hf-n"[\s\S]*?<\/li>/;
  if (row.test(out)) out = out.replace(row, routes.some((r) => r.visible) ? startRow(routes) : "");
  return out;
}
function page(out, asset, cache = "public, max-age=60") {
  const headers = new Headers(asset.headers);
  headers.delete("ETag"); headers.delete("Content-Length");
  headers.set("Cache-Control", cache);
  return new Response(out, { status: 200, headers });
}
