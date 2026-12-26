// Event system round 1: show events made in /admin on the Events page (#upcoming) and in the homepage Next Run (#next).
// Hand-written cards stay as they are; events from the back office are added in front of them, soonest first.
// The Worker (src/home-next-run.mjs) writes the same content into the first HTML; this script refreshes it.
// If the list can't be read, the page stays as the first HTML. A good answer with no NORX run shows the "no next run" box.
import { longDate, practice, cta, homeRows, safeUrl, card as cardWith, homeWinner, titleFit, isOther, otherCard, clubCard, CLUBS_SHOWN, NONE_TEXT, UNAVAILABLE_TEXT, STALE_TEXT, OTHERS_NONE_TEXT, clubShareUrl, clubOg, clubStory } from "./event-view.mjs";
const h = (tag, attrs = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v); n.append(...kids.filter((k) => k !== null && k !== undefined && k !== "")); return n; };
const show = new URLSearchParams(location.search).get("show");
const API = (document.documentElement.dataset.eventsApi || "/api/events/list") + (new URLSearchParams(location.search).get("demo") === "others" ? "?demo=others" : "");
const card = (ev) => cardWith(ev, h);

function eventsPage(list) {
  const up = document.getElementById("upcoming"); if (!up) return;
  // The Worker may already have put back-office cards in the first HTML: take them out and add fresh ones (soonest first),
  // so a card is never shown twice and its sign-up count is current.
  for (const c of up.querySelectorAll('.event.next[data-source="back-office"]')) c.remove();
  const anchor = up.querySelector(".event.next, .first-time, .ev-none");
  for (const ev of list) up.insertBefore(card(ev), anchor);
  const visible = [...up.querySelectorAll(".event.next")].filter((c) => !c.hidden && Date.parse(c.dataset.until || "") > Date.now());
  for (const c of up.querySelectorAll(".event.next")) if (!visible.includes(c)) c.hidden = true;
  const none = up.querySelector(".ev-none");
  if (visible.length) { if (none) none.hidden = true; up.classList.remove("is-empty"); }
  // 22 Dec 2026 (audit FE-002): no run left after a good answer, e.g. one taken out in /admin after the page was made:
  // show the same "no next run" box the page shows when there is nothing.
  else { if (none) none.hidden = false; up.classList.add("is-empty"); }
}

// The homepage showed a back-office run that the list no longer has (taken out in /admin): show its "no next run" box.
function homeGone(n) {
  n.classList.add("is-empty"); n.setAttribute("aria-labelledby", "next-none-h"); delete n.dataset.slug;
  const t = n.querySelector("#next-h"); if (t) t.hidden = true;
  const none = n.querySelector(".fn-none"); if (none) none.hidden = false;
}

// Runs other groups organise go in #others (layout A, แมน 21 Dec 2026); the section stays hidden while there are none.
const clubRuns = new Map(); // slug -> club run, for the share sheet
let ownerChecked = false; // the owner's link pictures are checked once per page view
function othersPage(list) {
  const sec = document.getElementById("others"), box = sec && sec.querySelector(".others-list"); if (!box) return;
  box.replaceChildren(...list.map((ev) => otherCard(ev, h)));
  clubRuns.clear(); for (const ev of list) clubRuns.set(ev.slug, ev);
  // A link to one club run (/events/#club-<slug>, from the homepage card or a shared link) lands on its card once it is drawn.
  // The hash is read as it is (no decoding): anything that isn't a plain club link is ignored, so a broken one never
  // turns a good answer into a failed refresh (Codex QA P3, 26 Dec 2026: "#club-50%").
  const want = String(location.hash || "");
  if (/^#club-[a-z0-9-]{3,60}$/.test(want)) {
    const t = document.getElementById(want.slice(1));
    if (t && typeof t.scrollIntoView === "function") (typeof requestAnimationFrame === "function" ? requestAnimationFrame : (f) => f())(() => t.scrollIntoView({ block: "start" }));
  }
  ownerPictures(list);
  // 24 Dec 2026 (แมน "เริ่มรอบข้อ 3"): the section always shows, so "Run Clubs" links never land on nothing;
  // with no club runs it says so in one line.
  const none = sec.querySelector(".others-none"); if (none) none.hidden = !!list.length;
}

// Homepage strip of club runs under Next Run (batch 2): same cards as the Worker writes, hidden when there are none.
function clubsStrip(list) {
  const sec = document.getElementById("clubs"), box = sec && sec.querySelector(".clubs-list"); if (!box) return;
  box.replaceChildren(...list.slice(0, CLUBS_SHOWN).map((ev) => clubCard(ev, h)));
  sec.hidden = !list.length;
}

function homepage(ev) {
  const n = document.getElementById("next"); if (!n) return;
  const c = ev.content;
  n.dataset.until = ev.showUntil; n.classList.remove("is-empty"); n.setAttribute("aria-labelledby", "next-h");
  n.dataset.slug = ev.slug;
  const none = n.querySelector(".fn-none"); if (none) none.hidden = true;
  const img = n.querySelector(".pic img");
  const pic = n.querySelector(".pic"), title = n.querySelector("#next-h");
  if (title) {
    title.textContent = c.title;
    // Size numbers for the big name on a computer (see titleFit in event-view.mjs).
    for (const kv of titleFit(c.title).split(";")) { const i = kv.indexOf(":"); title.style.setProperty(kv.slice(0, i), kv.slice(i + 1)); }
  }
  // แมน (16 Dec 2026): with a poster, the card looks like the MOVE KIDS card: the picture fills the 4:5 photo box
  // and the big event name sits on it, as the homepage sheet styles it. Only the picture changes.
  // The homepage picture ("รูปหน้าแรก") is used when the back office has one; otherwise the poster.
  const picture = ev.cover || ev.poster;
  if (img && picture) {
    img.removeAttribute("srcset"); img.removeAttribute("sizes");
    img.src = picture; img.alt = (ev.cover ? "ภาพ " : "โปสเตอร์ ") + c.title;
    if (pic) pic.classList.add("has-poster");
    // แมน (18 Dec 2026): a poster has its own words, so the big name laid over it clashes (on phones the name sits
    // on the picture). With a poster only (no homepage picture), the name goes above the picture as a normal heading.
    // A homepage picture ("รูปหน้าแรก") keeps the big name on it, like MOVE KIDS.
    if (!ev.cover && title && pic) {
      const box = pic.querySelector(".im"); if (box) pic.insertBefore(title, box);
      pic.classList.add("poster-only");
      const imp = { position: "static", left: "auto", right: "auto", top: "auto", bottom: "auto", "mix-blend-mode": "normal", "text-shadow": "none",
        "overflow-wrap": "anywhere", "text-wrap": "balance" };
      // The phone layout lays the name over the picture in white; give it the normal heading look there.
      if (matchMedia("(max-width: 1023px)").matches) Object.assign(imp, { color: "#161512", "font-size": "clamp(30px, 8vw, 56px)", "line-height": "1.1",
        "letter-spacing": "-0.02em", margin: "0 0 16px", padding: "0 20px" });
      for (const [k, v] of Object.entries(imp)) title.style.setProperty(k, v, "important");
    }
  } else {
    // No poster: no photo, and the event name becomes a normal heading above the details (not the big name, which needs a picture under it).
    if (img) { const box = img.closest(".im") || img; box.hidden = true; box.style.display = "none"; box.classList.add("no-poster"); img.removeAttribute("srcset"); img.removeAttribute("src"); img.alt = ""; }
    if (title && pic) {
      pic.before(title);
      // The homepage sheet sets this heading's size, column and side offsets with !important, so these must be important too.
      const imp = { position: "static", left: "auto", right: "auto", top: "auto", bottom: "auto", "grid-column": "1 / -1", "grid-row": "2", "font-size": "clamp(30px, 6vw, 56px)",
        "line-height": "1.1", "letter-spacing": "-0.02em", "overflow-wrap": "anywhere", "text-wrap": "balance", margin: "12px 0 0", padding: "0 20px", "mix-blend-mode": "normal" };
      for (const [k, v] of Object.entries(imp)) title.style.setProperty(k, v, "important");
      const info = n.querySelector(".info"); if (info) info.style.gridRow = "3";
    }
    if (pic) { pic.classList.add("no-poster"); pic.style.display = "none"; }
  }
  const when = n.querySelector(".when"); if (when) when.textContent = longDate(c.date);
  const lines = n.querySelector("dl.lines");
  if (lines) {
    const rows = homeRows(ev);
    lines.replaceChildren(...rows.map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, v))));
  }
  const act = n.querySelector(".info .act");
  if (act) {
    const main = act.querySelector("a.btn"); if (main) { main.href = ev.url; main.textContent = cta(ev); }
    const map = act.querySelector("a.arrow"), u = safeUrl(c.mapUrl); if (map) { if (u) map.href = u; else map.remove(); }
  }
}

// "กิจกรรมที่ผ่านมา" (#past, written by the Worker): the button shows the older meetups and goes away.
const pastMore = document.querySelector("#past .past-more");
if (pastMore) pastMore.addEventListener("click", () => {
  const rows = [...document.querySelectorAll("#past .event.past[hidden]")];
  for (const r of rows) r.hidden = false;
  pastMore.remove();
  const link = rows[0] && rows[0].querySelector("a");
  if (link) link.focus({ preventScroll: true });
});

// Data Contract P0-02 (Phase 3 handover and stale-snapshot follow-up, 23 Dec 2026). Homepage #next and Events #upcoming
// share one rule: only a good answer from the run list may say "no next run" or pass for the current list.
// - A good answer (200 with a list) clears every mark below and puts the normal wording back (answered).
// - A failed refresh (a 503, a network error, a 200 without a usable list) keeps what the page shows but never as current:
//   an empty section says the list could not be loaded; runs still on the page get a visible note above them (refreshFailed).
const STALE_STYLE = "margin:0 0 16px;padding:10px 14px;background:#EEEAE1;color:#161512;font-size:15px;line-height:1.5;border-radius:6px";
function answered() {
  for (const sec of document.querySelectorAll("[data-events]")) {
    sec.removeAttribute("data-events");
    for (const p of sec.querySelectorAll(".fn-none-t, .ev-none > p")) if (p.textContent.trim() === UNAVAILABLE_TEXT) p.textContent = NONE_TEXT;
    for (const p of sec.querySelectorAll(".others-none")) if (p.textContent.trim() === UNAVAILABLE_TEXT) p.textContent = OTHERS_NONE_TEXT;
    for (const note of sec.querySelectorAll(".ev-stale")) note.remove();
  }
}
function unavailable(sec, sel, none = NONE_TEXT) {
  sec.setAttribute("data-events", "unavailable");
  for (const p of sec.querySelectorAll(sel)) if (p.textContent.trim() === none) p.textContent = UNAVAILABLE_TEXT;
}
function stale(sec, at, place) {
  if (sec.getAttribute("data-events") !== "unavailable") sec.setAttribute("data-events", "stale");
  if (sec.querySelector(".ev-stale")) return;
  const note = h("p", { class: "ev-stale", role: "status", style: STALE_STYLE }, STALE_TEXT);
  if (at && place === "before") at.before(note); else (at || sec).prepend(note);
}
function refreshFailed() {
  const n = document.getElementById("next");
  if (n) { if (n.classList.contains("is-empty")) unavailable(n, ".fn-none-t"); else stale(n, n.querySelector(".info"), "prepend"); }
  const up = document.getElementById("upcoming");
  if (up) {
    const first = [...up.querySelectorAll(".event.next")].find((c) => !c.hidden);
    if (first) stale(up, first, "before"); else unavailable(up, ".ev-none > p");
  }
  // Run Clubs (25 Dec 2026): club cards still on the page get the same note; with none, the "no club runs" line says the
  // list could not be loaded. The homepage strip only shows with cards, so it only ever gets the note.
  const others = document.getElementById("others");
  if (others) {
    const list = others.querySelector(".others-list");
    if (list && list.children.length) stale(others, list, "before"); else unavailable(others, ".others-none", OTHERS_NONE_TEXT);
  }
  const clubs = document.getElementById("clubs");
  if (clubs && !clubs.hidden) { const list = clubs.querySelector(".clubs-list"); if (list && list.children.length) stale(clubs, list, "before"); }
}

if (show !== "none") {
  try {
    const r = await fetch(API, { cache: "no-store" });
    // A failed refresh (e.g. a 503) keeps what the Worker already wrote; only a good answer may clear cards (Codex review on #97).
    if (!r.ok) throw new Error("events list " + r.status);
    // A 200 without a usable list is not an empty calendar either.
    const data = await r.json();
    if (!data || !Array.isArray(data.events)) throw new Error("events list unusable");
    const events = data.events;
    answered();
    const all = events.filter((e) => Date.parse(e.showUntil) > Date.now());
    othersPage(all.filter(isOther));
    clubsStrip(all.filter(isOther));
    const list = all.filter((e) => !isOther(e));
    // A good answer is the current list, also when it is empty (audit FE-002, 22 Dec 2026): a failed answer never gets here.
    eventsPage(list);
    // Homepage: a back-office event wins only when the hand-written Next Run has ended or comes later.
    const n = document.getElementById("next");
    const win = n && homeWinner(list, Date.parse(n.dataset.until || ""), n.classList.contains("is-empty"), Date.now());
    if (win) homepage(win);
    else if (n && n.dataset.slug && !list.some((e) => e.slug === n.dataset.slug)) { if (list.length) homepage(list[0]); else homeGone(n); }
  } catch { refreshFailed(); /* keep what the page shows, marked as not current */ }
}

// [Claude] 26 Dec 2026: a club run's poster opens whole on this page (tap the small picture), and the "ส่งนัดวิ่ง" form
// loads only when someone opens it.
document.addEventListener("click", (e) => {
  const t = e.target.closest && e.target.closest("[data-poster]");
  if (!t) return;
  const src = t.getAttribute("data-poster");
  if (!/^\/media\/events\/e\/[a-z0-9-]+\/poster$/.test(src || "")) return;
  let d = document.getElementById("poster-view");
  if (!d) {
    d = document.createElement("dialog"); d.id = "poster-view"; d.className = "poster-view"; d.setAttribute("aria-labelledby", "pv-title");
    d.innerHTML = '<div class="pv-in"><div class="pv-top"><b id="pv-title">โปสเตอร์</b><button type="button" class="pv-close">ปิด</button></div><img alt=""></div>';
    d.querySelector(".pv-close").addEventListener("click", () => d.close());
    d.addEventListener("click", (ev) => { if (ev.target === d) d.close(); });
    d.addEventListener("close", () => { const back = d._from; if (back && back.isConnected) back.focus(); });
    document.body.append(d);
  }
  const name = (t.getAttribute("aria-label") || "").replace(/^ดูโปสเตอร์ /, "");
  d.querySelector("#pv-title").textContent = name ? "โปสเตอร์ " + name : "โปสเตอร์";
  const img = d.querySelector("img"); img.src = src; img.alt = name ? "โปสเตอร์ " + name : "โปสเตอร์";
  d._from = t;
  if (typeof d.showModal === "function") d.showModal(); else window.open(src, "_blank", "noopener");
  d.querySelector(".pv-close").focus();
});
const srOpen = document.getElementById("sr-open");
async function openSend() {
  if (!srOpen || srOpen.disabled) { const box = document.getElementById("sr-box"); if (box && box.firstElementChild) box.scrollIntoView({ block: "start" }); return; }
  srOpen.disabled = true;
  try { const m = await import("./submit-run.mjs"); await m.openForm(); }
  catch { srOpen.disabled = false; }
}
if (srOpen) srOpen.addEventListener("click", openSend);
// [Claude] 26 Dec 2026 (แมน, mockup tabs 1-4): "ส่งนัดวิ่ง" links at the top of Local Run Clubs, in its empty line, in the
// footer and on the homepage all open the same form. On this page the link opens it in place; from another page the
// link carries ?send=1 so the form opens when this page loads.
document.addEventListener("click", (e) => {
  const a = e.target.closest && e.target.closest("a.send-jump");
  if (!a) return;
  e.preventDefault(); openSend();
});
if (new URLSearchParams(location.search).get("send") === "1") {
  history.replaceState(null, "", location.pathname + location.hash);
  openSend();
}

// ---------- sharing a club run (แมน, 26 Dec 2026, layout A): a link that shows the run's picture, or a story card ----------
// The picture behind the link is drawn and saved only in the owner's browser (events/share-og.mjs, same as a NORX run):
// for anyone else the first check stops it, so a visitor makes at most two small requests and draws nothing.
async function ownerPictures(list) {
  // Browser only (Codex QA P2, 26 Dec 2026): a page without a window, such as the jsdom checks, draws nothing.
  if (ownerChecked || !list.length || typeof window === "undefined" || !window.crypto?.subtle || typeof window.addEventListener !== "function") return;
  ownerChecked = true;
  const run = async () => {
    let og; try { og = await import("./share-og.mjs"); } catch { return; }
    for (const ev of list) {
      const r = await og.refresh(clubOg(ev)).catch(() => "error");
      if (r === "not-owner") return;
    }
  };
  const later = () => (window.requestIdleCallback ? window.requestIdleCallback(run, { timeout: 4000 }) : setTimeout(run, 1500));
  if (document.readyState === "complete") later(); else window.addEventListener("load", later, { once: true });
}
const touch = () => !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
function loadImg(src) { return new Promise((ok) => { if (!src) return ok(null); const im = new Image(); im.decoding = "async"; im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src; }); }
async function loadFonts() {
  const faces = [["NORX Thai", "/assets/fonts/NotoSansThai-Regular.woff2", "400"], ["NORX Thai", "/assets/fonts/NotoSansThai-Bold.woff2", "700"], ["NORX Arimo", "/assets/fonts/Arimo-Bold-latin.woff2", "700"]];
  await Promise.all(faces.map(async ([fam, url, weight]) => { try { const f = new FontFace(fam, `url(${url})`, { weight }); await f.load(); document.fonts.add(f); } catch { /* the phone's own font */ } }));
}
function canShareFiles() {
  try { return !!(navigator.canShare && navigator.share && navigator.canShare({ files: [new File([new Blob(["x"], { type: "image/jpeg" })], "x.jpg", { type: "image/jpeg" })] })); }
  catch { return false; }
}
let sheet = null;
function shareSheet() {
  if (sheet) return sheet;
  const d = document.createElement("dialog");
  d.className = "club-share"; d.setAttribute("aria-labelledby", "cs-title");
  d.innerHTML = `<div class="cs-in"><div class="cs-top"><h2 id="cs-title">แชร์นัดนี้</h2><button type="button" class="cs-close">ปิด</button></div>
<p class="cs-name"></p>
<div class="cs-pick"><button type="button" data-kind="link">ส่งลิงก์<small>LINE · Facebook · Messenger</small></button><button type="button" data-kind="story" disabled>การ์ดสตอรี่<small>IG / FB Story</small></button></div>
<button type="button" class="cs-save" hidden>บันทึกการ์ดนี้ลงเครื่อง</button>
<p class="cs-status" role="status" aria-live="polite"></p></div>`;
  document.body.append(d);
  d.querySelector(".cs-close").addEventListener("click", () => d.close());
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  d.addEventListener("close", () => { if (d._from && d._from.isConnected) d._from.focus(); });
  return (sheet = d);
}
document.addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest("[data-share-club]");
  if (!b) return;
  const slug = b.getAttribute("data-share-club");
  if (!/^[a-z0-9-]{3,60}$/.test(slug || "")) return;
  const ev = clubRuns.get(slug), d = shareSheet(), status = d.querySelector(".cs-status"), say = (t) => { status.textContent = t; };
  const url = location.origin + clubShareUrl(slug), title = ev ? ev.content.title : (b.closest(".event")?.querySelector("h3")?.textContent || "");
  d.querySelector(".cs-name").textContent = title;
  const linkBtn = d.querySelector('[data-kind="link"]'), storyBtn = d.querySelector('[data-kind="story"]'), saveBtn = d.querySelector(".cs-save");
  say(""); saveBtn.hidden = true; storyBtn.disabled = true;
  const files = canShareFiles() && touch();
  let story = null; // the story card, made when the sheet opens so a tap can share it at once
  const copy = () => { try { return navigator.clipboard.writeText(url).then(() => true, () => false); } catch { return Promise.resolve(false); } };
  linkBtn.onclick = async () => {
    if (touch() && navigator.share) {
      try { await navigator.share({ title, url }); say("ส่งลิงก์แล้ว"); } catch (er) { if (!er || er.name !== "AbortError") say((await copy()) ? "คัดลอกลิงก์แล้ว" : "คัดลอกเองได้จากลิงก์นี้: " + url); }
      return;
    }
    say((await copy()) ? "คัดลอกลิงก์แล้ว วางในแชทหรือโพสต์ได้เลย" : "คัดลอกเองได้จากลิงก์นี้: " + url);
  };
  const save = () => {
    if (!story) return;
    const a = document.createElement("a"); a.href = URL.createObjectURL(story); a.download = story.name;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
  storyBtn.onclick = async () => {
    if (!story) return;
    const copied = copy(); // the link for IG's link sticker, started inside the tap
    const tip = async () => ((await copied) ? " คัดลอกลิงก์ไว้แล้ว ในสตอรี่ IG แตะสติกเกอร์ลิงก์แล้วกดวางได้เลย" : "");
    if (!files) { save(); say("บันทึกรูปแล้ว เปิดแอปแล้วเลือกรูปนี้ได้เลย" + (await tip())); return; }
    try { await navigator.share({ files: [story] }); say("ส่งการ์ดแล้ว" + (await tip())); saveBtn.hidden = true; }
    catch (er) { saveBtn.hidden = false; say(er && er.name === "AbortError" ? "ยังไม่ได้ส่ง ถ้าในเมนูไม่มี Instagram กดบันทึกการ์ดลงเครื่อง แล้วเปิด IG เลือกรูปนี้" : "ส่งการ์ดไม่ได้ กดบันทึกการ์ดลงเครื่องแทนได้"); }
  };
  saveBtn.onclick = () => { save(); say("บันทึกรูปแล้ว เปิดแอปแล้วเลือกรูปนี้ได้เลย"); };
  d._from = b;
  if (typeof d.showModal === "function") d.showModal(); else d.setAttribute("open", "");
  if (!ev || !document.createElement("canvas").getContext) { storyBtn.querySelector("small").textContent = "ลองรีเฟรชหน้าอีกครั้ง"; return; }
  storyBtn.querySelector("small").textContent = "IG / FB Story";
  (async () => {
    try {
      const sc = await import("./share-card.mjs"), data = clubStory(ev, location.origin);
      const [, logo, poster] = await Promise.all([loadFonts(), loadImg("/assets/editorial/logo-white.png"), loadImg(data.poster)]);
      const cv = poster ? sc.drawPosterStory(data, logo, poster) : sc.drawTextCard("story", data, logo);
      const blob = await new Promise((ok) => cv.toBlob(ok, "image/jpeg", 0.92));
      if (!blob || d._from !== b) return;
      story = new File([blob], data.file + "-story.jpg", { type: "image/jpeg" });
      storyBtn.disabled = false;
    } catch { say("ทำการ์ดไม่สำเร็จ ลองส่งลิงก์แทนได้"); }
  })();
});
