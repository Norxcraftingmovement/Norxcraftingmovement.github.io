// [Claude] 1 Jan 2027. แมน's 11 rewritten Journal articles (scripts/journal-11/source.md = his NORX-Journal-11.md without his
// review note) and the round-2 Journal pages: the text on the page is his text, whole and in order; nothing is shown twice; the
// release SQL keeps slugs, covers and the writer's old text, and the rollback puts the rows back.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { parseJournal } from "../scripts/journal-11/import.mjs";
import { JOURNAL_11 } from "../src/journal-11.mjs";
import { JOURNAL_DEMO, demoArticles } from "../src/journal-demo.mjs";
import { articleMain, listMain, paras, inline, plain, related } from "../src/journal-public.mjs";

const SRC = readFileSync(new URL("../scripts/journal-11/source.md", import.meta.url), "utf8");
const parsed = parseJournal(SRC);
const words = (h) => h.replace(/<[^>]+>/g, " ").replace(/&nbsp;|\u00a0/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
// the source without its marks, one line per paragraph or list item
const srcParts = SRC.split(/\n---\n/).slice(1).map((p) => p.trim().split("\n").slice(1).join("\n"));
const plainLines = (md) => md.split("\n").map((l) => l.trim()).filter(Boolean)
  .map((l) => l.replace(/^#{1,3} /, "").replace(/^(-|\d+\.|>) /, ""))
  .map((l) => l.replace(/\[([^\]]+)\]\((https:[^)]+)\)/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1"))
  .filter((l) => l !== "แหล่งข้อมูล");

test("the preview data is exactly what the importer reads from his file", () => {
  assert.equal(JOURNAL_11.length, 11);
  parsed.forEach((x, i) => { for (const [k, v] of Object.entries(x.fields)) assert.deepEqual(JOURNAL_11[i][k], v, x.slug + " " + k); });
});

test("every line of every article shows on its page, in order, once; no marks and no review note left", () => {
  parsed.forEach((x, i) => {
    const d = JOURNAL_DEMO[i], h = articleMain(d, { list: JOURNAL_DEMO }), text = words(h);
    assert.ok(!/\*\*|\]\(|^#|<script/.test(text), x.slug + ": marks left");
    assert.ok(!text.includes("ฉบับอ่านก่อนเผยแพร่") && !text.includes("ยังไม่ผ่านการทบทวน"), "review note stays off the page");
    let at = 0;
    for (const line of plainLines(srcParts[i])) {
      // the 01 sources sentence: its link is the list item under it
      const want = line.replace(/\s+/g, " ");
      const found = text.indexOf(want, at);
      if (x.slug === "chiang-rai-13-trail-training-spots" && line.startsWith("รายชื่อจากต้นฉบับ NORX")) {
        assert.ok(text.includes("รายชื่อจากต้นฉบับ NORX ส่วนคำแนะนำในการเตรียมตัวอ้างอิงจาก iRunFar") && text.includes("iRunFar · การเตรียมตัวก่อนวิ่งในพื้นที่ห่างไกล"));
        continue;
      }
      assert.ok(found >= at, `${x.slug}: missing or out of order: ${want.slice(0, 60)}`);
      at = found + want.length;
    }
    // the opening text once (the teaser is its first paragraph, not a second copy above it)
    const first = plain(d.a.teaser);
    assert.equal(text.split(first).length - 1, 1, x.slug + ": opening shown once");
    // title, sources count, the short summary back (his "เอากลับมา"), no NORX Notes for the new format
    assert.ok(text.includes(plain(d.a.title)));
    assert.equal((h.match(/<li><a href="https:/g) || []).length, d.a.sources.length, x.slug + " sources");
    assert.ok(d.a.takeaways.length >= 4 && d.a.takeaways.length <= 5, x.slug + " takeaways 4-5");
    for (const t of d.a.takeaways) assert.ok(h.includes(`<li>${inline(t)}</li>`), x.slug + " takeaway shown: " + t);
    assert.ok(h.includes('aria-label="สรุปสั้น"') && !h.includes("NORX Notes") && !h.includes("jn-one"));
  });
});

test("marks: bold, numbered and bullet lists, a quote, https links only, escaping", () => {
  assert.equal(inline("a **b** c"), "a <strong>b</strong> c");
  assert.equal(paras("1. ก\n2. ข"), '<ol class="jn-ol"><li>ก</li><li>ข</li></ol>');
  assert.equal(paras("3. ก\n4. ข"), '<ol class="jn-ol" start="3"><li>ก</li><li>ข</li></ol>');
  assert.equal(paras("> สวัสดี"), '<blockquote class="jn-quote"><p>สวัสดี</p></blockquote>');
  assert.equal(paras("**โทรทันที**"), '<p class="jn-key"><strong>โทรทันที</strong></p>');
  assert.match(inline("ดู [หน้า](https://x.org/a)"), /<a href="https:\/\/x.org\/a" target="_blank" rel="noopener noreferrer">หน้า<\/a>/);
  assert.equal(inline("[x](javascript:alert(1))"), "[x](javascript:alert(1))");
  assert.doesNotMatch(inline('[x](https://a.org/"onmouseover=1)'), /href="[^"]*"\s*onmouseover/, "a quote in a link never ends the attribute");
  assert.equal(inline("<b>**x**</b>"), "&lt;b&gt;<strong>x</strong>&lt;/b&gt;");
  assert.equal(inline("61 เมตร 14.00 น."), "61\u00a0เมตร 14.00\u00a0น.");
  assert.equal(plain("**โทร 1669** ดู [CDC](https://cdc.gov/)"), "โทร 1669 ดู CDC");
});

test("list page (live look kept): chips in his order, his labels, teaser without marks, reading time on cards", () => {
  const h = listMain(JOURNAL_DEMO, "");
  const chips = [...h.matchAll(/class="jn-chip" href="[^"]*"[^>]*>([^<]+)</g)].map((m) => m[1]);
  assert.deepEqual(chips, ["ทั้งหมด", "เทคนิคและการซ้อม", "อุปกรณ์", "ความปลอดภัย", "เส้นทาง", "ความรู้เรื่องวิ่ง"]);
  assert.match(h, /<p class="jn-cat">มารยาทบนเส้นทาง<\/p>/); assert.match(h, /<p class="jn-cat">ก่อนลงสนาม<\/p>/);
  assert.ok(!h.includes("**") && !h.includes("ตรวจแหล่ง")); assert.match(h, /<p class="jn-meta">อ่าน \d+ นาที<\/p>/);
  assert.equal((h.match(/<article class="jn-card/g) || []).length, 11);
  const k = listMain(JOURNAL_DEMO, "knowledge");
  assert.equal((k.match(/<article class="jn-card/g) || []).length, 2); assert.match(k, /href="\/journal\/\?c=knowledge" aria-current="page"/);
});

test("related: same chip first, never itself, three at most", () => {
  const heat = JOURNAL_DEMO[1], r = related(heat, JOURNAL_DEMO);
  assert.equal(r.length, 3); assert.ok(!r.includes(heat)); assert.ok(r.every((y) => y.a.contentType === "safety"));
  assert.equal(related(JOURNAL_DEMO[0], [JOURNAL_DEMO[0]]).length, 0);
});

test("older articles (teaser, summary, takeaways, NORX Notes) still show all their parts", () => {
  const a = { title: "เก่า", teaser: "คำโปรยเก่า", summary: "ย่อหน้าเปิดอีกเรื่อง", category: "training", contentType: "guide", sections: [{ heading: "หัว", body: "เนื้อ" }], takeaways: ["หนึ่ง", "สอง", "สาม"], norxNote: "โน้ต", sources: [{ name: "s", url: "https://s.org/" }], checkedAt: "2027-01-01" };
  const t = words(articleMain({ slug: "old", a, cover: null }, {}));
  for (const w of ["คำโปรยเก่า", "ย่อหน้าเปิดอีกเรื่อง", "สรุปสั้น", "หนึ่ง", "NORX Notes", "โน้ต", "แหล่งข้อมูล", "ตรวจแหล่งข้อมูลล่าสุด 1 ม.ค. 2027"]) assert.ok(t.includes(w), w);
});

test("preview takes the live cover, crop and date by slug", () => {
  const live = [{ slug: "lightning-on-trail", a: { category: "problems" }, cover: { state: "ok", key: "k", crop: { x: 0.5, y: 0.2, z: 1 } }, publishedAt: "P", updatedAt: "U" }];
  const d = demoArticles(live), l = d.find((x) => x.slug === "lightning-on-trail");
  assert.deepEqual(l.cover, live[0].cover); assert.equal(l.publishedAt, "P"); assert.equal(l.a.title, "ได้ยินฟ้าร้องตอนอยู่บนดอย จะหลบที่ไหนได้บ้าง");
  assert.equal(d.find((x) => x.slug === "running-pm25-haze-season").cover, null);
  // no database on the preview: the live cover from the real site, with the crop read from the live page
  const h = demoArticles([]).find((x) => x.slug === "heatstroke-runners-warning-signs");
  assert.equal(h.coverSrc, "https://norxcraftingmovement.com/media/journal/heatstroke-runners-warning-signs/cover");
  assert.match(articleMain(h, {}), /src="https:\/\/norxcraftingmovement.com\/media\/journal\/heatstroke-runners-warning-signs\/cover"[^>]*style="--cx:50%;--cy:16.3%;--cz:1"/);
  assert.match(articleMain(demoArticles([]).find((x) => x.slug === "lightning-on-trail"), {}), /ภาพ: <a href="https:\/\/commons.wikimedia.org[^"]+"[^>]*>Ken<\/a>/);
});

test("release.sql: 11 published rows get the new text; slug, cover, status, publish date kept; writer text kept; rollback restores", () => {
  const s = new DatabaseSync(":memory:");
  s.exec(readFileSync(new URL("../migrations/events/0014_journal.sql", import.meta.url), "utf8"));
  const before = new Map();
  parsed.forEach((x, i) => {
    const a = { id: x.slug, title: "เดิม " + i, teaser: "t", summary: "s", category: "problems", contentType: "guide", author: { name: "NORX" }, sections: [{ heading: "h", body: "b" }], takeaways: ["a", "b", "c"], norxNote: "n", sources: [{ name: "x", url: "https://x.org/" }], checkedAt: "2027-01-01", coverBrief: { alt: "k" }, ...(i === 3 ? { writerVersion: { title: "ของนักเขียน" }, ownerEditedAt: "2027-01-01T10:00:00Z" } : {}) };
    s.prepare("INSERT INTO journal_articles(id,slug,status,article,cover,received_at,updated_at,published_at) VALUES (?,?,'published',?,?,'r','2027-01-01T01:00:00Z',?)").run(x.slug, x.slug, JSON.stringify(a), '{"state":"ok","key":"c' + i + '"}', "2027-01-01T0" + (i % 10) + ":00:00Z");
    before.set(x.slug, s.prepare("SELECT * FROM journal_articles WHERE slug=?").get(x.slug));
  });
  s.prepare("INSERT INTO journal_articles(id,slug,status,article,received_at,updated_at) VALUES ('d','chiang-rai-13-draft','draft','{}','r','r')").run();
  const rel = readFileSync(new URL("../scripts/journal-11/release.sql", import.meta.url), "utf8");
  s.exec(rel); s.exec(rel); // twice is safe
  parsed.forEach((x, i) => {
    const r = s.prepare("SELECT * FROM journal_articles WHERE slug=?").get(x.slug), a = JSON.parse(r.article), b = before.get(x.slug);
    for (const k of ["title", "teaser", "summary", "sections", "takeaways", "norxNote", "sources", "sourcesNote", "label", "contentType"]) assert.deepEqual(a[k], x.fields[k] ?? null, x.slug + " " + k);
    if (x.fields.category) assert.equal(a.category, x.fields.category); else assert.equal(a.category, "problems");
    assert.equal(r.cover, b.cover); assert.equal(r.status, "published"); assert.equal(r.published_at, b.published_at); assert.equal(r.slug, b.slug);
    assert.deepEqual(a.coverBrief, { alt: "k" }); assert.equal(a.author.name, "NORX");
    assert.equal(a.writerVersion.title, i === 3 ? "ของนักเขียน" : "เดิม " + i); assert.deepEqual(a.writerVersion.takeaways, ["a", "b", "c"]);
  });
  assert.equal(s.prepare("SELECT article FROM journal_articles WHERE id='d'").get().article, "{}", "a draft is not touched");
  s.exec(readFileSync(new URL("../scripts/journal-11/rollback.sql", import.meta.url), "utf8"));
  for (const [slug, b] of before) { const r = s.prepare("SELECT * FROM journal_articles WHERE slug=?").get(slug); assert.equal(r.article, b.article); assert.equal(r.updated_at, b.updated_at); }
});
