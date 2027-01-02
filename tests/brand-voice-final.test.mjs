// [Claude] Brand Voice Final Revision (แมน, 22 Dec 2026): navigation words, Group Run words, Event words, Community words.
// Words are checked where they are written (pages and the event page maker). Made-up data only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderEventPage, WORDS, shareCard } from "../src/event-page.mjs";
import { card } from "../events/event-view.mjs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const PAGES = ["index.html", "events/index.html", "events/races/index.html", "events/clubs/index.html", "community/index.html", "story/index.html", "help/index.html", "home-terrain/index.html", "woven-stride/index.html", "cart/index.html", "src/event-page.mjs"];

test("menu and footer: the same Events ways on every page (Race Calendar and Run Clubs page added 30 Dec 2026), วิธีสั่งซื้อ everywhere (MOVE KIDS page left as it is)", () => {
  for (const p of PAGES) {
    const s = read(p), foot = s.slice(s.indexOf('<nav class="fnav"'));
    assert.match(foot, /<a href="\/events\/#upcoming" data-internal>Upcoming Runs<\/a><\/li><li><a href="\/events\/clubs\/" data-internal>Run Clubs<\/a><\/li><li><a href="\/routes\/" data-internal>Routes<\/a><\/li><li><a href="\/events\/races\/" data-internal>Race Calendar<\/a><\/li><li><a href="\/events\/#past" data-internal>Past Runs<\/a><\/li><li><a href="\/events\/\?send=1#send-run" data-internal>ส่งนัดวิ่ง<\/a><\/li><\/ul>/, p + " footer (ส่งนัดวิ่ง added 26 Dec 2026)");
    assert.match(foot, /<p class="h"><a href="\/events\/" data-internal>Events<\/a><\/p>/, p + " footer group name opens Events");
    const nav = foot.slice(0, foot.indexOf('<div class="ffollow">'));
    assert.ok(foot.indexOf('<div class="ffollow"><p class="h">Follow</p><p class="fsoc">') > 0 && foot.indexOf('<div class="ffollow">') < foot.indexOf("</nav>"), p + " socials sit in the link grid under Follow (แมน 25 Dec)");
    assert.doesNotMatch(nav, /ตะกร้า|Facebook|Instagram|ทักแชท|All Runs/, p + " footer groups hold only the menu's links");
    assert.doesNotMatch(s.slice(s.indexOf('<div class="fbot">')), /class="fsoc"/, p + " bottom line keeps only the logo and tagline");
    const soc = foot.slice(foot.indexOf('<p class="fsoc">'), foot.indexOf("</p>", foot.indexOf('<p class="fsoc">')));
    for (const [n, u] of [["Facebook", "facebook.com"], ["Instagram", "instagram.com/norx.craftingmovement/"], ["TikTok", "tiktok.com/@norx.craftingmovement"]]) assert.ok((soc.includes(u) || (n === "Facebook" && soc.includes("${PAGE_FB}"))) && soc.includes('aria-label="NORX บน ' + n + '"'), p + " social icon " + n);
    assert.ok((soc.match(/<svg /g) || []).length === 3, p + " three icons");
    assert.match(s, /<div class="msub"><a href="\/events\/#upcoming" data-internal>Upcoming Runs<\/a><a href="\/events\/clubs\/" data-internal>Run Clubs<\/a><a href="\/routes\/" data-internal>Routes<\/a><a href="\/events\/races\/" data-internal>Race Calendar<\/a><a href="\/events\/#past" data-internal>Past Runs<\/a><\/div>/, p + " menu");
    assert.doesNotMatch(s, /วิธีสั่งซื้อและจัดส่ง/, p);
  }
  assert.match(read("events/index.html"), /id="past"/, "the Past Runs link has a place to land");
});

test("homepage: Next Run words, no Next Run button on the photo when NORX has no run, All Runs and the page link stay", () => {
  const s = read("index.html");
  assert.doesNotMatch(s, /content:"Next run"|content:"NEXT RUN"/);
  assert.match(s, /\.fl:has\(#next\.is-empty\) \.fh \.go\{display:none\}/);
  const none = s.slice(s.indexOf('<div class="fn-none'), s.indexOf("</section>", s.indexOf('<div class="fn-none')));
  assert.match(none, /ตอนนี้ NORX ยังไม่มีนัดวิ่งครั้งถัดไป/);
  assert.match(none, /ติดตามนัดวิ่งครั้งต่อไปที่เพจ NORX/); assert.match(none, /data-internal>All Runs</);
  // 1 Jan 2027 (homepage flow): Start here replaces the shortcut row; its labels keep the menu's own names (แมน 24 Dec).
  for (const w of ["Running Routes", "Race Calendar", "Shop", "Journal"]) assert.match(s, new RegExp('<span class="hf-k">' + w + "</span>"), "shortcuts use the menu's own names (แมน 24 Dec)");
  assert.doesNotMatch(s, /เร็ว ?ๆ ?นี้/);
});

const ev = (o = {}, reg = {}) => ({ slug: "demo-run", url: "/events/demo-run/", startsAt: "2027-01-10T06:00:00+07:00", showUntil: "2027-01-10T23:59:59+07:00", past: false,
  content: { title: "นัดสมมติ", kind: "trail", date: "2027-01-10", meetTime: "05:45", startTime: "06:00", distanceKm: 10, fee: 0, place: "จุดนัดสมมติ", area: "เชียงราย", mapUrl: "https://maps.app.goo.gl/test", bringItems: ["water"], ...o },
  registration: { open: true, spotsLeft: null, closesAt: "2027-01-09T20:00:00+07:00", full: false, signedUp: 0, ...reg } });

test("Group Run: joining words, not practice words; the self-care tick keeps its meaning", () => {
  const html = renderEventPage(ev({ type: "practice" }));
  for (const w of ["ลงชื่อเข้าร่วม", "ข้อมูลผู้เข้าร่วม", "ก่อนออกวิ่ง", "ลงชื่อแล้ว เจอกัน!", "หมายเลขลงชื่อ", "วันวิ่งแจ้งชื่อกับทีม NORX ที่จุดนัดพบได้เลย",
    "เข้าใจว่าเป็นการวิ่งแบบดูแลตัวเอง และจะเตรียมของตามรายการนี้มาเอง", "ติดตามประกาศเปิดลงชื่อได้ทางเพจ NORX"]) assert.ok(html.includes(w), w);
  assert.doesNotMatch(html, /ซ้อม/, "no ซ้อม left on a Group Run page made from made-up data");
  assert.equal(WORDS.practice.closed, "ปิดลงชื่อแล้ว");
  assert.equal(shareCard(ev({ type: "practice" })).cta, "ลงชื่อเข้าร่วมที่เว็บ NORX");
  const reg = read("events/event-register.mjs");
  assert.ok(reg.includes('"กรุณาตรวจสอบข้อมูลและทำเครื่องหมายรับทราบในส่วนก่อนออกวิ่ง"'));
  assert.doesNotMatch(reg, /ซ้อม|ที่นั่ง/);
});

test("Event: details and sign-up words; full, closed and over states say what is true", () => {
  const html = renderEventPage(ev());
  for (const w of ["<dt>วันที่</dt>", "<dt>จุดนัดพบ</dt>", ">เปิดแผนที่</a>", "หมายเลขการสมัคร", "ติดตามประกาศเปิดรับสมัครได้ทางเพจ NORX"]) assert.ok(html.includes(w), w);
  assert.doesNotMatch(html, /วันจัด|เปิดแผนที่จุดนัด|ดูการรับสมัคร|เลขสมัคร</);
  assert.match(renderEventPage(ev({}, { open: false })), /<dd>ปิดรับสมัครแล้ว<\/dd>/);
  assert.match(renderEventPage(ev({}, { open: false, full: true })), /<dd>เต็มแล้ว<\/dd>/);
  assert.match(renderEventPage({ ...ev(), past: true }), /นัดนี้วิ่งกันไปเมื่อ/);
  assert.match(renderEventPage({ ...ev(), past: true }), /ตอนนี้ NORX ยังไม่มีนัดวิ่งครั้งถัดไป/);
  const h = (tag, attrs, ...kids) => tag + ":" + kids.flat().filter((k) => k !== null).join("|");
  assert.match(card(ev({ type: "practice" }, { open: false }), h), /ปิดลงชื่อแล้ว/);
  assert.match(card(ev({}, { open: false }), h), /ปิดรับสมัครแล้ว/);
  const reg = read("events/event-register.mjs");
  assert.ok(reg.includes('"ขออภัย ตอนนี้ผู้เข้าร่วมเต็มแล้ว ข้อมูลที่กรอกยังอยู่ แต่ไม่สามารถส่งได้"'));
});

test("Community: Woven Stride, NORX × JONGDEE, new lead; sections and สันกิ้งก่า 36K stay where they were", () => {
  const s = read("community/index.html");
  assert.match(s, /เปิดตัวเสื้อ Woven Stride ที่งานนี้/); assert.match(s, /NORX × JONGDEE/); assert.match(s, /เรื่องราวจากวันที่เราออกไปวิ่งด้วยกัน/);
  assert.doesNotMatch(s, /WOVEN STRIDES|NORX w\/ JONGDEE|ชวนทุกคนออกมาวิ่งด้วยกันในเชียงราย/);
  for (const w of ["Our Runs", "On the Trail", "Behind the Run", "Training Session", 'id="san-king-ka-36k"']) assert.ok(s.includes(w), w);
});
