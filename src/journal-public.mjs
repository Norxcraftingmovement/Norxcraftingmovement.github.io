// [Claude] 1 Jan 2027. Journal on the website (แมน "ผ่าน" the Journal mockup 1 Jan 2027 08:30; "ใส่" the after-run guide
// 08:38). Server-rendered so Google reads every article (แมน: every NORX page findable on Google).
//   /journal/                  list of published articles, ?c=<chip> filters (chips only for kinds that have articles)
//   /journal/<slug>/           one article; route articles end with "วิ่งเสร็จแล้วไปไหนต่อ" from the NORX place library
//   /media/journal/<slug>/cover   the cover photo, only while the article is published and its Commons check passed
// Articles come only from the journal_articles table (status 'published'), written by /admin after the owner's press.
// The page shell (header, menu, footer) is journal/shell.html, so it stays the same as the site's other pages.
import { esc, shortDate, nearbyPlaces, distanceText } from "./event-page.mjs";
import { NEARBY_KINDS } from "./event-catalog.mjs";
import { PLACES } from "./places-library.mjs";
import { hiddenPlaces, addedPlaces } from "./event-public.mjs";

const PROD = "https://norxcraftingmovement.com";
const PAGE_FB = "https://www.facebook.com/profile.php?id=61587303667289";
export const CATEGORY = { training: "เทคนิคและการซ้อม", gear: "อุปกรณ์", problems: "ปัญหาที่พบบ่อย", news: "ข่าววงการวิ่ง", routes: "เส้นทาง", knowledge: "ความรู้เรื่องวิ่ง" };
// The chip a reader filters by: safety articles together, whatever their category (approved mockup chips).
export const chipOf = (a) => (a?.contentType === "safety" ? "safety" : CATEGORY[a?.category] ? a.category : "other");
export const CHIP_NAME = { safety: "ความปลอดภัย", ...CATEGORY, other: "บทความ" };
// [Claude] 1 Jan 2027 (แมน's Journal brief): chip order as he listed them; "ความรู้เรื่องวิ่ง" holds articles whose own label
// (a.label, e.g. มารยาทบนเส้นทาง, ก่อนลงสนาม) is not a chip of its own. The card shows the article's label when it has one.
const CHIP_ORDER = ["training", "gear", "safety", "routes", "knowledge", "problems", "news"];
export const labelOf = (a) => (typeof a?.label === "string" && a.label.trim() ? a.label.trim() : CHIP_NAME[chipOf(a)]);
const SLUG = /^[a-z0-9][a-z0-9-]{0,110}$/;
const LIST = /^\/journal\/?$/, ONE = /^\/journal\/([a-z0-9][a-z0-9-]{0,110})(\/?)$/, COVER = /^\/media\/journal\/([a-z0-9][a-z0-9-]{0,110})\/(cover|share)$/;

const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };
const shape = (r) => { const a = parse(r.article), c = parse(r.cover); return a && { slug: r.slug, a, cover: c?.state === "ok" ? c : null, publishedAt: r.published_at, updatedAt: r.updated_at }; };
/** Published articles, newest first. A database without the table has none (the page says so; not an error). */
export async function publicArticles(db) {
  try { return ((await db.prepare("SELECT slug,article,cover,published_at,updated_at FROM journal_articles WHERE status='published' ORDER BY published_at DESC LIMIT 200").all()).results || []).map(shape).filter(Boolean); }
  catch (e) { if (/no such table: journal_articles/i.test(String(e?.message))) return []; throw e; }
}
export async function publicArticle(db, slug) {
  if (!SLUG.test(slug)) return null;
  try { const r = await db.prepare("SELECT slug,article,cover,published_at,updated_at FROM journal_articles WHERE slug=?1 AND status='published'").bind(slug).first(); return r ? shape(r) : null; }
  catch (e) { if (/no such table: journal_articles/i.test(String(e?.message))) return null; throw e; }
}
/** For the sitemap: slug and last change of every published article. */
export async function journalSitemap(db) { return (await publicArticles(db)).map((x) => ({ slug: x.slug, lastmod: String(x.updatedAt || "").slice(0, 10) })); }

const minutes = (a) => Math.max(1, Math.round(plain([a.teaser, a.summary, ...(a.sections || []).flatMap((s) => [s.heading, s.body]), ...(a.takeaways || []), a.norxNote].filter(Boolean).join("")).replace(/\s+/g, "").length / 450));
const thaiDay = (d) => (typeof d === "string" && /^\d{4}-\d{2}-\d{2}/.test(d) ? shortDate(d.slice(0, 10)) : "");
// [Claude] 1 Jan 2027 (แมน's NORX-Journal-11.md): the text may carry a few marks, all optional, so older articles read the same:
//   **words**  bold  ·  [words](https://...)  a link (https only)  ·  lines "- " a list, "1. " a numbered list, "> " a quote
// A paragraph that is bold from end to end is the article's key instruction: it gets a thin rule at the left, nothing more.
// Everything is escaped first; only these marks turn into tags.
const UNITS = "เมตร|กิโลเมตร|เซนติเมตร|นาที|ชั่วโมง|โมง|น\\.|µg/m³|km-effort|ครั้ง|คน|เรื่อง|จุด";
// numbers stay with their unit, and an English word with a hyphen (km-effort, cut-off) never breaks at the hyphen
const keepTogether = (t) => t.replace(new RegExp("(\\d)\\s+(" + UNITS + ")", "g"), "$1\u00a0$2")
  .replace(/(^|[\s(])([A-Za-z0-9]+(?:-[A-Za-z0-9]+)+)(?=$|[\s),.])/g, '$1<span class="jn-nw">$2</span>');
export function inline(text) {
  return esc(String(text || ""))
    .replace(/\[([^\]\n]+)\]\((https:\/\/[^)\s"'<>]+)\)/g, (m, t, u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`)
    .replace(/\*\*([^*\n][^*]*?)\*\*/g, "<strong>$1</strong>")
    .split(/(<[^>]+>)/).map((part, i) => (i % 2 ? part : keepTogether(part))).join(""); // text only, never inside a tag
}
/** The same text without the marks, for cards, search results and share previews. */
export const plain = (text) => String(text || "").replace(/\[([^\]\n]+)\]\((https:\/\/[^)\s]+)\)/g, "$1").replace(/\*\*([^*]+?)\*\*/g, "$1").replace(/\s+/g, " ").trim();
/** Body text: blank line = new paragraph; "- " lines a list, "1. " lines a numbered list, "> " lines a quote. Always escaped. */
export function paras(text) {
  return String(text || "").split(/\n{2,}/).map((block) => {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return "";
    if (lines.every((l) => /^[-•]\s+/.test(l))) return `<ul class="jn-ul">${lines.map((l) => `<li>${inline(l.replace(/^[-•]\s+/, ""))}</li>`).join("")}</ul>`;
    const num = lines.map((l) => /^(\d{1,3})\.\s+(.*)$/.exec(l));
    if (num.every(Boolean)) { const first = +num[0][1]; return `<ol class="jn-ol"${first !== 1 ? ` start="${first}"` : ""}>${num.map((m) => `<li>${inline(m[2])}</li>`).join("")}</ol>`; }
    if (lines.every((l) => /^>\s?/.test(l))) return `<blockquote class="jn-quote">${lines.map((l) => `<p>${inline(l.replace(/^>\s?/, ""))}</p>`).join("")}</blockquote>`;
    const whole = lines.join("\n"), key = /^\*\*[^*]+\*\*$/.test(whole);
    return `<p${key ? ' class="jn-key"' : ""}>${lines.map(inline).join("<br>")}</p>`;
  }).join("");
}
// [Claude] 1 Jan 2027: the owner may use NORX's own photo, credited by name with no licence link. 17:43 (แมน "ทำมาเลย"): he drags and
// zooms the photo in the 16:9 frame instead of picking top, middle or bottom. crop { x, y, z }: x and y (0 to 1) work like CSS
// object-position and z (1 to 3) zooms in around that same point, so the photo never leaves the frame. Older covers only have
// focus top/center/bottom, read as y 0, 0.5 or 1. Values are checked here: only numbers in range reach the style attribute.
const FOCUS_Y = { top: 0, center: 0.5, bottom: 1 };
const shareKeyOf = (c) => (typeof c?.shareKey === "string" && /^journal\/[a-z0-9-]+\/share-[0-9a-f]{16}-[0-9a-f]{8}\.jpg$/.test(c.shareKey) ? c.shareKey : null);
const inRange = (v, lo, hi, fb) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fb);
export function cropOf(c) {
  const y0 = typeof c?.focus === "string" && Object.hasOwn(FOCUS_Y, c.focus) ? FOCUS_Y[c.focus] : 0.5, v = c?.crop && typeof c.crop === "object" ? c.crop : {};
  return { x: inRange(v.x, 0, 1, 0.5), y: inRange(v.y, 0, 1, y0), z: inRange(v.z, 1, 3, 1) };
}
const cropStyle = (c) => { const k = cropOf(c), pc = (n) => Math.round(n * 1000) / 10 + "%";
  return k.x === 0.5 && k.y === 0.5 && k.z === 1 ? "" : ` style="--cx:${pc(k.x)};--cy:${pc(k.y)};--cz:${Math.round(k.z * 100) / 100}"`; };
const credit = (c) => c.source === "norx"
  ? `<figcaption>ภาพ: ${esc(c.credit || "NORX : Crafting Movement")}</figcaption>`
  : `<figcaption>ภาพ: <a href="${esc(c.pageUrl)}" target="_blank" rel="noopener noreferrer">${esc(c.author)}</a> · <a href="${esc(c.licenseUrl)}" target="_blank" rel="noopener noreferrer license">${esc(c.license)}</a></figcaption>`;
// size: "big" (the article's own photo, with credit), "card" (list and related cards: the title beside it says what it is, so
// the photo is decorative there, alt=""). The first card on the list loads at once; the rest wait until they are near.
const coverHtml = (x, size, eager = false) => {
  const big = size === "big", load = big || eager ? ' loading="eager" fetchpriority="high"' : ' loading="lazy"';
  return x.cover
    ? `<figure class="jn-cover${big ? " big" : ""}"><span class="jn-frame"><img class="jn-img" src="${esc(typeof x.coverSrc === "string" && x.coverSrc.startsWith("https://norxcraftingmovement.com/media/journal/") ? x.coverSrc : "/media/journal/" + x.slug + "/cover")}" alt="${big ? esc(x.cover.alt || plain(x.a.title)) : ""}"${load} decoding="async"${cropStyle(x.cover)}></span>${big ? credit(x.cover) : ""}</figure>`
    : `<div class="jn-cover jn-blank${big ? " big" : ""}" aria-hidden="true"><span>${esc(labelOf(x.a))}</span></div>`;
};

// ---- list page ----
// [Claude] 1 Jan 2027 (แมน's Journal brief): the page opens on the articles. A short title, the chips, then the newest article
// larger and the rest in a grid (1 column on a phone, 2 on a tablet, 3 on a desktop). A card: photo, label, title, teaser
// (its first paragraph, without marks), reading time. Source dates and editorial notes stay on the article page.
const card = (x, i) => `<article class="jn-card${i === 0 ? " jn-lead" : ""}">${coverHtml(x, "card", i === 0)}<div class="jn-card-body"><p class="jn-cat">${esc(labelOf(x.a))}</p><h2 class="jn-card-title"><a href="/journal/${esc(x.slug)}/">${esc(plain(x.a.title))}</a></h2><p class="jn-teaser">${esc(plain(x.a.teaser))}</p><p class="jn-meta">อ่าน ${minutes(x.a)} นาที</p></div></article>`;
export function listMain(list, chip) {
  const have = CHIP_ORDER.filter((k) => list.some((x) => chipOf(x.a) === k));
  const pick = have.includes(chip) ? chip : "";
  const shown = pick ? list.filter((x) => chipOf(x.a) === pick) : list;
  const count = (k) => list.filter((x) => chipOf(x.a) === k).length;
  const chipLink = (href, name, n, on) => `<li><a class="jn-chip" href="${href}"${on ? ' aria-current="page"' : ""}>${esc(name)}<span class="jn-n"> ${n}</span></a></li>`;
  const chips = have.length > 1 ? `<nav class="jn-chips" aria-label="เลือกหมวดบทความ"><ul>${chipLink("/journal/", "ทั้งหมด", list.length, !pick)}${have.map((k) => chipLink("/journal/?c=" + k, CHIP_NAME[k], count(k), pick === k)).join("")}</ul></nav>` : "";
  const empty = `<p class="jn-empty">บทความชุดแรกกำลังจะขึ้นเร็ว ๆ นี้ ระหว่างนี้ดู <a href="/events/">นัดวิ่ง</a> หรือ <a href="/events/clubs/">รันคลับในเชียงราย</a> ได้</p>`;
  return `<header class="jn-top"><h1>JOURNAL</h1><p class="jn-lead-line">บทความสำหรับนักวิ่งถนนและนักวิ่งเทรล</p></header>
${chips}<div class="jn-list"${pick ? ` aria-label="${esc(CHIP_NAME[pick])}"` : ""}>${shown.map(card).join("") || empty}</div>`;
}

// ---- after-run guide (route articles) ----
export function afterRun(a, library) {
  if (!a.meetPoint) return "";
  const rows = nearbyPlaces({ meetPoint: a.meetPoint, nearby: [] }, library);
  if (!rows.length) return "";
  const meet = a.meetPoint.split(", ").map(Number);
  const card = (r, i) => {
    const go = r.at ? `https://www.google.com/maps/dir/?api=1&origin=${meet.join(",")}&destination=${r.at.join(",")}` : "";
    const review = r.gid ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.name)}&query_place_id=${r.gid}` : r.at ? `https://www.google.com/maps/search/?api=1&query=${r.at.join(",")}` : "";
    const note = r.norxNote || r.note || "";
    return `<li class="jn-place${i >= 2 ? " more" : ""}"><p class="jn-pkind">${esc(NEARBY_KINDS[r.kind] || "")}${r.norx ? ' <span class="jn-pick">NORX แนะนำ</span>' : ""}</p><h4>${esc(r.name)}</h4><p class="jn-pwhere">${esc([r.where, r.km !== null ? distanceText(r.km) : ""].filter(Boolean).join(" · "))}</p>${note ? `<p class="jn-pnote">${esc(note)}</p>` : ""}<p class="jn-pacts">${go ? `<a class="jn-btn" href="${esc(go)}" target="_blank" rel="noopener noreferrer">เส้นทางจากจุดนัดพบ</a>` : ""}${review ? `<a class="jn-btn" href="${esc(review)}" target="_blank" rel="noopener noreferrer">รีวิวและเวลาเปิด</a>` : ""}</p></li>`;
  };
  const group = (head, list) => !list.length ? "" : `<div class="jn-pgroup"><h3>${head}</h3><ul class="jn-plist" data-collapsed>${list.map(card).join("")}</ul>${list.length > 2 ? `<button type="button" class="jn-btn jn-pmore" hidden>ดูอีก ${list.length - 2} ที่</button>` : ""}</div>`;
  const checked = rows.map((r) => r.checked).filter(Boolean).sort().pop();
  return `<section class="jn-after" id="after-run" aria-labelledby="after-h"><p class="jn-kicker">Local Guide</p><h2 id="after-h">วิ่งเสร็จแล้ว<span class="jn-o">ไปไหนต่อ</span></h2>
<p>ร้านกาแฟ ร้านอาหาร และที่พัก รอบจุดนัดพบ ทุกที่มาจากแมนหรือคนในกลุ่ม แล้ว NORX เช็กบนแผนที่เอง</p>
<div class="jn-pgroups">${group("ที่กิน ที่นั่งพัก", rows.filter((r) => r.kind !== "stay"))}${group("ที่พัก มาค้างก่อนวิ่ง", rows.filter((r) => r.kind === "stay"))}</div>
<p class="jn-small">${checked ? "เช็กล่าสุด " + esc(shortDate(checked)) + " · " : ""}ระยะวัดเป็นเส้นตรงจากจุดนัดพบ · เวลาเปิดดูใน Google Maps เพราะร้านเปลี่ยนเวลาบ่อย</p>
<div class="jn-ask"><p><strong>มีร้านที่ชอบแวะหลังวิ่งแถวนี้ไหม</strong></p><p>บอก NORX ได้ เราจะไปเช็กก่อนใส่ในหน้านี้</p><a class="jn-btn" href="${PAGE_FB}" target="_blank" rel="noopener noreferrer">ทักแชทเพจ NORX</a></div></section>`;
}

// ---- one article ----
// [Claude] 1 Jan 2027 (แมน's brief): reading first. Title, reading time, photo, then the text in one column. The opening text
// is shown once: the teaser is its first paragraph, so it is not repeated above it (an older article whose teaser is a
// different sentence still shows it as the standfirst). "สรุปสั้น" and NORX Notes show only when the article has them.
// The end: sources with the date they were checked, share, 2 to 3 related articles, the way back to the list.
// No photo yet: the text starts right under the title (the list card still shows the dark box with the label).
const startsWith = (long, short) => !!short && plain(long).startsWith(plain(short));
export function related(x, list, n = 3) {
  const others = list.filter((y) => y.slug !== x.slug), same = others.filter((y) => chipOf(y.a) === chipOf(x.a));
  return [...same, ...others.filter((y) => !same.includes(y))].slice(0, n);
}
export function articleMain(x, { library = PLACES, event = null, list = [] } = {}) {
  const a = x.a, chip = chipOf(a);
  const lede = a.summary || a.teaser || "", stand = a.summary && !startsWith(a.summary, a.teaser) ? a.teaser : "";
  const secs = (a.sections || []).map((s) => `<section class="jn-sec"><h2>${inline(s.heading)}</h2>${paras(s.body)}</section>`).join("");
  const tk = (a.takeaways || []).filter(Boolean);
  const sum = tk.length ? `<aside class="jn-sum" aria-label="สรุปสั้น"><p class="jn-kicker">สรุปสั้น</p><ul>${tk.map((t) => `<li>${inline(t)}</li>`).join("")}</ul></aside>` : "";
  const note = typeof a.sourcesNote === "string" && a.sourcesNote.trim() ? `<div class="jn-src-note">${paras(a.sourcesNote)}</div>` : "";
  const checked = thaiDay(a.checkedAt);
  const src = (a.sources || []).length || note ? `<section class="jn-src" aria-labelledby="src-h"><h2 id="src-h">แหล่งข้อมูล</h2>${note}<ul>${(a.sources || []).map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a>${s.note ? `<br><span>${esc(s.note)}</span>` : ""}</li>`).join("")}</ul>
${checked ? `<p class="jn-small">ตรวจแหล่งข้อมูลล่าสุด ${esc(checked)}</p>` : ""}</section>` : "";
  const run = event ? `<section class="jn-run"><p class="jn-kicker">วิ่งเส้นนี้กับ NORX</p><p class="jn-run-t">${esc(event.title)}</p><a class="jn-btn light" href="/events/${esc(event.slug)}/">ดูหน้านัดนี้</a></section>` : "";
  const more = related(x, list);
  const rel = more.length ? `<section class="jn-rel" aria-labelledby="rel-h"><h2 id="rel-h">อ่านต่อ</h2><ul>${more.map((y) => `<li class="jn-rcard">${coverHtml(y, "card")}<div><p class="jn-cat">${esc(labelOf(y.a))}</p><h3><a href="/journal/${esc(y.slug)}/">${esc(plain(y.a.title))}</a></h3><p class="jn-meta">อ่าน ${minutes(y.a)} นาที</p></div></li>`).join("")}</ul></section>` : "";
  const norx = typeof a.norxNote === "string" && a.norxNote.trim() ? `<aside class="jn-norx"><p class="jn-kicker">NORX Notes</p>${paras(a.norxNote)}</aside>` : "";
  return `<article class="jn-art">
<header class="jn-art-head"><nav class="jn-crumb" aria-label="ตำแหน่งหน้า"><a href="/journal/">Journal</a><span aria-hidden="true"> / </span><a href="/journal/?c=${chip}">${esc(labelOf(a))}</a></nav>
<h1>${esc(plain(a.title))}</h1>
<p class="jn-by">${esc(a.author?.name && a.author.name !== "NORX" ? "โดย " + a.author.name : "NORX")}<span aria-hidden="true"> · </span>อ่าน ${minutes(a)} นาที</p></header>
${x.cover ? coverHtml(x, "big") : ""}
<div class="jn-body">
${stand ? `<p class="jn-stand">${inline(stand)}</p>` : ""}<div class="jn-lede">${paras(lede)}</div>
${sum}${secs}${norx}
</div>
${afterRun(a, library)}
<footer class="jn-end">${src}${run}
<div class="jn-acts"><button type="button" class="jn-btn" id="jn-share" hidden>แชร์บทความ</button><a class="jn-btn" href="/journal/">ดูบทความทั้งหมด</a></div>
</footer>
</article>${rel}`;
}

// ---- page shell ----
function head({ title, desc, url, image, share, ld }) {
  return `<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="${ld ? "article" : "website"}"><meta property="og:site_name" content="NORX : Crafting Movement"><meta property="og:locale" content="th_TH">
<meta property="og:url" content="${esc(url)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
${share ? `<meta property="og:image" content="${esc(share)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">`
  : image ? `<meta property="og:image" content="${esc(image)}"><meta name="twitter:card" content="summary_large_image">` : ""}
${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>` : ""}`;
}
const SHARE = `<script>(()=>{const b=document.getElementById("jn-share");if(!b)return;b.hidden=false;b.addEventListener("click",async()=>{const d={title:document.title,url:location.href.split("#")[0].split("?")[0]};try{if(navigator.share){await navigator.share(d);return}await navigator.clipboard.writeText(d.url);b.textContent="คัดลอกลิงก์แล้ว";setTimeout(()=>{b.textContent="แชร์บทความ"},2000)}catch{}});document.querySelectorAll(".jn-pgroup").forEach(g=>{const l=g.querySelector(".jn-plist"),m=g.querySelector(".jn-pmore");if(l&&m){m.hidden=false;m.addEventListener("click",()=>{delete l.dataset.collapsed;m.hidden=true})}else if(l)delete l.dataset.collapsed})})();</script>`;
export function fill(shell, headHtml, mainHtml, script = "") {
  // Callbacks insert the text as is: a string replacement would read "$'", "$&" or "$$" in article text as tokens (Codex #122).
  return shell.replace(/<title>[^<]*<\/title>\s*<!--J_HEAD-->/, () => headHtml).replace("<!--J_MAIN-->", () => mainHtml).replace("<!--J_SCRIPT-->", () => script);
}

async function shellText(env, origin) {
  // html_handling "auto-trailing-slash" answers "/journal/shell.html" with a 307, so ask for the extensionless path (Codex #122 P1).
  let r = await env.ASSETS.fetch(new Request(origin + "/journal/shell"));
  if (r.status >= 300 && r.status < 400 && r.headers.get("Location")) r = await env.ASSETS.fetch(new Request(new URL(r.headers.get("Location"), origin)));
  if (!r.ok) throw new Error("SHELL");
  return r.text();
}
// GPT review 1 Jan P2: no-cache, so a browser or Cloudflare asks again each time and an article taken off stops showing at once.
const html = (body, method, status = 200, cache = "no-cache") => new Response(method === "HEAD" ? null : body, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": cache, "X-Content-Type-Options": "nosniff" } });
const unavailable = () => new Response("<!doctype html><meta charset=utf-8><title>NORX</title><p>โหลดบทความไม่ได้ตอนนี้ ลองใหม่อีกครั้ง</p>", { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Retry-After": "300", "Cache-Control": "no-store" } });

import { demoArticles, wantsJournalDemo, demoLinks } from "./journal-demo.mjs";
const demoHtml = (body, method) => html(demoLinks(body).replace("<head>", '<head><meta name="robots" content="noindex">'), method, 200, "no-store");

export async function journalFetch(request, env) {
  const url = new URL(request.url), p = url.pathname;
  let m;
  if (!LIST.test(p) && !ONE.test(p) && !COVER.test(p)) return null;
  if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  const origin = url.origin === PROD ? PROD : url.origin;
  if ((m = COVER.exec(p))) {
    try {
      const x = env.EVENTS_DB && (await publicArticle(env.EVENTS_DB, m[1]));
      // /share = the 1200x630 picture cut by the owner's crop (made in the admin); only while the article is published.
      const key = m[2] === "share" ? shareKeyOf(x?.cover) : x?.cover?.key;
      const obj = key && env.MEDIA_BUCKET && (await env.MEDIA_BUCKET.get(key));
      if (!obj) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
      // Same rule as Run Clubs logos: no-cache + ETag (the key names the file), so a hidden article's cover stops at once.
      const etag = '"' + key.replace(/[^A-Za-z0-9._/-]/g, "") + '"';
      const h = { "Content-Type": obj.httpMetadata?.contentType || "image/jpeg", "Cache-Control": "no-cache", ETag: etag, "X-Content-Type-Options": "nosniff" };
      if (request.headers.get("If-None-Match") === etag) return new Response(null, { status: 304, headers: h });
      return new Response(request.method === "HEAD" ? null : obj.body, { headers: h });
    } catch { return new Response(null, { status: 404 }); }
  }
  if (p === "/journal") return Response.redirect(origin + "/journal/" + url.search, 301);
  if (wantsJournalDemo(url)) { // preview only: แมน's 11 rewritten articles (src/journal-11.mjs), with the live covers when the database has them
    let shell; try { shell = await shellText(env, url.origin); } catch { return unavailable(); }
    let live = []; try { live = env.EVENTS_DB ? await publicArticles(env.EVENTS_DB) : []; } catch { live = []; }
    const demo = demoArticles(live);
    if (LIST.test(p)) return demoHtml(fill(shell, head({ title: "Journal — NORX", desc: "ตัวอย่าง", url: origin + "/journal/" }), listMain(demo, url.searchParams.get("c") || "")), request.method);
    const d = demo.find((x) => x.slug === ONE.exec(p)?.[1]);
    if (!d) return Response.redirect(origin + "/journal/?demo=journal", 302);
    return demoHtml(fill(shell, head({ title: plain(d.a.title) + " — NORX Journal", desc: plain(d.a.teaser), url: origin + "/journal/" + d.slug + "/" }), articleMain(d, { library: PLACES, event: null, list: demo }), SHARE), request.method);
  }
  if (!env.EVENTS_DB) return unavailable();
  if (LIST.test(p)) {
    let list, shell;
    try { [list, shell] = await Promise.all([publicArticles(env.EVENTS_DB), shellText(env, url.origin)]); } catch { return unavailable(); }
    const chip = url.searchParams.get("c") || "";
    const desc = "บทความเรื่องวิ่งถนนและเทรล อุปกรณ์ ความปลอดภัย และเส้นทางวิ่งในเชียงราย จาก NORX : Crafting Movement · Running and trail running in Chiang Rai";
    return html(fill(shell, head({ title: "เรื่องวิ่งถนนและเทรลเชียงราย · Journal — NORX", desc, url: origin + "/journal/" }), listMain(list, chip)), request.method);
  }
  m = ONE.exec(p);
  if (!m[2]) return Response.redirect(origin + "/journal/" + m[1] + "/", 301);
  let x, shell, list = [], library = PLACES, event = null;
  try {
    [x, shell, list] = await Promise.all([publicArticle(env.EVENTS_DB, m[1]), shellText(env, url.origin), publicArticles(env.EVENTS_DB)]);
    if (x?.a?.meetPoint) { const [hidden, added] = await Promise.all([hiddenPlaces(env.EVENTS_DB), addedPlaces(env.EVENTS_DB)]); library = [...PLACES, ...added].filter((pl) => !hidden.has(pl.id)); }
    if (x?.a?.eventSlug) { const r = await env.EVENTS_DB.prepare("SELECT slug,content FROM events WHERE slug=?1 AND status='published'").bind(x.a.eventSlug).first(); const c = r && parse(r.content); if (c?.title) event = { slug: r.slug, title: c.title }; }
  } catch { return unavailable(); }
  if (!x) {
    let sh; try { sh = await shellText(env, url.origin); } catch { return unavailable(); }
    return html(fill(sh, head({ title: "ไม่พบบทความนี้ — NORX", desc: "ไม่พบบทความนี้ใน Journal ของ NORX", url: origin + "/journal/" }).replace(/<link rel="canonical"[^>]*>/, '<meta name="robots" content="noindex">'),
      `<div class="jn-top"><h1>ไม่พบบทความนี้</h1><p class="jn-lead">บทความอาจถูกย้ายหรือเอาออกแล้ว</p><p><a class="jn-btn" href="/journal/">ดูบทความทั้งหมด</a></p></div>`), request.method, 404, "no-store");
  }
  const a = x.a, link = origin + "/journal/" + x.slug + "/", image = x.cover ? origin + "/media/journal/" + x.slug + "/cover" : null;
  // ?v= names the picture, so Facebook and LINE fetch a new one after the owner changes the crop.
  const sk = shareKeyOf(x.cover), share = sk ? origin + "/media/journal/" + x.slug + "/share?v=" + /share-([0-9a-f]{16}-[0-9a-f]{8})\.jpg$/.exec(sk)[1] : null; // whole name (Codex #134 P2)
  const ld = { "@context": "https://schema.org", "@type": "Article", headline: plain(a.title), description: plain(a.teaser), inLanguage: "th", mainEntityOfPage: link,
    datePublished: x.publishedAt, dateModified: x.updatedAt || x.publishedAt, author: { "@type": a.author?.name && a.author.name !== "NORX" ? "Person" : "Organization", name: a.author?.name || "NORX" },
    publisher: { "@type": "Organization", name: "NORX : Crafting Movement", url: PROD + "/" }, ...(image ? { image: [image] } : {}) };
  return html(fill(shell, head({ title: plain(a.title) + " — NORX Journal", desc: plain(a.teaser), url: link, image, share, ld }), articleMain(x, { library, event, list }), SHARE), request.method);
}
