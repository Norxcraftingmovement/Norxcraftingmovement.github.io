// [Claude] Share button and share cards on event pages (แมน, 19 Dec 2026). All data made up.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "../src/events-worker.mjs";
import * as cat from "../src/event-catalog.mjs";
import { shareCard } from "../src/event-page.mjs";
import { wrapLines, fitLines, pieces, SIZES } from "../events/share-card.mjs";

const PROD = "https://norxcraftingmovement.com";
const NOW = Date.parse("2027-01-01T08:00:00+07:00");
function d1(s) {
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), first: async () => s.prepare(sql).get(...a) ?? null, all: async () => ({ results: s.prepare(sql).all(...a) }), run: async () => ({ meta: { changes: s.prepare(sql).run(...a).changes } }) });
  return { prepare: (sql) => st(sql) };
}
function setup() {
  const s = new DatabaseSync(":memory:"); s.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) {
    if (f.startsWith("0007")) continue;
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  }
  return { EVENTS_DB: d1(s), EVENTS_TEST_MODE: "1", EVENTS_REGISTRATION_OPEN: "0", REGISTRATION_LIMITER: { limit: async () => ({ success: true }) },
    MEDIA_BUCKET: { get: async () => null }, ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } };
}
const content = (o = {}) => ({ title: "ทดสอบ เทรล <ปีใหม่>", kind: "trail", date: "2027-01-10", meetTime: "05:45", startTime: "06:00", distanceKm: 12, elevationM: 400, fee: 0,
  place: "จุดนัดสมมติ", area: "เทิง เชียงราย", fit: "มือใหม่", ...o });
async function make(db, o = {}, open = true) {
  const ev = await cat.adminCreate(db, "tester", { slug: o.slug || "trail-2027-01-10", content: content(o) }, NOW);
  await cat.adminSetStatus(db, "tester", ev.id, { status: "published", registrationOpen: open }, NOW);
  return ev;
}
const realNow = Date.now; test.before(() => { Date.now = () => NOW; }); test.after(() => { Date.now = realNow; });

test("event page: share button, card script and the page's own facts only", async () => {
  const env = setup();
  await make(env.EVENTS_DB, { slug: "practice-run", type: "practice" });
  const body = JSON.stringify({ key: crypto.randomUUID(), fullName: "คนลงชื่อ สมมติ", phone: "0812345678", emergencyName: "ผู้ติดต่อ สมมติ", emergencyPhone: "0898765432", safetyAccepted: true, mediaConsent: false });
  const r = await worker.fetch(new Request("http://localhost:8787/api/events/e/practice-run/registration", { method: "POST", headers: { Origin: "http://localhost:8787", "Content-Type": "application/json" }, body }), env);
  assert.equal(r.status, 201);
  const html = await (await worker.fetch(new Request(PROD + "/events/practice-run/"), env)).text();
  assert.match(html, /<button type="button" class="button share-open" hidden>/, "hidden until the script can draw cards");
  assert.match(html, /<script type="module" src="\/events\/share-card\.mjs"><\/script>/);
  const raw = /<script type="application\/json" id="share-card-data">([^<]*)<\/script>/.exec(html);
  assert.ok(raw, "card data is in the page");
  assert.doesNotMatch(raw[1], /</, "no raw < inside the script tag");
  const d = JSON.parse(raw[1]);
  assert.equal(d.title, "ทดสอบ เทรล <ปีใหม่>");
  assert.equal(d.url, PROD + "/events/practice-run/"); assert.equal(d.show, "norxcraftingmovement.com/events/practice-run/");
  assert.equal(d.label, "Group Run · Trail"); assert.equal(d.cta, "ลงชื่อเข้าร่วมที่เว็บ NORX");
  assert.equal(d.km, 12); assert.equal(d.elev, 400); assert.equal(d.time, "นัดพบ 05:45 น. · ออกวิ่ง 06:00 น.");
  for (const secret of ["คนลงชื่อ", "0812345678", "0898765432", "ผู้ติดต่อ"]) assert.ok(!raw[1].includes(secret), "no sign-up details on the card: " + secret);
  assert.doesNotMatch(html, /→|←|↗|↓/, "no arrows");
});

test("card words: full event with a fee, free event, closed sign-up", () => {
  const ev = (o, open = true) => ({ slug: "x", url: "/events/x/", poster: "", content: content(o), registration: { open } });
  assert.equal(shareCard(ev({ fee: 300 })).cta, "สมัครที่เว็บ NORX · ค่าสมัคร 300 บาท");
  assert.equal(shareCard(ev({})).cta, "สมัครที่เว็บ NORX · ฟรี");
  assert.equal(shareCard(ev({ type: "practice" }, false)).cta, "ดูรายละเอียดที่เว็บ NORX");
  assert.equal(shareCard(ev({ partner: "แบรนด์สมมติ" })).label, "NORX × แบรนด์สมมติ");
  assert.equal(shareCard({ ...ev({}), poster: "/media/events/e/x/poster" }).poster, "/media/events/e/x/poster");
});

test("line breaks keep every letter and stay inside the width", () => {
  const measure = (t) => [...t].length * 10;
  const text = "อาทิตย์นี้ชวนไปซ้อมเทรลด้วยกันที่ดอยปางขอนครับ RUNNING TOGETHER";
  const lines = wrapLines(text, 120, measure);
  assert.ok(lines.length > 1);
  for (const l of lines) assert.ok(measure(l) <= 120, "too wide: " + l);
  assert.equal(lines.join("").replace(/\s/g, ""), text.replace(/\s/g, ""));
  assert.ok(pieces("ดอยปางขอน").length >= 1);
  const fit = fitLines("RUNNING TOGETHER DOI PANG KHON 12K", 300, [60, 40, 20], 2, (t, size) => [...t].length * size * 0.6);
  assert.ok(fit.lines.length <= 2 && fit.size < 60);
  assert.deepEqual(SIZES, { story: [1080, 1920], post: [1080, 1350] });
});

test("share styles: button follows the dark header, sheet sits at the bottom on phones", () => {
  const css = readFileSync(new URL("../events/event-page.css", import.meta.url), "utf8");
  assert.match(css, /\.button\.share-open:not\(\.registration-submit\) \{[^}]*border: 1px solid #EEEAE1/);
  assert.match(css, /@media \(max-width: 660px\) \{ \.share-sheet \{ margin: auto 0 0; width: 100%; \} \}/);
});

// [Claude] 26 Dec 2026: the story card now opens the 3-step panel (storySteps); the copy still starts in the same tap, before it.
test("story card copies the event link in the same tap, before the steps open", () => {
  const js = readFileSync(new URL("../events/share-card.mjs", import.meta.url), "utf8");
  const branch = js.indexOf('if (kind === "story") {'), tap = js.indexOf("copyLink();", branch), steps = js.indexOf("storySteps(dlg", branch);
  assert.ok(branch > 0 && tap > branch && steps > tap, "copy starts first");
  assert.match(js, /navigator\.clipboard\.writeText\(d\.url\)/);
});

test("no orange in the share button, sheet or cards: v9 black and cream only", () => {
  const js = readFileSync(new URL("../events/share-card.mjs", import.meta.url), "utf8");
  const css = readFileSync(new URL("../events/event-page.css", import.meta.url), "utf8");
  assert.doesNotMatch(js, /a9431d/i);
  const share = css.slice(css.indexOf("/* Share button and sheet"));
  assert.doesNotMatch(share, /a9431d/i);
  assert.match(share, /body\.v9-skin \.detail-head \.button\.share-open:not\(\.registration-submit\) \{[^}]*background: transparent/);
});

test("Facebook share button label stays on one centred line", () => {
  const css = readFileSync(new URL("../events/event-page.css", import.meta.url), "utf8");
  const js = readFileSync(new URL("../events/share-card.mjs", import.meta.url), "utf8");
  assert.match(js, />แชร์ไป Facebook</);
  assert.match(css, /\.share-fb \{[^}]*text-align: center[^}]*white-space: nowrap/);
  assert.match(css, /@media \(max-width: 400px\) \{ \.share-links \{ grid-template-columns: 1fr; \} \}/);
});
