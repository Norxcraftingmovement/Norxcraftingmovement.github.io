// [Claude] 1 Jan 2027. Codex web audit fixes on the website: race states (#08), shop address (#02), skip link (#16),
// Run Clubs tabs (#12), link labels (#13), og:url (#21, the part that needs no decision).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { regState, raceCardHtml, cleanRaces } from "../events/races/race-card.mjs";
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const race = (o) => cleanRaces([{ title: "งานทดสอบ", date: "2027-03-01", distances: [10], registrationUrl: "https://example.com/r", ...o }])[0];

test("#08 a closed race or one past its stated last day doesn't say ดูหน้าสมัคร", () => {
  const T = "2027-01-02";
  assert.equal(regState(race({ registrationStatus: "closed" }), T), "closed");
  assert.equal(regState(race({ registrationDeadline: "2026-12-31" }), T), "lapsed");
  assert.equal(regState(race({ registrationDeadline: "2027-01-02" }), T), "open");
  assert.equal(regState(race({}), T), "open");
  const closed = raceCardHtml(race({ registrationStatus: "closed" }), false, 0, T), lapsed = raceCardHtml(race({ registrationDeadline: "2026-12-31" }), false, 0, T), open = raceCardHtml(race({ registrationDeadline: "2027-02-01" }), false, 0, T);
  assert.match(closed, />ดูรายละเอียดงาน<\/a>/); assert.match(closed, /ปิดรับสมัครแล้ว/);
  assert.match(lapsed, />ดูรายละเอียดงาน<\/a>/); assert.match(lapsed, /เลยวันปิดรับที่แจ้งไว้ \(31 ธ\.ค\. 2026\) เช็กกับเจ้าของงานอีกครั้ง/);
  assert.match(open, />ดูหน้าสมัคร<\/a>/);
  for (const h of [closed, lapsed, open]) { assert.match(h, /aria-label="ระยะวิ่ง"/); assert.doesNotMatch(h, /ระยะที่เปิดรับ|ผู้จัด/); }
  assert.doesNotMatch(read("events/races/index.html"), /กดไปสมัครได้เลย/);
  const hf = read("assets/editorial/home-flow.js"); assert.match(hf, /งานในปฏิทิน/); assert.doesNotMatch(hf, /งานถัดไป ·/);
});
test("#02 the order carries the address only when it is sent by post", () => {
  assert.match(read("shop.js"), /address:deliveryMethod\(\)==='ship'\?\$\('address'\)\.value:''/);
});
test("#01 #09 #18 cart: each change re-reads the saved cart, other tabs follow, + stops at 99 with a note", () => {
  const s = read("shop.js");
  assert.match(s, /window\.addEventListener\('storage'/); assert.match(s, /function addQty\(p,sleeve,size,delta\)\{if\(!saveFailed\)loadCart\(\);/);
  assert.match(s, /สูงสุด '\+MAX_QTY\+' ตัวต่อรายการ หากต้องการมากกว่านี้ ทักเพจ NORX/);
  assert.doesNotMatch(s, /setQty\([^)]*qtyOf\([^)]*\)\+1\)/, "+ never adds to a stale number");
  assert.match(s, /function refreshCart\(\)\{if\(!CONFIG\|\|!ROUND\|\|saved\|\|saveFailed\)return;/, "a cart that couldn't be saved is not swapped for an older one (Codex #141)");
});
test("#16 #21 shop pages: skip link first, main takes focus, og:url = canonical", () => {
  for (const [f, u] of [["home-terrain/index.html", "/home-terrain/"], ["woven-stride/index.html", "/woven-stride/"], ["cart/index.html", "/cart/"]]) {
    const s = read(f), body = s.slice(s.indexOf("<body"));
    assert.match(body, /^<body[^>]*>\n<a class="norx-skip" href="#top">ข้ามไปเนื้อหา<\/a>/, f);
    assert.match(s, /<main class="wrap" id="top" tabindex="-1">/, f);
    assert.match(s, new RegExp('<meta property="og:url" content="https://norxcraftingmovement\\.com' + u.replace(/\//g, "\\/") + '">'), f);
    assert.match(s, new RegExp('<link rel="canonical" href="https://norxcraftingmovement\\.com' + u.replace(/\//g, "\\/") + '">'), f);
  }
});
test("#12 #17 Run Clubs keeps the Events tabs; its contact link is a 44 px line", () => {
  const s = read("events/clubs/index.html"), nav = s.slice(s.indexOf('<nav class="ev-tabs"'), s.indexOf("</nav>", s.indexOf('<nav class="ev-tabs"')));
  assert.deepEqual([...nav.matchAll(/>([^<]+)<\/a>/g)].map((m) => m[1]), ["Upcoming Runs", "Race Calendar", "Past Runs", "Run Clubs"]);
  assert.match(nav, /<a href="\/events\/clubs\/" aria-current="page">Run Clubs<\/a>/);
  assert.match(s, /<script src="\/events\/events-tabs\.js" defer><\/script>/);
  assert.match(s, /รวมคลับวิ่งในเชียงราย ดูวัน เวลา และจุดนัดของแต่ละคลับ/);
  assert.match(read("events/clubs/clubs.css"), /\.cb-chat\{[^}]*min-height:44px/);
});
test("#13 a link to the NORX Facebook page says it opens the page", () => {
  for (const f of ["index.html", "cart/index.html", "events/clubs/index.html", "journal/shell.html", "src/event-page.mjs", "src/journal-public.mjs"]) assert.doesNotMatch(read(f), />ทักแชทเพจ NORX<\/a>/, f);
  // 2 Jan 2027: Start here's Community row gave its place to Running Routes (แมน "ทำรอบนี้เลย"); the Community section keeps "เปิดเพจ NORX".
  assert.match(read("index.html"), /<a class="hf-btn light" href="https:\/\/www\.facebook\.com\/profile\.php\?id=61587303667289"[^>]*>เปิดเพจ NORX<\/a>/);
});
test("#15 #21 #22 แมน's picks (2 Jan): Admin exception written down, Journal list shares a picture, cart has the manifest and stays indexable", () => {
  assert.match(read("docs/DESIGN-SYSTEM.md"), /### Admin keeps its own look/);
  assert.match(read("src/journal-public.mjs"), /url: origin \+ "\/journal\/", share: origin \+ "\/assets\/og\/og-home-v2\.jpg"/);
  const c = read("cart/index.html"); assert.match(c, /<link rel="manifest" href="\/manifest\.webmanifest">/); assert.doesNotMatch(c, /noindex/);
});
