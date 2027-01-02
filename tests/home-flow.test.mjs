// [Claude] 1 Jan 2027 (แมน "ใช้ทั้งชุด"): homepage flow (mockup D) and Events tabs (mockup E).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const NO_ARROWS = (s) => assert.doesNotMatch(s, /[→←↗↘↓↑➜➔]/, "no arrow signs (แมน 16 Dec)");

test("homepage: Start here has five ways in, named like the menu, right under the hero", () => {
  const s = read("index.html");
  const hero = s.indexOf('<section class="fh3"'), start = s.indexOf('<section id="start"'), pair = s.indexOf('<div class="pair">');
  assert.ok(hero > 0 && hero < start && start < pair, "hero, then Start here, then the runs");
  const sec = s.slice(start, s.indexOf("</section>", start));
  assert.deepEqual([...sec.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]), ["/routes/", "/events/races/", "#shop", "/journal/", "/events/clubs/"]); // Routes took Community's row (2 Jan 2027)
  assert.doesNotMatch(sec, /จัด/, "no จัด (แมน 24 Dec)"); NO_ARROWS(sec);
});

test("homepage: Race Calendar teaser starts hidden and is filled from the races list", () => {
  const s = read("index.html");
  assert.match(s, /<section id="races" class="hf-races" aria-labelledby="races-h" hidden>/);
  assert.match(s, /<a class="hf-btn" href="\/events\/races\/" data-internal>ดู Race Calendar ทั้งหมด<\/a>/);
  const js = read("assets/editorial/home-flow.js");
  assert.match(js, /fetch\("\/api\/events\/races"/);
  assert.match(js, /registrationStatus !== "closed"/, "closed races stay off the homepage");
  assert.match(js, /registrationDeadline\)\.slice\(0, 10\) < t/, "a passed deadline counts as closed");
  assert.match(js, /slice\(0, 3\)/, "three at most");
});

test("homepage: one Community band, the page chat is the one filled button; old sections moved out", () => {
  const s = read("index.html");
  const a = s.indexOf('<section id="community-band"'), band = s.slice(a, s.indexOf("</section>", a));
  assert.match(band, /<a class="hf-btn light" href="https:\/\/www\.facebook\.com\/profile\.php\?id=61587303667289" target="_blank" rel="noopener noreferrer">เปิดเพจ NORX<\/a>/);
  assert.equal((band.match(/class="hf-btn/g) || []).length, 1, "one primary button");
  assert.match(band, /<ul class="hf-chan"><li><a href="https:\/\/m\.me\/ch\/C6phq7TGD6VEKGU5\/" target="_blank" rel="noopener noreferrer">/, "NORX Community chat link from แมน, no tracking query");
  assert.match(band, /href="https:\/\/www\.facebook\.com\/share\/g\/1Cf2N627q4\/"/, "Facebook group link from แมน, no tracking query");
  assert.doesNotMatch(band, /send_source|mibextid/);
  for (const gone of ['id="from-theong"', 'class="sec c2-how"', '<section id="runs"', '<section id="about"', '<nav class="jump"']) assert.ok(!s.includes(gone), gone);
  for (const id of ["community", "how", "how-to-order", "about", "roots", "movement", "runs"]) assert.match(s, new RegExp('id="' + id + '" class="norx-alias"'), "old link #" + id + " still lands");
  NO_ARROWS(band);
});

test("Events: tabs Upcoming Runs · Race Calendar · Past Runs on both pages; Run Clubs waits for a club", () => {
  for (const f of ["events/index.html", "events/races/index.html"]) {
    const s = read(f), nav = s.slice(s.indexOf('<nav class="ev-tabs"'), s.indexOf("</nav>", s.indexOf('<nav class="ev-tabs"')));
    assert.deepEqual([...nav.matchAll(/>([^<]+)<\/a>/g)].map((m) => m[1]), ["Upcoming Runs", "Race Calendar", "Past Runs", "Run Clubs"], f);
    assert.match(nav, /data-tab-clubs hidden>Run Clubs/, f);
    assert.equal((nav.match(/aria-current/g) || []).length, 1, f);
    assert.match(s, /<script src="\/events\/events-tabs\.js" defer><\/script>/, f);
  }
  assert.match(read("events/races/index.html"), /<a href="\/events\/races\/" aria-current="page">Race Calendar<\/a>/);
  assert.match(read("events/index.html"), /<details class="ft-fold"><summary>วิ่งกับ NORX ครั้งแรก\?<\/summary>/);
  assert.match(read("events/events-tabs.js"), /j\.clubs\.length\) clubs\.hidden = false/);
});

test("homepage footer does not repeat the page chat button under the community band, but keeps the slip notice", () => {
  const foot = read("index.html").split('<footer class="ft">')[1];
  assert.doesNotMatch(foot.split('<nav class="fnav"')[0], />เปิดเพจ NORX<\/a>/);
  assert.match(foot, /ยืนยันคำสั่งซื้อโดยส่งชื่อและสลิปทาง/);
});

test("Run Clubs menu and footer links hide until a club exists", () => {
  const js = read("assets/editorial/run-clubs-links.js");
  assert.match(js, /\/api\/events\/clubs/);
  assert.match(js, /#norx-menu, footer/);
  assert.doesNotMatch(js, /closest\("li"\)/, "must not hide the whole Events item in the menu (Codex P2)");
  for (const p of ["index.html", "community/index.html", "story/index.html", "events/index.html", "events/races/index.html", "journal/shell.html", "home-terrain/index.html", "woven-stride/index.html"])
    assert.match(read(p), /<script src="\/assets\/editorial\/run-clubs-links\.js" defer><\/script>/, p);
  assert.doesNotMatch(read("events/clubs/index.html"), /run-clubs-links\.js/);
});
