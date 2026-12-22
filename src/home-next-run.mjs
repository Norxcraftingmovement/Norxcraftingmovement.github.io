// [Claude] First HTML of the homepage (/) and the Events page (/events/) shows the current run, not a hand-written one that ended.
// Why: link previews, Google and slow phones read the first HTML before events-live.mjs runs (18 Dec 2026: "/" still said MOVE KIDS 13 Dec).
// How: the Worker takes the static page and writes the back-office event into it with the same words and layout as events-live.mjs
// (shared module events/event-view.mjs). If anything is missing or the database can't be read, the static page goes out unchanged.
import { longDate, cta, homeRows, safeUrl, card, homeWinner, titleFit, pastRow, PAST_SHOWN, PAST_LEAD, pastMoreText, isOther, otherCard } from "../events/event-view.mjs";
import { publicList, publicPast, publicCommunity } from "./event-catalog.mjs";
import { renderCommunity } from "./event-community.mjs";
import { AFTER_DEMO, wantsAfterDemo } from "./after-demo.mjs"; // TEST ONLY branch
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

/** Whole homepage. list = upcoming published events (soonest first); show = ?show= value. */
export function renderHome(html, list, now, show) {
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
  return out ? html.slice(0, sec.start) + out + html.slice(sec.end) : html;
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

/** Events page #others: runs other Chiang Rai groups organise (layout A, แมน 21 Dec 2026). Hidden while there are none. */
export function renderOthers(html, others) {
  const sec = section(html, "others");
  if (!sec || !others.length) return html;
  let s = one(sec.text, /<div class="others-list"><\/div>/, () => '<div class="others-list">' + others.map((ev) => otherCard(ev, hs).html).join("") + "</div>");
  s = s && one(s, /(<section id="others"[^>]*?)\shidden>/, (m, a) => a + ">");
  if (!s) return html;
  const out = html.slice(0, sec.start) + s + html.slice(sec.end);
  return one(out, /<a href="#others" data-others hidden>/, () => '<a href="#others" data-others>') || out;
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
    if (wantsAfterDemo(url)) cards = AFTER_DEMO[url.searchParams.get("demo")];
    let out = html;
    try { out = render(html, [], now, show, cards); } catch { out = html; }
    return page(out, asset);
  }
  let list = [];
  if (show !== "none") {
    try { list = env.EVENTS_DB ? await publicList(env.EVENTS_DB, now) : []; }
    catch { list = null; } // database not readable: send the static page as it is; events-live.mjs still tries in the browser
  }
  // Past meetups for the Events page; if they can't be read, the section stays as the static page.
  let past = [];
  if (url.pathname === "/events/" && env.EVENTS_DB) { try { past = await publicPast(env.EVENTS_DB, now); } catch { past = []; } }
  if (list && wantsOthersDemo(url)) list = [...list, OTHERS_DEMO];
  let out = html;
  if (list) { try { out = render(html, list, now, show, past); } catch { out = html; } }
  return page(out, asset);
}
function page(out, asset) {
  const headers = new Headers(asset.headers);
  headers.delete("ETag"); headers.delete("Content-Length");
  headers.set("Cache-Control", "public, max-age=60");
  return new Response(out, { status: 200, headers });
}
