// [Claude] 1 Jan 2027: Journal pages (/journal/, /journal/<slug>/, covers, sitemap). Only published articles show; text is
// always escaped; route articles end with the after-run guide from the NORX place library. Article text follows GPT's
// 31 Dec 2026 draft; the route article, its meet point and the made-up place are samples.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { journalFetch, listMain, articleMain, paras, chipOf, fill, cropOf } from "../src/journal-public.mjs";
import { renderSitemap, sitemapFetch } from "../src/event-sitemap.mjs";

function d1(s) {
  const stmt = (sql, a = []) => ({ bind: (...b) => stmt(sql, b), first: async () => s.prepare(sql).get(...a) ?? null,
    all: async () => ({ results: s.prepare(sql).all(...a) }), run: async () => ({ success: true, meta: { changes: s.prepare(sql).run(...a).changes } }) });
  return { prepare: (sql) => stmt(sql) };
}
const SHELL = readFileSync(new URL("../journal/shell.html", import.meta.url), "utf8");

// Models wrangler.jsonc assets.html_handling "auto-trailing-slash": a ".html" URL answers 307 to the same path without ".html",
// and the extensionless path serves the file (Codex #122 P1: the old mock always answered 200).
function assetsLikeCloudflare() {
  return { fetch: async (r) => {
    const u = new URL(r.url);
    if (u.pathname === "/journal/shell.html") return new Response(null, { status: 307, headers: { Location: "/journal/shell" } });
    if (u.pathname === "/journal/shell") return new Response(SHELL, { headers: { "Content-Type": "text/html" } });
    return new Response("no", { status: 404 });
  } };
}
const cold = { id: "running-cold-wind-wet-weather", title: "ตอนวิ่งไม่หนาว แต่พอหยุดแล้วทำไมหนาวสั่น", teaser: "เตรียมเสื้อผ้าสำหรับวิ่งเช้ามืด", summary: "เสื้อที่พอดีตอนวิ่ง อาจไม่พอเมื่อหยุด",
  category: "problems", contentType: "safety", author: { name: "NORX" }, sections: [{ heading: "อย่าดูแค่อุณหภูมิ", body: "ลมและเสื้อเปียก\n\n- ดูลม\n- ดูฝน" }, { heading: "เมื่อไหร่ควรหยุด <b>", body: "หยุด <script>alert(1)</script>" }],
  takeaways: ["ดูลม", "ดูฝน", "ไม่ฝืน"], sources: [{ name: "CDC", url: "https://wwwnc.cdc.gov/travel/page/travel-to-cold-climates", note: null }], checkedAt: "2026-12-31", norxNote: "ถามตัวเองก่อนออกวิ่ง", meetPoint: null, eventSlug: null };
const route = { ...cold, id: "doi-pang-khon-12k-route", title: "ดอยปางขอน 12K", category: "routes", contentType: "guide", author: { name: "แมน" }, meetPoint: "19.8985, 99.6205", eventSlug: "doi-pang-khon-12k" };
function setup() {
  const s = new DatabaseSync(":memory:");
  for (const f of readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql") && !f.startsWith("0007")).sort())
    s.exec(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8"));
  const add = (a, status, cover = { state: "pending" }, at = "2027-01-01T02:00:00.000Z") => s.prepare("INSERT INTO journal_articles(id,slug,status,article,cover,received_at,updated_at,published_at) VALUES (?,?,?,?,?,?,?,?)")
    .run(a.id, a.id, status, JSON.stringify(a), JSON.stringify(cover), at, at, status === "published" ? at : null);
  add(cold, "published", { state: "ok", key: "journal/cold/cover-1.jpg", alt: "นักวิ่งบนดอย", author: "Sample Photographer", license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/", pageUrl: "https://commons.wikimedia.org/wiki/File:Runner.jpg" });
  add(route, "published", { state: "pending" }, "2027-01-01T03:00:00.000Z");
  add({ ...cold, id: "draft-one", title: "ร่างลับ" }, "draft");
  add({ ...cold, id: "hidden-one", title: "เอาออกแล้ว" }, "hidden");
  s.prepare("INSERT INTO events(slug,status,registration_open,starts_at,content,created_at,updated_at) VALUES (?,'published',0,?,?,'t','t')")
    .run("doi-pang-khon-12k", "2026-12-20T06:00:00+07:00", JSON.stringify({ type: "norx", title: "Running Together – Doi Pang Khon 12K", date: "2026-12-20" }));
  const files = new Map([["journal/cold/cover-1.jpg", "JPEG"]]);
  return { s, files, env: { EVENTS_DB: d1(s), ASSETS: assetsLikeCloudflare(),
    MEDIA_BUCKET: { get: async (k) => files.has(k) ? { body: files.get(k), httpMetadata: { contentType: "image/jpeg" } } : null } } };
}
const get = (env, path) => journalFetch(new Request("https://norxcraftingmovement.com" + path), env);

test("list: published only, newest first, chips only for kinds that have articles", async () => {
  const { env } = setup();
  const r = await get(env, "/journal/"); assert.equal(r.status, 200);
  const h = await r.text();
  assert.match(h, /<title>เรื่องวิ่งถนนและเทรลเชียงราย · Journal — NORX<\/title>/); assert.match(h, /rel="canonical" href="https:\/\/norxcraftingmovement.com\/journal\/"/);
  assert.ok(h.indexOf("ดอยปางขอน 12K") < h.indexOf("ตอนวิ่งไม่หนาว"), "newest first");
  assert.ok(!h.includes("ร่างลับ") && !h.includes("เอาออกแล้ว"), "drafts and hidden stay off");
  assert.match(h, /href="\/journal\/\?c=safety"/); assert.match(h, /href="\/journal\/\?c=routes"/); assert.ok(!h.includes("?c=gear"));
  assert.ok(!h.includes("<!--J_"), "every marker filled");
  const f = await (await get(env, "/journal/?c=routes")).text();
  assert.ok(f.includes("ดอยปางขอน 12K") && !f.includes("ตอนวิ่งไม่หนาว"));
  assert.match(f, /href="\/journal\/\?c=routes" aria-current="page"/);
});

test("article: escaped text, lists, cover with credit, structured data, after-run guide and the run link", async () => {
  const { env } = setup();
  const r = await get(env, "/journal/running-cold-wind-wet-weather/"); assert.equal(r.status, 200);
  const h = await r.text();
  assert.ok(!h.includes("<script>alert") && h.includes("&lt;script&gt;alert(1)&lt;/script&gt;"), "text escaped");
  assert.match(h, /<ul class="jn-ul"><li>ดูลม<\/li><li>ดูฝน<\/li><\/ul>/);
  assert.match(h, /src="\/media\/journal\/running-cold-wind-wet-weather\/cover"/);
  assert.match(h, /ภาพ: <a href="https:\/\/commons.wikimedia.org\/wiki\/File:Runner.jpg"/);
  assert.match(h, /"@type":"Article"/); assert.match(h, /og:image" content="https:\/\/norxcraftingmovement.com\/media\/journal\/running-cold-wind-wet-weather\/cover"/);
  assert.ok(!h.includes("วิ่งเสร็จแล้ว"), "no meet point, no after-run guide");
  const rt = await (await get(env, "/journal/doi-pang-khon-12k-route/")).text();
  assert.match(rt, /วิ่งเสร็จแล้ว<span class="jn-o">ไปไหนต่อ/);
  assert.match(rt, /ร้านกาแฟปางขอนต้นตำหรับ/, "real library place within 15 km");
  assert.ok(!rt.includes("jn-blank big"), "no cover: the article starts under its title (round 2, 1 Jan 2027)");
  assert.match(await (await get(env, "/journal/")).text(), /jn-cover jn-blank" aria-hidden="true"><span>เส้นทาง</, "the list card keeps the dark box with the label");
  assert.match(rt, /โดย แมน/); assert.match(rt, /"@type":"Person","name":"แมน"/);
  assert.match(rt, /href="\/events\/doi-pang-khon-12k\/">ดูหน้านัดนี้/);
  assert.match(rt, /Running Together – Doi Pang Khon 12K/);
});

test("not found, redirects, covers only while published", async () => {
  const { env, s } = setup();
  const nf = await get(env, "/journal/draft-one/"); assert.equal(nf.status, 404); assert.match(await nf.text(), /noindex/);
  assert.equal((await get(env, "/journal/running-cold-wind-wet-weather")).status, 301);
  assert.equal((await get(env, "/journal")).status, 301);
  const c = await get(env, "/media/journal/running-cold-wind-wet-weather/cover"); assert.equal(c.status, 200); assert.equal(await c.text(), "JPEG");
  s.prepare("UPDATE journal_articles SET status='hidden' WHERE id='running-cold-wind-wet-weather'").run();
  assert.equal((await get(env, "/media/journal/running-cold-wind-wet-weather/cover")).status, 404, "hidden article: cover off too");
  assert.equal((await get(env, "/journal/nope/")).status, 404);
  assert.equal(await journalFetch(new Request("https://norxcraftingmovement.com/events/"), env), null, "other paths untouched");
  assert.equal((await journalFetch(new Request("https://norxcraftingmovement.com/journal/", { method: "POST" }), env)).status, 405);
});

test("no table yet: the list says articles are coming (not an error); no database: 503", async () => {
  const s = new DatabaseSync(":memory:"); const env = { EVENTS_DB: d1(s), ASSETS: { fetch: async () => new Response(SHELL) } };
  const r = await get(env, "/journal/"); assert.equal(r.status, 200); assert.match(await r.text(), /บทความชุดแรกกำลังจะขึ้น/);
  assert.equal((await get({ ASSETS: env.ASSETS }, "/journal/")).status, 503);
});

test("sitemap lists published articles; menus on every page have Journal", async () => {
  const { env } = setup();
  const x = await (await sitemapFetch(new Request("https://norxcraftingmovement.com/sitemap.xml"), env)).text();
  assert.match(x, /\/journal\/<\/loc>/); assert.match(x, /\/journal\/running-cold-wind-wet-weather\/<\/loc>/); assert.ok(!x.includes("draft-one"));
  for (const f of ["index.html", "community/index.html", "story/index.html", "events/races/index.html", "events/index.html", "woven-stride/index.html", "events/clubs/index.html", "cart/index.html", "home-terrain/index.html", "help/index.html", "journal/shell.html"]) {
    const h = readFileSync(new URL("../" + f, import.meta.url), "utf8");
    // the homepage also has Journal in Start here (1 Jan 2027, homepage flow)
    assert.equal((h.match(/href="\/journal\/"/g) || []).length, f === "index.html" ? 4 : 3, f + ": top bar, menu and footer");
  }
  assert.equal(chipOf({ contentType: "safety", category: "gear" }), "safety");
  assert.equal(paras("a\nb\n\nc"), "<p>a<br>b</p><p>c</p>");
});

test("preview sample (?demo=journal): only on a preview host, never indexed, links keep the sample", async () => {
  const ASSETS = { fetch: async () => new Response(SHELL) };
  const get = (u) => journalFetch(new Request(u), { ASSETS });
  const live = await get("https://norxcraftingmovement.com/journal/?demo=journal");
  assert.equal(live.status, 503, "real site ignores the sample (no database here)");
  for (const host of ["https://www.norxcraftingmovement.com", "https://staging.norxcraftingmovement.com"]) assert.equal((await get(host + "/journal/?demo=journal")).status, 503);
  const list = await get("https://x.workers.dev/journal/?demo=journal");
  assert.equal(list.status, 200); assert.equal(list.headers.get("Cache-Control"), "no-store");
  const t = await list.text();
  assert.match(t, /<meta name="robots" content="noindex">/);
  assert.match(t, /ตัวอย่าง/);
  assert.match(t, /href="\/journal\/running-cold-wind-wet-weather\/\?demo=journal"/);
  assert.match(t, /href="\/journal\/\?c=gear&amp;demo=journal"/);
  // round 2: the preview shows แมน's 11 rewritten articles (src/journal-11.mjs)
  const one = await (await get("https://x.workers.dev/journal/lightning-on-trail/?demo=journal")).text();
  assert.match(one, /ได้ยินฟ้าร้องตอนอยู่บนดอย จะหลบที่ไหนได้บ้าง/); assert.match(one, /<meta name="robots" content="noindex">/);
  assert.equal((await get("https://x.workers.dev/journal/no-such/?demo=journal")).status, 302);
});

test("Codex #122 P2: $ patterns in article text are inserted literally, not as replacement tokens", async () => {
  const { s, env } = setup();
  const x = { ...cold, id: "dollar-title", title: "ค่าสมัคร $' และ $$ และ $& และ $1", teaser: "ทดสอบ $` ในคำโปรย" };
  s.prepare("INSERT INTO journal_articles(id,slug,status,article,cover,received_at,updated_at,published_at) VALUES (?,?,'published',?,?,?,?,?)")
    .run(x.id, x.id, JSON.stringify(x), JSON.stringify({ state: "pending" }), "2027-01-01T04:00:00Z", "2027-01-01T04:00:00Z", "2027-01-01T04:00:00Z");
  const t = await (await journalFetch(new Request("https://norxcraftingmovement.com/journal/dollar-title/"), env)).text();
  assert.match(t, /ค่าสมัคร \$&#39; และ \$\$ และ \$&amp; และ \$1|ค่าสมัคร \$' และ \$\$ และ \$&amp; และ \$1/);
  const ld = t.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(ld, "JSON-LD present"); assert.equal(JSON.parse(ld[1]).headline, x.title);
  assert.equal((t.match(/<html/g) || []).length, 1, "shell not repeated");
  assert.equal((t.match(/<\/main>/g) || []).length, 1);
});

test("GPT review 1 Jan P2: pages and covers revalidate, so an article taken off stops showing at once", async () => {
  const { s, env } = setup();
  const list = await journalFetch(new Request("https://norxcraftingmovement.com/journal/"), env);
  assert.equal(list.headers.get("Cache-Control"), "no-cache");
  const page = await journalFetch(new Request("https://norxcraftingmovement.com/journal/running-cold-wind-wet-weather/"), env);
  assert.equal(page.headers.get("Cache-Control"), "no-cache");
  const cov = await journalFetch(new Request("https://norxcraftingmovement.com/media/journal/running-cold-wind-wet-weather/cover"), env);
  assert.equal(cov.status, 200); assert.equal(cov.headers.get("Cache-Control"), "no-cache");
  const etag = cov.headers.get("ETag"); assert.ok(etag);
  const again = await journalFetch(new Request("https://norxcraftingmovement.com/media/journal/running-cold-wind-wet-weather/cover", { headers: { "If-None-Match": etag } }), env);
  assert.equal(again.status, 304);
  s.prepare("UPDATE journal_articles SET status='hidden' WHERE id='running-cold-wind-wet-weather'").run();
  const gone = await journalFetch(new Request("https://norxcraftingmovement.com/media/journal/running-cold-wind-wet-weather/cover", { headers: { "If-None-Match": etag } }), env);
  assert.equal(gone.status, 404, "hidden: no 304 from an old copy");
  assert.equal((await journalFetch(new Request("https://norxcraftingmovement.com/journal/running-cold-wind-wet-weather/"), env)).status, 404);
});

test("cover set by the owner: NORX's photo is credited by name with no licence link; the chosen part of the photo stays in the frame", async () => {
  const { s, env } = setup();
  s.prepare("UPDATE journal_articles SET cover=? WHERE id=?").run(JSON.stringify({ state: "ok", by: "owner", source: "norx", key: "journal/cold/cover-1.jpg", alt: "ทางขึ้นดอย",
    credit: "เพื่อน <NORX>", focus: "bottom" }), "running-cold-wind-wet-weather");
  const h = await (await get(env, "/journal/running-cold-wind-wet-weather/")).text();
  assert.match(h, /<figcaption>ภาพ: เพื่อน &lt;NORX&gt;<\/figcaption>/); assert.ok(!h.includes("license"), "no licence link for NORX's own photo");
  assert.match(h, /class="jn-img" src="[^"]+" alt="ทางขึ้นดอย" loading="eager" fetchpriority="high" decoding="async" style="--cx:50%;--cy:100%;--cz:1"/, "old focus bottom reads as y 100%");
  const l = await (await get(env, "/journal/")).text();
  assert.match(l, /style="--cx:50%;--cy:100%;--cz:1"/, "the card in the list keeps the same part");
  s.prepare("UPDATE journal_articles SET cover=? WHERE id=?").run(JSON.stringify({ state: "ok", key: "journal/cold/cover-1.jpg", alt: "x", author: "A", license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/", pageUrl: "https://commons.wikimedia.org/wiki/File:Runner.jpg", focus: "nowhere" }), "running-cold-wind-wet-weather");
  const c = await (await get(env, "/journal/running-cold-wind-wet-weather/")).text();
  assert.match(c, /class="jn-img" src="[^"]+" alt="x" loading="eager" fetchpriority="high" decoding="async"><\/span>/, "unknown position falls back to the middle, no style"); assert.match(c, /rel="noopener noreferrer license">CC BY 4.0</);
  for (const f of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
    s.prepare("UPDATE journal_articles SET cover=json_set(cover,'$.focus',?) WHERE id=?").run(f, "running-cold-wind-wet-weather");
    for (const page of ["/journal/running-cold-wind-wet-weather/", "/journal/"]) { const t = await (await get(env, page)).text(); assert.match(t, /class="jn-img" src=/, f + " on " + page); assert.ok(!t.includes("--cy"), f + " gives no style"); }
  }
});

test("crop (1 Jan 2027 17:43): the owner's drag-and-zoom reaches the card and the header; only clean numbers reach the style", async () => {
  const { s, env } = setup();
  const set = (c) => s.prepare("UPDATE journal_articles SET cover=? WHERE id=?").run(JSON.stringify({ state: "ok", by: "owner", source: "norx", key: "journal/cold/cover-1.jpg", alt: "a", ...c }), "running-cold-wind-wet-weather");
  set({ crop: { x: 0.123, y: 0.8, z: 1.75 }, focus: "bottom" });
  for (const page of ["/journal/running-cold-wind-wet-weather/", "/journal/"]) assert.match(await (await get(env, page)).text(), /style="--cx:12.3%;--cy:80%;--cz:1.75"/, page);
  set({ crop: { x: "0.2;color:red", y: -4, z: 99 } });
  assert.match(await (await get(env, "/journal/running-cold-wind-wet-weather/")).text(), /style="--cx:50%;--cy:0%;--cz:3"/, "text and out-of-range numbers are cleaned");
  set({ crop: { x: 0.5, y: 0.5, z: 1 } });
  assert.ok(!(await (await get(env, "/journal/")).text()).includes("--cx"), "centre, no zoom: no style at all");
  assert.deepEqual(cropOf({ focus: "top" }), { x: 0.5, y: 0, z: 1 });
});

test("share picture (1 Jan 2027): og:image is the owner's 1200x630 crop while it exists, served only while the article is published", async () => {
  const { s, env, files } = setup();
  const key = "journal/running-cold-wind-wet-weather/share-0123456789abcdef-a1b2c3d4.jpg"; files.set(key, "SHARE");
  const set = (c) => s.prepare("UPDATE journal_articles SET cover=? WHERE id=?").run(JSON.stringify({ state: "ok", by: "owner", source: "norx", key: "journal/cold/cover-1.jpg", alt: "a", ...c }), "running-cold-wind-wet-weather");
  set({ shareKey: key });
  const h = await (await get(env, "/journal/running-cold-wind-wet-weather/")).text();
  assert.match(h, /og:image" content="https:\/\/norxcraftingmovement.com\/media\/journal\/running-cold-wind-wet-weather\/share\?v=0123456789abcdef-a1b2c3d4"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">/);
  const r = await get(env, "/media/journal/running-cold-wind-wet-weather/share"); assert.equal(r.status, 200); assert.equal(await r.text(), "SHARE");
  assert.equal(r.headers.get("Cache-Control"), "no-cache"); assert.ok(r.headers.get("ETag").includes("share-0123456789abcdef"));
  const k2 = "journal/running-cold-wind-wet-weather/share-0123456789abcdef-e5f6a7b8.jpg"; files.set(k2, "SHARE2"); set({ shareKey: k2 });
  assert.match(await (await get(env, "/journal/running-cold-wind-wet-weather/")).text(), /share\?v=0123456789abcdef-e5f6a7b8"/, "a new picture gets a new link even with the same hash start (Codex #134 P2)");
  set({ shareKey: "../../orders/secret.jpg" });
  assert.equal((await get(env, "/media/journal/running-cold-wind-wet-weather/share")).status, 404, "only a share file of this shape");
  assert.match(await (await get(env, "/journal/running-cold-wind-wet-weather/")).text(), /og:image" content="[^"]+\/cover">/, "no share picture: the whole cover as before");
  set({ shareKey: key }); s.prepare("UPDATE journal_articles SET status='hidden' WHERE id=?").run("running-cold-wind-wet-weather");
  assert.equal((await get(env, "/media/journal/running-cold-wind-wet-weather/share")).status, 404, "hidden: share picture off too");
});
