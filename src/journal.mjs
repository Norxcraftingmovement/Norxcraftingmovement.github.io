// [Claude] 1 Jan 2027. Journal articles (แมน "ผ่าน" the Journal mockup, 1 Jan 2027 08:30; writing moved to Claude the same
// morning: "เราจะย้ายมาให้ cluade ทำแล้วไม่ใช่เหรอ"). A draft comes in by the intake (test system) or the owner's file import,
// waits in the /admin inbox, and shows on the website only after the owner presses "แสดงบนเว็บ". Nothing here publishes
// by itself. The article contract is the Writer contract kept from norx-website-v2 (backend/scripts/content/
// article-inbox.mjs, validateArticle), so GPT's drafts still fit, plus an optional byline (author) and the "routes" category.
//
// Cleaning (GPT's 31 Dec draft showed both): tracking parameters are taken off every link, and chat leftovers
// ("CDC+1", "[image](...)", "&#x20;", markdown marks) are taken out of the text. The website shows text only, never HTML.
//
// Cover photo: only a Wikimedia Commons file, checked against Commons' own answer (licence, author, no restriction),
// never the sender's word. The file is copied once into the event media bucket and credited on the page. Anything else
// (NORX photo key, no file, a failed check) leaves the cover "pending": the page shows a black box with the category.

export const ARTICLE_ID = /^[a-zA-Z0-9_-]{1,100}$/;
// knowledge added 1 Jan 2027 for แมน's own articles (Journal round 2: มารยาทบนเส้นทาง, ก่อนลงสนาม).
export const CATEGORIES = { training: "เทคนิคและการซ้อม", gear: "อุปกรณ์", problems: "ปัญหาที่พบบ่อย", news: "ข่าววงการวิ่ง", routes: "เส้นทาง", knowledge: "ความรู้เรื่องวิ่ง" };
// 1 Jan 2027 (แมน's own articles have neither): สรุปสั้น may be empty or 3 to 5 lines, and NORX Notes may be empty.
const takeawaysOk = (t) => t.length === 0 || (t.length >= 3 && t.length <= 5 && t.every(Boolean));
export const CONTENT_TYPES = ["guide", "current", "safety"];
export const DRAFTS_MAX = 20;
const STATUSES = ["draft", "returned", "published", "hidden", "rejected"];

export class JournalError extends Error { constructor(message) { super(message); this.userMessage = message; } }

// ---- text and links ----
const ENT = { "&amp;": "&", "&nbsp;": " ", "&#x20;": " ", "&#32;": " ", "&quot;": '"', "&#39;": "'", "&lt;": "<", "&gt;": ">" };
/** Plain text as the website shows it. Chat leftovers out; paragraphs kept (blank line between). */
export function cleanText(v) {
  if (typeof v !== "string") return "";
  let s = v.replace(/\r\n?/g, "\n").replace(/[\u200b\u200c\u200d\u2060\ufeff]/g, "")
    .replace(/&(?:amp|nbsp|quot|lt|gt|#x20|#32|#39);/gi, (m) => ENT[m.toLowerCase()])
    .replace(/!?\[image\]\([^)\n]*\)/gi, "")                     // chat favicon pictures
    .replace(/\[([^\]\n]+)\]\((?:https?:)?[^)\s]+\)/g, "$1")     // markdown link: keep its words
    .replace(/<[^>\n]*>/g, "")                                   // stray tags
    .replace(/\*\*|__/g, "")
    .replace(/\\([&*_\[\]()#])/g, "$1");
  const lines = s.split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim())
    .filter((l) => !/^[\w.-]{2,40}\+\d{1,2}$/.test(l));            // citation chips such as "CDC+1", "prod.nyrr.org+1"
  return lines.join("\n").replace(/^#{1,6}\s+/gm, "").replace(/\n{3,}/g, "\n\n").trim();
}
const TRACKING = /^(utm_[a-z0-9_]+|fbclid|gclid|dclid|gbraid|wbraid|msclkid|igshid|mc_cid|mc_eid|_hsenc|_hsmi|srsltid|yclid)$/i;
/** https only, no user or password, tracking parameters removed. null when not a usable link. */
export function cleanUrl(v) {
  if (typeof v !== "string" || v.length > 1000) return null;
  let u; try { u = new URL(v.trim()); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password) return null;
  for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
  return u.href;
}
/** "19.9, 99.62" inside Chiang Rai province's box only (NORX covers Chiang Rai, แมน 30 Dec 2026). */
export function latLng(v) {
  const m = typeof v === "string" && /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(v);
  if (!m) return null;
  const lat = +m[1], lng = +m[2];
  return lat >= 19.0 && lat <= 20.6 && lng >= 99.2 && lng <= 100.7 ? lat + ", " + lng : null;
}
const text = (v, n = 12000) => { const s = cleanText(v); return s && s.length <= n ? s : null; };
// GPT review 1 Jan P2: compare year, month and day; new Date("2026-13-01").toISOString() throws and stopped the whole batch.
const day = (v) => { const m = typeof v === "string" && /^(\d{4})-(\d{2})-(\d{2})$/.exec(v); if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]; };
export const slugOf = (id) => String(id).toLowerCase().replace(/_/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "article";
export const commonsTitle = (v) => typeof v === "string" && v.length <= 230 && /^File:[^\x00-\x1f|#?<>\\/]+\.(jpe?g|png)$/i.test(v);

/**
 * One article as the website will show it, or { problems } in Thai. now = the intake day (YYYY-MM-DD, Thai time).
 * Accepts GPT's fields (teaser, summary, sections as [heading, body] pairs, takeaways, sources {name,url}, checkedAt,
 * reviewTrigger, norxNote, scope, rightsStatus, imageBrief) and Claude's optional author.
 */
export function readArticle(a, today) {
  const bad = [];
  if (!a || typeof a !== "object" || Array.isArray(a)) return { problems: ["ไม่ใช่บทความ"] };
  const id = typeof a.id === "string" && ARTICLE_ID.test(a.id) ? a.id : null;
  const title = text(a.title, 240), teaser = text(a.teaser, 500), summary = text(a.summary, 1200);
  if (!id || !title || !teaser) bad.push("ชื่อเรื่องและคำโปรย");
  const category = Object.hasOwn(CATEGORIES, a.category) ? a.category : null, contentType = CONTENT_TYPES.includes(a.contentType) ? a.contentType : "guide";
  if (!category) bad.push("หมวด");
  const sections = Array.isArray(a.sections) && a.sections.length >= 1 && a.sections.length <= 8
    ? a.sections.map((x) => { const h = Array.isArray(x) ? x[0] : x?.heading, b = Array.isArray(x) ? x[1] : x?.body; return { heading: text(h, 240), body: text(b) }; }) : null;
  if (!sections || sections.some((x) => !x.heading || !x.body)) bad.push("เนื้อหาบทความ");
  const takeaways = Array.isArray(a.takeaways) ? a.takeaways.map((x) => text(x, 500)) : [];
  if (!takeawaysOk(takeaways)) bad.push("สรุปสั้น 3 ถึง 5 ข้อ (หรือไม่ใส่)");
  const sources = Array.isArray(a.sources) && a.sources.length >= 1 && a.sources.length <= 12
    ? a.sources.map((x) => ({ name: text(x?.name, 300), url: cleanUrl(x?.url), note: text(x?.note, 300) })) : null;
  if (!sources || sources.some((x) => !x.name || !x.url)) bad.push("แหล่งที่มา (ลิงก์ https)");
  if (!day(a.checkedAt) || (today && a.checkedAt > today)) bad.push("วันที่ตรวจแหล่งที่มา");
  const norxNote = typeof a.norxNote === "string" ? cleanText(a.norxNote) : ""; // "" when left out (1 Jan 2027)
  if (norxNote.length > 2000) bad.push("NORX Notes (ยาวเกิน 2000 ตัวอักษร)");
  const name = a.author === undefined || a.author === null ? "NORX" : text(typeof a.author === "string" ? a.author : a.author?.name, 80);
  if (!name) bad.push("ชื่อผู้เขียน");
  if (a.image || (a.publishedAt !== undefined && a.publishedAt !== null)) bad.push("ต้องเป็นร่าง ยังไม่มีรูปหรือวันเผยแพร่");
  const cov = a.imageBrief?.cover;
  const coverBrief = cov && typeof cov === "object" ? {
    alt: text(cov.alt, 300), sourceType: ["norx", "external", "diagram"].includes(cov.sourceType) ? cov.sourceType : null,
    file: commonsTitle(cov.externalFile?.title) ? cov.externalFile.title : null, assetKey: typeof cov.assetKey === "string" ? cov.assetKey.slice(0, 60) : null,
    referenceUrl: cleanUrl(cov.referenceUrl), visual: text(cov.visual, 800), note: text(cov.rightsNote, 500) } : null;
  // Route articles (แมน "ใส่", 1 Jan 2027): the meet point ("lat, lng") lets the page show "วิ่งเสร็จแล้วไปไหนต่อ" from the
  // NORX place library, and eventSlug links the NORX run on that route.
  const meetPoint = a.meetPoint === undefined || a.meetPoint === null ? null : latLng(a.meetPoint);
  if (a.meetPoint !== undefined && a.meetPoint !== null && !meetPoint) bad.push("จุดนัดพบ (ละติจูด, ลองจิจูด)");
  const eventSlug = typeof a.eventSlug === "string" && /^[a-z0-9][a-z0-9-]{1,79}$/.test(a.eventSlug) ? a.eventSlug : null;
  // The owner's idea this article was written from (ideas typed in /admin, 1 Jan 2027); only its id shape is checked here.
  const ideaId = typeof a.ideaId === "string" && IDEA_ID.test(a.ideaId) ? a.ideaId : null;
  if (bad.length) return { problems: bad };
  return { article: { id, title, teaser, summary: summary && summary !== teaser ? summary : null, category, contentType, author: { name },
    sections, takeaways, sources, checkedAt: a.checkedAt, norxNote,
    reviewTrigger: text(a.reviewTrigger, 1000), scope: text(a.scope, 2000), rightsStatus: text(a.rightsStatus, 1000), coverBrief, meetPoint, eventSlug, ...(ideaId ? { ideaId } : {}) } };
}

/** Minutes to read: Thai has no spaces between words, so count characters (about 500 a minute). */
export function readMinutes(article) {
  const n = [article.teaser, article.summary, ...article.sections.flatMap((s) => [s.heading, s.body]), ...(article.takeaways || []), article.norxNote || ""].join("").length;
  return Math.max(1, Math.round(n / 500));
}

// ---- cover photo from Wikimedia Commons ----
const UA = "NORXJournal/1.0 (https://norxcraftingmovement.com/)";
const MAX_PHOTO = 1500000;
const LICENSES = { "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/", "CC BY 3.0": "https://creativecommons.org/licenses/by/3.0/",
  "CC BY 2.0": "https://creativecommons.org/licenses/by/2.0/", "CC BY-SA 4.0": "https://creativecommons.org/licenses/by-sa/4.0/",
  "CC BY-SA 3.0": "https://creativecommons.org/licenses/by-sa/3.0/", "CC BY-SA 2.0": "https://creativecommons.org/licenses/by-sa/2.0/",
  "CC0": "https://creativecommons.org/publicdomain/zero/1.0/" };
const meta = (v) => (typeof v === "string" ? v.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().slice(0, 200) : "");
// Commons answers with upload.wikimedia.org or, since around Jan 2027, thumb.wikimedia.org plus utm_ parameters. Both are
// Wikimedia's own image hosts; the parameters are dropped, so none is sent or kept.
const IMAGE_HOSTS = new Set(["upload.wikimedia.org", "thumb.wikimedia.org"]);
const commonsImage = (v) => { try { const u = new URL(v); if (u.protocol !== "https:" || !IMAGE_HOSTS.has(u.host) || u.username || u.password || !u.pathname.startsWith("/wikipedia/commons/") || /\.svg/i.test(u.pathname)) return null; u.search = ""; u.hash = ""; return u.href; } catch { return null; } };
async function limited(res, max) {
  if (res.status !== 200 || Number(res.headers.get("content-length") || 0) > max || !res.body) throw new Error("UNAVAILABLE");
  const reader = res.body.getReader(), parts = []; let size = 0;
  try { for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > max) throw new Error("TOO_LARGE"); parts.push(value); } }
  finally { await reader.cancel().catch(() => {}); }
  const out = new Uint8Array(size); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
const magic = (b, mime) => (mime === "image/jpeg" ? b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff : mime === "image/png" ? b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 : false);
const hex = async (bytes) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((n) => n.toString(16).padStart(2, "0")).join("");

/**
 * Check a Commons file by Commons' own answer and fetch a 1200px copy. Returns { bytes, mime, credit } or throws.
 * credit = { author, license, licenseUrl, pageUrl }.
 */
export async function commonsPhoto(title, fetchImpl = fetch) {
  if (!commonsTitle(title)) throw new Error("NAME");
  const q = new URL("https://commons.wikimedia.org/w/api.php");
  for (const [k, v] of Object.entries({ action: "query", format: "json", formatversion: "2", titles: title, prop: "imageinfo", iiprop: "url|mime|mediatype|extmetadata",
    iiurlwidth: "1200", iiextmetadatafilter: "Artist|Attribution|LicenseShortName|LicenseUrl|Restrictions" })) q.searchParams.set(k, v);
  const opts = { redirect: "manual", headers: { "User-Agent": UA, "Api-User-Agent": UA } };
  const data = JSON.parse(new TextDecoder().decode(await limited(await fetchImpl(q.href, opts), 300000)));
  const page = data?.query?.pages?.[0], info = page?.imageinfo?.[0], m = info?.extmetadata;
  if (!info || page.missing || info.mediatype !== "BITMAP" || meta(m?.Restrictions?.value)) throw new Error("RIGHTS");
  const license = meta(m?.LicenseShortName?.value), licenseUrl = LICENSES[license];
  let declared = meta(m?.LicenseUrl?.value).replace(/^http:/, "https:"); if (declared && !declared.endsWith("/")) declared += "/";
  const author = meta(m?.Attribution?.value) || meta(m?.Artist?.value);
  if (!licenseUrl || (license !== "CC0" && declared !== licenseUrl) || !author) throw new Error("RIGHTS");
  let pageUrl; try { const p = new URL(info.descriptionurl); pageUrl = p.protocol === "https:" && p.hostname === "commons.wikimedia.org" && p.pathname.startsWith("/wiki/File:") ? p.href : null; } catch { pageUrl = null; }
  const mime = info.thumbmime || info.mime, fileUrl = commonsImage(String(info.thumburl || info.url || "").replace(/^\/\//, "https://"));
  if (!pageUrl || !fileUrl || !["image/jpeg", "image/png"].includes(mime)) throw new Error("FILE");
  const res = await fetchImpl(fileUrl, opts);
  if ((res.headers.get("content-type") || "").split(";")[0] !== mime) throw new Error("FILE");
  const bytes = await limited(res, MAX_PHOTO);
  if (!magic(bytes, mime)) throw new Error("FILE");
  return { bytes, mime, credit: { author, license, licenseUrl, pageUrl } };
}
const COVER_WHY = { none: "นักเขียนยังไม่ได้เลือกรูป", norx: "รูปจากคลัง NORX ยังไม่ได้ต่อเข้าระบบ", NAME: "ชื่อไฟล์รูปไม่ถูกต้อง",
  RIGHTS: "ตรวจสิทธิ์รูปจาก Wikimedia Commons ไม่ผ่าน", FILE: "เปิดไฟล์รูปไม่ได้", TOO_LARGE: "ไฟล์รูปใหญ่เกิน", UNAVAILABLE: "ติดต่อ Wikimedia Commons ไม่ได้" };
/** Cover state for an article: copies a checked Commons photo into media, or says why the cover waits. */
async function coverFor(article, { media, fetchImpl, dryRun }) {
  const b = article.coverBrief, alt = b?.alt || article.title;
  if (!b?.file) return { state: "pending", why: COVER_WHY[b?.sourceType === "norx" ? "norx" : "none"], alt };
  if (dryRun) return { state: "pending", why: "ตรวจรูปตอนนำเข้าจริง", alt };
  if (!media) return { state: "pending", why: "ยังไม่ได้เชื่อมที่เก็บรูป", alt, retry: true };
  try {
    const p = await commonsPhoto(b.file, fetchImpl), sha = await hex(p.bytes);
    const key = "journal/" + slugOf(article.id) + "/cover-" + sha.slice(0, 16) + (p.mime === "image/png" ? ".png" : ".jpg");
    await media.put(key, p.bytes, { httpMetadata: { contentType: p.mime }, customMetadata: { purpose: "journal-cover", source: p.credit.pageUrl } });
    return { state: "ok", key, mime: p.mime, alt, file: b.file, ...p.credit };
  } catch (e) { const code = COVER_WHY[e.message] ? e.message : "UNAVAILABLE";
    // Commons or the file not answering can pass; a failed rights check or a bad name cannot (GPT review 1 Jan P2).
    return { state: "pending", why: COVER_WHY[code], alt, ...(["UNAVAILABLE", "FILE"].includes(code) ? { retry: true } : {}) }; }
}

// ---- database ----
const canon = (v) => (Array.isArray(v) ? "[" + v.map(canon).join(",") + "]"
  : v && typeof v === "object" ? "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}" : JSON.stringify(v ?? null));
const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };
async function row(db, id) { return db.prepare("SELECT id,slug,status,article,cover,feedback,receipt,received_at,updated_at,published_at FROM journal_articles WHERE id=?1").bind(id).first(); }
const REASON = { INVALID: "บทความไม่ครบ", LIVE: "บทความนี้อยู่บนเว็บแล้ว ระบบไม่ทับ", REJECTED: "แมนไม่ใช้บทความนี้แล้ว", FULL: "บทความรอตรวจครบ " + DRAFTS_MAX + " เรื่องแล้ว ตรวจของเดิมก่อน", SLUG: "ชื่อลิงก์ซ้ำกับบทความอื่น" };

/**
 * One article item of an intake batch. Returns { kind:"article", id, status, reason?, message? }.
 * status: created | changed | unchanged | held | rejected. A returned article sent again becomes a draft again.
 */
export async function intakeArticle(db, item, { batchId, now = Date.now(), dryRun = false, media = null, fetchImpl = (...a) => globalThis.fetch(...a), actor = "intake" } = {}) {
  const today = new Date(now + 7 * 3600e3).toISOString().slice(0, 10), t = new Date(now).toISOString();
  const { kind, ...raw } = item || {};
  const r = readArticle(raw, today), id = r.article?.id ?? (typeof raw.id === "string" ? raw.id : null);
  const out = (status, reason, extra = {}) => ({ kind: "article", id, status, ...(reason ? { reason, message: reason === "INVALID" ? REASON.INVALID + ": " + r.problems.join(", ") : REASON[reason] } : {}), ...extra });
  if (r.problems) return out("rejected", "INVALID");
  const a = r.article, old = await row(db, a.id);
  if (old) {
    if (old.status === "rejected") return out("unchanged", "REJECTED");
    // The owner's own edits are not the writer's text: compare what the writer sent last time (1 Jan 2027, owner edits).
    const same = canon(writerView(parse(old.article))) === canon(a);
    if (["published", "hidden"].includes(old.status)) return same ? out("unchanged") : out("held", "LIVE");
    if (same) {
      // Same draft sent again: try the cover once more if it waited on a passing fault. The text and status stay as they are.
      const oc = parse(old.cover), retry = oc?.state === "pending" && oc.retry && a.coverBrief?.file;
      // The preview says so, so the import button can be pressed for a retry (1 Jan 2027: it stayed grey before).
      if (dryRun) return retry ? out("changed", null, { message: "ลองดึงภาพปกอีกครั้ง" }) : out("unchanged");
      if (!retry) return out("unchanged");
      const cover = await coverFor(a, { media, fetchImpl });
      if (cover.state !== "ok") return out("unchanged");
      const res = await db.prepare("UPDATE journal_articles SET cover=?2, updated_at=?3, updated_by=?4 WHERE id=?1 AND updated_at=?5 AND status IN ('draft','returned')")
        .bind(a.id, JSON.stringify(cover), t, actor, old.updated_at).run();
      return res.meta?.changes ? out("changed", null, { cover: "ok" }) : out("unchanged");
    }
    if (dryRun) return out("changed");
    // A cover the owner set or took off himself stays; otherwise a new photo brief is checked again.
    const oldCover = parse(old.cover);
    const cover = oldCover?.by === "owner" || (canon(parse(old.article)?.coverBrief) === canon(a.coverBrief) && oldCover) ? oldCover : await coverFor(a, { media, fetchImpl });
    // A field the owner changed keeps his words; the writer's new text waits beside it (writerVersion).
    const merged = keepOwner(parse(old.article), a);
    const res = await db.prepare("UPDATE journal_articles SET status='draft', article=?2, cover=?3, receipt=?4, received_at=?5, updated_at=?5, updated_by=?6 WHERE id=?1 AND updated_at=?7")
      .bind(a.id, JSON.stringify(merged), JSON.stringify(cover), batchId, t, actor, old.updated_at).run();
    if (!res.meta?.changes) return out("unchanged");
    return out("changed", null, { revision: old.status === "returned" });
  }
  const waiting = await db.prepare("SELECT COUNT(*) AS n FROM journal_articles WHERE status IN ('draft','returned')").first();
  if ((waiting?.n || 0) >= DRAFTS_MAX) return out("held", "FULL");
  let slug = slugOf(a.id);
  const clash = await db.prepare("SELECT id FROM journal_articles WHERE slug=?1").bind(slug).first();
  if (clash) slug = slug.slice(0, 90) + "-" + (await hex(new TextEncoder().encode(a.id))).slice(0, 6);
  if (dryRun) return out("created");
  const cover = await coverFor(a, { media, fetchImpl });
  try {
    await db.prepare("INSERT INTO journal_articles(id,slug,status,article,cover,receipt,received_at,updated_at,updated_by) VALUES (?1,?2,'draft',?3,?4,?5,?6,?6,?7)")
      .bind(a.id, slug, JSON.stringify(a), JSON.stringify(cover), batchId, t, actor).run();
  } catch (e) { if (/UNIQUE/i.test(String(e?.message))) return out("held", "SLUG"); throw e; }
  return out("created");
}

const card = (x) => {
  const a = parse(x.article) || {}, c = parse(x.cover) || { state: "pending" };
  return { id: "article:" + x.id, articleId: x.id, slug: x.slug, type: "article", status: x.status, title: a.title, date: String(x.received_at || "").slice(0, 10),
    receivedAt: x.received_at, publishedAt: x.published_at, revision: x.updated_at, feedback: x.feedback || null, article: a, readMinutes: a.sections ? readMinutes(a) : 1,
    cover: c.state === "ok" ? { ok: true, source: c.source === "norx" ? "norx" : "commons", alt: c.alt, author: c.author, license: c.license, pageUrl: c.pageUrl,
      credit: c.credit, focus: FOCUS.includes(c.focus) ? c.focus : "center", crop: cropOf(c.crop, c.focus), share: !!c.shareKey } : { ok: false, why: c.why || COVER_WHY.none } };
};
/** Drafts waiting for the owner (the inbox). */
export async function inboxArticles(db) {
  try { return ((await db.prepare("SELECT * FROM journal_articles WHERE status='draft' ORDER BY received_at").all()).results || []).map(card); }
  catch (e) { if (/no such table/i.test(String(e?.message))) return []; throw e; }
}
/** Everything the owner has decided on, except articles not used (the management list under "บทความ"). */
export async function managedArticles(db) {
  try { return ((await db.prepare("SELECT * FROM journal_articles WHERE status IN ('returned','published','hidden') ORDER BY COALESCE(published_at, received_at) DESC LIMIT 100").all()).results || []).map(card); }
  catch (e) { if (/no such table/i.test(String(e?.message))) return []; throw e; }
}
/** What the writer needs to see next time: every article's id, title, state and the owner's note. */
export async function writerFeed(db) {
  try {
    const { results } = await db.prepare("SELECT id,status,article,feedback FROM journal_articles ORDER BY received_at DESC LIMIT 200").all();
    return results.map((x) => ({ id: x.id, title: parse(x.article)?.title || x.id, status: x.status, ...(x.status === "returned" && x.feedback ? { feedback: x.feedback } : {}) }));
  } catch { return []; }
}

const MOVES = { publish: ["draft", "published"], return: ["draft", "returned"], reject: ["draft", "rejected"], hide: ["published", "hidden"], show: ["hidden", "published"] };
/** Owner's buttons. publish/show put it on the website; hide takes it off; return sends the note to the writer. */
/**
 * revision = the card's updated_at. It must match: the owner decides on the version he read, not one that arrived
 * after (GPT review 1 Jan P1).
 */
export async function decide(db, actor, id, move, note, now = Date.now(), revision) {
  if (typeof id !== "string" || !ARTICLE_ID.test(id) || !Object.hasOwn(MOVES, move)) throw new JournalError("ไม่พบบทความนี้");
  const x = await row(db, id);
  if (!x) throw new JournalError("ไม่พบบทความนี้");
  if (typeof revision !== "string" || revision !== x.updated_at) throw new JournalError("บทความนี้มีฉบับใหม่เข้ามา เปิดหน้าใหม่แล้วอ่านอีกครั้งก่อนกด");
  const [from, to] = MOVES[move];
  if (x.status !== from) throw new JournalError(x.status === "published" ? "บทความนี้อยู่บนเว็บแล้ว" : "บทความนี้เปลี่ยนสถานะไปแล้ว ลองเปิดหน้าใหม่");
  let feedback = x.feedback;
  if (move === "return") { feedback = typeof note === "string" ? note.trim().slice(0, 2000) : ""; if (!feedback) throw new JournalError("บอกนักเขียนก่อนว่าต้องแก้อะไร"); }
  const t = new Date(now).toISOString(), published = to === "published" ? x.published_at || t : x.published_at;
  const res = await db.prepare("UPDATE journal_articles SET status=?2, feedback=?3, published_at=?4, updated_at=?5, updated_by=?6 WHERE id=?1 AND updated_at=?7")
    .bind(id, to, feedback, published, t, actor || null, x.updated_at).run();
  if (!res.meta?.changes) throw new JournalError("บทความนี้เพิ่งถูกแก้ ลองเปิดหน้าใหม่");
  return { id, slug: x.slug, status: to };
}
export async function coverKey(db, id) {
  const x = typeof id === "string" && ARTICLE_ID.test(id) ? await row(db, id) : null, c = parse(x?.cover);
  return c?.state === "ok" ? c.key : null;
}
export { STATUSES };

// ---- the owner changes a cover himself (1 Jan 2027, mockup "ผ่าน" 11:09) ----
// Two ways: a Commons photo (checked like the writer's, credit from Commons) or NORX's own photo (the owner ticks that NORX took it
// or may use it). Works on drafts and on articles already on the website; a published one changes at once.
export const FOCUS = ["top", "center", "bottom"];
// [Claude] 1 Jan 2027 (แมน "ทำมาเลยไม่ต้องทำภาพจำลอง" 17:43): the owner drags and zooms the photo in a 16:9 frame instead of
// picking top, middle or bottom. crop = { x, y, z }: x and y (0 to 1) work like CSS object-position, z (1 to 3) zooms in around
// that same point, so one crop fits every frame shape (16:9 on the website, 1.91:1 when shared). Old covers keep their look:
// focus top/center/bottom reads as y 0, 0.5 or 1. focus is still written (nearest of the three) for pages that only know focus.
const FOCUS_Y = { top: 0, center: 0.5, bottom: 1 };
const unit = (v, lo, hi, fallback) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
export function cropOf(v, focus) {
  const y0 = Object.hasOwn(FOCUS_Y, focus) ? FOCUS_Y[focus] : 0.5;
  const c = v && typeof v === "object" ? v : {};
  const r = (n, d) => Math.round(n * d) / d;
  return { x: r(unit(c.x, 0, 1, 0.5), 1000), y: r(unit(c.y, 0, 1, y0), 1000), z: r(unit(c.z, 1, 3, 1), 100) };
}
export const focusFromCrop = (c) => (c.y < 1 / 3 ? "top" : c.y > 2 / 3 ? "bottom" : "center");
/** "x,y,z" from a query string (the NORX photo upload), or null. */
export function cropFromText(t) {
  const m = /^(\d*\.?\d+),(\d*\.?\d+),(\d*\.?\d+)$/.exec(String(t || "").trim());
  return m ? { x: Number(m[1]), y: Number(m[2]), z: Number(m[3]) } : null;
}
const OWNED = ["draft", "returned", "published", "hidden"];
const NORX_CREDIT = "NORX : Crafting Movement";
/** The File: name from a Commons page link (or a pasted File: name), or null. */
export function commonsFromLink(v) {
  if (typeof v !== "string" || v.length > 600) return null;
  let t = v.trim();
  if (/^File:/.test(t)) { t = t.replace(/_/g, " "); return commonsTitle(t) ? t : null; } // new URL() would read "File:" as a file: link
  try {
    const u = new URL(t);
    if (u.protocol !== "https:" || !["commons.wikimedia.org", "commons.m.wikimedia.org"].includes(u.hostname) || u.username || u.password || u.port) return null;
    const m = /^\/wiki\/(File:.+)$/.exec(u.pathname); if (!m) return null;
    t = decodeURIComponent(m[1]);
  } catch { return null; }
  t = t.replace(/_/g, " ").trim();
  return commonsTitle(t) ? t : null;
}
const altOf = (v, title) => cleanText(typeof v === "string" ? v : "").slice(0, 200) || title;
const focusOf = (v) => (FOCUS.includes(v) ? v : "center");
// crop wins when sent; otherwise the old focus word; otherwise the centre.
const cropIn = (input) => cropOf(input.crop && typeof input.crop === "object" ? input.crop : null, input.crop ? "center" : focusOf(input.focus));
async function ownedRow(db, id, revision) {
  if (typeof id !== "string" || !ARTICLE_ID.test(id)) throw new JournalError("ไม่พบบทความนี้");
  const x = await row(db, id);
  if (!x || !OWNED.includes(x.status)) throw new JournalError("ไม่พบบทความนี้");
  if (typeof revision !== "string" || revision !== x.updated_at) throw new JournalError("บทความนี้เพิ่งถูกแก้ เปิดหน้าใหม่แล้วลองอีกครั้ง");
  return x;
}
async function commonsOrWhy(link, fetchImpl) {
  const title = commonsFromLink(link);
  if (!title) throw new JournalError("วางลิงก์หน้ารูปจาก commons.wikimedia.org (ขึ้นต้นด้วย /wiki/File:)");
  try { return { title, ...(await commonsPhoto(title, fetchImpl)) }; }
  catch (e) {
    const why = e.message === "RIGHTS" ? "รูปนี้สงวนสิทธิ์ หรือไม่บอกชื่อเจ้าของรูป ลองหารูปอื่น"
      : e.message === "TOO_LARGE" ? "ไฟล์รูปใหญ่เกิน ลองรูปอื่น" : e.message === "NAME" ? "ชื่อไฟล์รูปไม่ถูกต้อง ใช้ได้เฉพาะ JPG หรือ PNG"
      : "เปิดรูปนี้จาก Commons ไม่ได้ตอนนี้ ลองอีกครั้ง";
    throw new JournalError(why);
  }
}
const b64 = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
/** "ตรวจรูปนี้": checks a Commons link without saving anything. preview is the photo itself, for the 16:9 preview. */
export async function checkCover(db, id, link, { fetchImpl = (...a) => globalThis.fetch(...a) } = {}) {
  if (typeof id !== "string" || !ARTICLE_ID.test(id) || !(await row(db, id))) throw new JournalError("ไม่พบบทความนี้");
  const p = await commonsOrWhy(link, fetchImpl);
  return { ok: true, author: p.credit.author, license: p.credit.license, pageUrl: p.credit.pageUrl, preview: "data:" + p.mime + ";base64," + b64(p.bytes) };
}
/**
 * Saves the owner's choice. input.source: "commons" { link }, "norx" { bytes, mime, ok: true, credit }, "keep" (same photo, new
 * position or description) or "remove". alt and focus go with each. revision = the card's updated_at.
 */
export async function setCover(db, id, input, { media, fetchImpl = (...a) => globalThis.fetch(...a), now = Date.now(), actor = null } = {}) {
  const x = await ownedRow(db, id, input?.revision), a = parse(x.article) || {}, old = parse(x.cover), title = a.title || id;
  const alt = altOf(input.alt, title), crop = cropIn(input), focus = focusFromCrop(crop);
  let cover;
  if (input.source === "remove") cover = { state: "pending", by: "owner", why: "แมนเอาภาพปกออก", alt: old?.alt || title };
  else if (input.source === "keep") {
    if (old?.state !== "ok") throw new JournalError("บทความนี้ยังไม่มีภาพปก เลือกรูปก่อน");
    const { shareKey: _s, ...rest } = old; // a new crop makes the old share picture wrong; the admin sends a new one right after
    cover = { ...rest, by: "owner", alt, focus, crop, ...(old.source === "norx" ? { credit: cleanText(String(input.credit || "")).slice(0, 80) || old.credit || NORX_CREDIT } : {}) };
  } else if (input.source === "commons" || input.source === "norx") {
    if (!media) throw new JournalError("ยังไม่ได้เชื่อมที่เก็บรูป");
    let bytes, mime, extra;
    if (input.source === "commons") { const p = await commonsOrWhy(input.link, fetchImpl); bytes = p.bytes; mime = p.mime; extra = { source: "commons", file: p.title, ...p.credit }; }
    else {
      if (input.ok !== true) throw new JournalError("ติ๊กก่อนว่า NORX ถ่ายเอง หรือเจ้าของรูปอนุญาตให้ใช้แล้ว");
      bytes = input.bytes; mime = input.mime;
      if (!(bytes instanceof Uint8Array) || !["image/jpeg", "image/png", "image/webp"].includes(mime)) throw new JournalError("ใช้รูป JPG PNG หรือ WebP");
      extra = { source: "norx", credit: cleanText(String(input.credit || "")).slice(0, 80) || NORX_CREDIT };
    }
    // One file per save (hash + random part): a save that loses the revision race removes only its own file (Codex #125 P2).
    const rnd = [...crypto.getRandomValues(new Uint8Array(4))].map((n) => n.toString(16).padStart(2, "0")).join("");
    const key = "journal/" + x.slug + "/cover-" + (await hex(bytes)).slice(0, 16) + "-" + rnd + ({ "image/png": ".png", "image/webp": ".webp" }[mime] || ".jpg");
    await media.put(key, bytes, { httpMetadata: { contentType: mime }, customMetadata: { purpose: "journal-cover", source: extra.pageUrl || "norx" } });
    cover = { state: "ok", by: "owner", key, mime, alt, focus, crop, ...extra };
  } else throw new JournalError("ไม่รู้ว่าจะเปลี่ยนภาพแบบไหน");
  const t = new Date(now).toISOString();
  const res = await db.prepare("UPDATE journal_articles SET cover=?2, updated_at=?3, updated_by=?4 WHERE id=?1 AND updated_at=?5")
    .bind(id, JSON.stringify(cover), t, actor, x.updated_at).run();
  if (!res.meta?.changes) {
    if (cover.key && media && input.source !== "keep") { try { await media.delete(cover.key); } catch { /* an orphan file is harmless */ } }
    throw new JournalError("บทความนี้เพิ่งถูกแก้ เปิดหน้าใหม่แล้วลองอีกครั้ง");
  }
  // The old file goes once nothing points at it (each save has its own key).
  if (old?.key && old.key !== cover.key && media && old.key.startsWith("journal/")) { try { await media.delete(old.key); } catch { /* an orphan file is harmless */ } }
  if (old?.shareKey && media && String(old.shareKey).startsWith("journal/")) { try { await media.delete(old.shareKey); } catch { /* an orphan file is harmless */ } }
  return { id, revision: t, cover: card({ ...x, cover: JSON.stringify(cover), updated_at: t }).cover };
}

// The picture Facebook and LINE show when someone shares an article: 1200x630, cut from the cover by the owner's crop. The admin
// draws it in the owner's browser right after a cover save (Workers has no image tools, and the rule is 0 baht) and sends it here.
export const SHARE_W = 1200, SHARE_H = 630;
const SHARE_MAX = 900 * 1024;
/** Width and height from a JPEG's frame header, or null. */
export function jpegSize(b) {
  if (!(b instanceof Uint8Array) || b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const mk = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
    if (mk >= 0xc0 && mk <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mk)) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8] };
    if (len < 2) return null;
    i += 2 + len;
  }
  return null;
}
export async function setCoverShare(db, id, input, { media, now = Date.now(), actor = null } = {}) {
  const x = await ownedRow(db, id, input?.revision), c = parse(x.cover);
  if (c?.state !== "ok") throw new JournalError("บทความนี้ยังไม่มีภาพปก");
  if (!media) throw new JournalError("ยังไม่ได้เชื่อมที่เก็บรูป");
  const bytes = input.bytes, size = jpegSize(bytes);
  if (!size || bytes.length > SHARE_MAX || size.w !== SHARE_W || size.h !== SHARE_H) throw new JournalError("ภาพสำหรับแชร์ไม่ถูกต้อง");
  const rnd = [...crypto.getRandomValues(new Uint8Array(4))].map((n) => n.toString(16).padStart(2, "0")).join("");
  const key = "journal/" + x.slug + "/share-" + (await hex(bytes)).slice(0, 16) + "-" + rnd + ".jpg";
  await media.put(key, bytes, { httpMetadata: { contentType: "image/jpeg" }, customMetadata: { purpose: "journal-share", cover: c.key || "" } });
  const cover = { ...c, shareKey: key }, t = new Date(now).toISOString();
  const res = await db.prepare("UPDATE journal_articles SET cover=?2, updated_at=?3, updated_by=?4 WHERE id=?1 AND updated_at=?5")
    .bind(id, JSON.stringify(cover), t, actor, x.updated_at).run();
  if (!res.meta?.changes) { try { await media.delete(key); } catch { /* harmless */ } throw new JournalError("บทความนี้เพิ่งถูกแก้ เปิดหน้าใหม่แล้วลองอีกครั้ง"); }
  if (c.shareKey && c.shareKey !== key && String(c.shareKey).startsWith("journal/")) { try { await media.delete(c.shareKey); } catch { /* harmless */ } }
  return { id, revision: t, cover: card({ ...x, cover: JSON.stringify(cover), updated_at: t }).cover };
}

// ---- the owner edits the article text himself (1 Jan 2027, mockup "เริ่มทำ" 16:58) ----
// The article column always holds what the website shows. A field the owner changed keeps the writer's own text beside it in
// writerVersion, so "คืนเป็นของนักเขียน" works and a newer draft from the writer never overwrites the owner's words.
export const EDITABLE = ["title", "teaser", "summary", "sections", "takeaways", "norxNote", "sources"];
const META = ["writerVersion", "ownerEditedAt", "writerChangedOwned"];
/** The article as the writer last sent it (the owner's words swapped back for the writer's), without the owner's bookkeeping. */
export function writerView(a) {
  if (!a || typeof a !== "object") return a;
  const out = { ...a, ...(a.writerVersion && typeof a.writerVersion === "object" ? a.writerVersion : {}) };
  for (const k of META) delete out[k];
  return out;
}
/** A newer draft from the writer, with the owner's edited fields kept. changed = owner fields the writer changed this time. */
export function keepOwner(old, fresh) {
  const wv = old?.writerVersion && typeof old.writerVersion === "object" ? old.writerVersion : null;
  if (!wv || !Object.keys(wv).length) return fresh;
  const next = { ...fresh }, keep = {}, changed = [];
  for (const k of EDITABLE) {
    if (!Object.hasOwn(wv, k)) continue;
    if (canon(fresh[k]) === canon(old[k])) continue; // the writer now says what the owner wrote: nothing to keep apart
    next[k] = old[k]; keep[k] = fresh[k];
    if (canon(fresh[k]) !== canon(wv[k])) changed.push(k);
  }
  if (Object.keys(keep).length) { next.writerVersion = keep; if (old.ownerEditedAt) next.ownerEditedAt = old.ownerEditedAt; }
  if (changed.length) next.writerChangedOwned = changed;
  return next;
}
const EDIT_NAME = { title: "หัวเรื่อง", teaser: "ข้อความโปรย", summary: "ย่อหน้าเปิด", sections: "หัวข้อในบทความ", takeaways: "สรุปสั้น 3 ถึง 5 ข้อ", norxNote: "NORX Notes", sources: "แหล่งที่มา (ลิงก์ https)" };
/** The owner's fields checked with the writer's rules; { fields } or { problems } in Thai. */
export function readEdit(input) {
  const bad = [], f = {};
  f.title = text(input?.title, 240); if (!f.title) bad.push("title");
  f.teaser = text(input?.teaser, 500); if (!f.teaser) bad.push("teaser");
  const sum = typeof input?.summary === "string" ? cleanText(input.summary) : ""; // the opening paragraph may be left empty
  if (sum.length > 1200) bad.push("summary");
  f.summary = sum && sum !== f.teaser ? sum : null;
  const secs = Array.isArray(input?.sections) && input.sections.length >= 1 && input.sections.length <= 8
    ? input.sections.map((x) => ({ heading: text(x?.heading, 240), body: text(x?.body) })) : null;
  if (!secs || secs.some((x) => !x.heading || !x.body)) bad.push("sections"); else f.sections = secs;
  const tk = Array.isArray(input?.takeaways) ? input.takeaways.map((x) => text(x, 500)) : [];
  if (!takeawaysOk(tk)) bad.push("takeaways"); else f.takeaways = tk;
  f.norxNote = typeof input?.norxNote === "string" ? cleanText(input.norxNote) : ""; // may be left empty (1 Jan 2027)
  if (f.norxNote.length > 2000) bad.push("norxNote");
  const src = Array.isArray(input?.sources) && input.sources.length >= 1 && input.sources.length <= 12
    ? input.sources.map((x) => ({ name: text(x?.name, 300), url: cleanUrl(x?.url), note: text(x?.note, 300) })) : null;
  if (!src || src.some((x) => !x.name || !x.url)) bad.push("sources"); else f.sources = src;
  if (bad.length) return { problems: bad.map((k) => EDIT_NAME[k]) };
  return { fields: f };
}
/**
 * Saves the owner's text. Works on drafts and on articles on the website (a published one changes at once, as with covers).
 * input.revision = the card's updated_at; input.fields = the seven editable fields. Returns the new card.
 */
export async function editArticle(db, id, input, { now = Date.now(), actor = null } = {}) {
  const x = await ownedRow(db, id, input?.revision), old = parse(x.article);
  if (!old) throw new JournalError("เปิดบทความนี้ไม่ได้");
  const r = readEdit(input?.fields);
  if (r.problems) throw new JournalError("ยังบันทึกไม่ได้ ดูช่องนี้อีกครั้ง: " + r.problems.join(", "));
  const writer = writerView(old), next = { ...old }, wv = {};
  for (const k of META) delete next[k];
  for (const k of EDITABLE) {
    next[k] = r.fields[k];
    if (canon(r.fields[k]) !== canon(writer[k])) wv[k] = writer[k] ?? null;
  }
  if (EDITABLE.every((k) => canon(r.fields[k]) === canon(old[k]))) return { id, revision: x.updated_at, unchanged: true, card: card(x) };
  const t = new Date(now).toISOString();
  if (Object.keys(wv).length) { next.writerVersion = wv; next.ownerEditedAt = t; }
  const res = await db.prepare("UPDATE journal_articles SET article=?2, updated_at=?3, updated_by=?4 WHERE id=?1 AND updated_at=?5")
    .bind(id, JSON.stringify(next), t, actor, x.updated_at).run();
  if (!res.meta?.changes) throw new JournalError("บทความนี้เพิ่งถูกแก้ เปิดหน้าใหม่แล้วลองอีกครั้ง");
  return { id, revision: t, live: x.status === "published", card: card({ ...x, article: JSON.stringify(next), updated_at: t }) };
}

// ---- ideas the owner types in /admin (1 Jan 2027, mockup "ผ่าน" 09:53) ----
// The writer reads the waiting ones (see writerIdeas) and writes them before any topic of its own. Shops and places the
// owner types may be used; the writer adds none of its own (collector AGENTS.md). An idea's state is read from the
// article that names it in ideaId, so there is one source of truth: the article.
export const IDEA_ID = /^idea-[a-z0-9]{10,32}$/;
export const IDEA_KINDS = { safety: "ความปลอดภัย", ...CATEGORIES };
export const IDEA_AUTHORS = ["NORX", "แมน"];
const plain = (v, max) => typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max) : "";
/** What the form sends, checked. Throws JournalError with the words the owner sees. */
export function readIdea(b) {
  const title = plain(b?.title, 200).replace(/\n/g, " ");
  if (title.length < 3) throw new JournalError("พิมพ์หัวข้อที่อยากให้เขียนก่อน");
  const note = plain(b?.note, 3000);
  let link = null;
  if (typeof b?.link === "string" && b.link.trim()) { link = cleanUrl(b.link.trim()); if (!link) throw new JournalError("ลิงก์ต้องขึ้นต้นด้วย https://"); }
  const kind = b?.kind === undefined || b?.kind === null || b?.kind === "" ? null : Object.hasOwn(IDEA_KINDS, b.kind) ? b.kind : undefined;
  if (kind === undefined) throw new JournalError("เลือกหมวดใหม่อีกครั้ง");
  const author = IDEA_AUTHORS.includes(b?.author) ? b.author : "NORX";
  return { title, note: note || null, link, kind, author };
}
const IDEA_STATE = { draft: "review", returned: "returned", published: "live", hidden: "hidden", rejected: "rejected" };
async function ideaArticles(db) {
  try {
    const { results } = await db.prepare("SELECT id,slug,status,article,feedback,updated_at,published_at FROM journal_articles WHERE json_extract(article,'$.ideaId') IS NOT NULL ORDER BY received_at DESC").all();
    const by = new Map();
    for (const x of results) { const id = parse(x.article)?.ideaId; if (id && !by.has(id)) by.set(id, x); }
    return by;
  } catch (e) { if (/no such table/i.test(String(e?.message))) return new Map(); throw e; }
}
const ideaRow = (i, a) => ({ id: i.id, title: i.title, note: i.note, link: i.link, kind: i.kind, kindName: i.kind ? IDEA_KINDS[i.kind] || null : null,
  author: i.author, createdAt: i.created_at, revision: i.updated_at,
  state: a ? IDEA_STATE[a.status] || "review" : "waiting",
  ...(a ? { articleId: a.id, slug: a.slug, articleTitle: parse(a.article)?.title || a.id, feedback: a.status === "returned" ? a.feedback || null : null, decidedAt: a.published_at || a.updated_at } : {}) });
// Ideas no article names yet, oldest first. Chosen in SQL before any limit, so an old idea still waiting is never cut off
// by newer ones that were already written (Codex #124 P2).
const NOT_WRITTEN = "NOT EXISTS (SELECT 1 FROM journal_articles a WHERE json_extract(a.article,'$.ideaId')=journal_ideas.id)";
async function waitingIdeas(db) {
  try { return (await db.prepare("SELECT * FROM journal_ideas WHERE " + NOT_WRITTEN + " ORDER BY created_at ASC LIMIT 200").all()).results || []; }
  catch (e) {
    if (!/no such table/i.test(String(e?.message))) throw e;
    try { return (await db.prepare("SELECT * FROM journal_ideas ORDER BY created_at ASC LIMIT 200").all()).results || []; }
    catch (e2) { if (/no such table/i.test(String(e2?.message))) return []; throw e2; }
  }
}
/** The owner's list, newest first, each with where its article stands: the newest 200, plus every idea still waiting. */
export async function listIdeas(db) {
  let rows;
  try { rows = (await db.prepare("SELECT * FROM journal_ideas ORDER BY created_at DESC LIMIT 200").all()).results || []; }
  catch (e) { if (/no such table/i.test(String(e?.message))) return []; throw e; }
  const have = new Set(rows.map((i) => i.id));
  for (const i of await waitingIdeas(db)) if (!have.has(i.id)) rows.push(i);
  rows.sort((x, y) => (x.created_at < y.created_at ? 1 : x.created_at > y.created_at ? -1 : 0));
  const arts = await ideaArticles(db);
  return rows.map((i) => ideaRow(i, arts.get(i.id)));
}
export async function addIdea(db, actor, b, now = Date.now(), random = () => crypto.getRandomValues(new Uint8Array(8))) {
  const v = readIdea(b), t = new Date(now).toISOString();
  const id = "idea-" + now.toString(36) + Array.from(random(), (x) => (x % 36).toString(36)).join("");
  await db.prepare("INSERT INTO journal_ideas (id,title,note,link,kind,author,created_at,updated_at,created_by) VALUES (?1,?2,?3,?4,?5,?6,?7,?7,?8)")
    .bind(id, v.title, v.note, v.link, v.kind, v.author, t, actor || null).run();
  return { id };
}
async function ideaFor(db, id, revision) {
  if (typeof id !== "string" || !IDEA_ID.test(id)) throw new JournalError("ไม่พบไอเดียนี้");
  const i = await db.prepare("SELECT * FROM journal_ideas WHERE id=?1").bind(id).first();
  if (!i) throw new JournalError("ไม่พบไอเดียนี้");
  if ((await ideaArticles(db)).has(id)) throw new JournalError("นักเขียนเขียนเรื่องนี้แล้ว แก้หรือลบไอเดียไม่ได้ ดูที่บทความแทน");
  if (typeof revision !== "string" || revision !== i.updated_at) throw new JournalError("ไอเดียนี้เพิ่งถูกแก้ เปิดหน้าใหม่แล้วลองอีกครั้ง");
  return i;
}
// The write itself checks that no article names the idea, so an article that lands between the check and the write
// still stops it (Codex #124 P2). When nothing changed, say which of the two reasons it was.
async function whyNot(db, id) {
  if ((await ideaArticles(db)).has(id)) return new JournalError("นักเขียนเขียนเรื่องนี้แล้ว แก้หรือลบไอเดียไม่ได้ ดูที่บทความแทน");
  return new JournalError("ไอเดียนี้เพิ่งถูกแก้ เปิดหน้าใหม่แล้วลองอีกครั้ง");
}
/** Edit or remove: only while the writer has not written it yet, and only the version the owner is looking at. */
export async function editIdea(db, id, b, now = Date.now()) {
  const i = await ideaFor(db, id, b?.revision), v = readIdea(b), t = new Date(now).toISOString();
  const res = await db.prepare("UPDATE journal_ideas SET title=?2,note=?3,link=?4,kind=?5,author=?6,updated_at=?7 WHERE id=?1 AND updated_at=?8 AND " + NOT_WRITTEN)
    .bind(id, v.title, v.note, v.link, v.kind, v.author, t, i.updated_at).run();
  if (!res.meta?.changes) throw await whyNot(db, id);
  return { id };
}
export async function removeIdea(db, id, revision) {
  const i = await ideaFor(db, id, revision);
  const res = await db.prepare("DELETE FROM journal_ideas WHERE id=?1 AND updated_at=?2 AND " + NOT_WRITTEN).bind(id, i.updated_at).run();
  if (!res.meta?.changes) throw await whyNot(db, id);
  return { id, removed: true };
}
/** For the writer: ideas not written yet, oldest first (the owner's order of asking). */
export async function writerIdeas(db) {
  try {
    return (await waitingIdeas(db)).map(({ id, title, note, link, kind, author }) => ({ id, title, note, link, kind, author: IDEA_AUTHORS.includes(author) ? author : "NORX" }));
  } catch { return []; }
}
