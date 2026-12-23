// [Claude] Card preview for section 9 of the event editor (แมน 22 ธ.ค. "ไม่เห็นมีให้กดดู preview ก่อนเลย").
// COPY of communityCard() in src/event-community.mjs on the website branch (feature/cloudflare-migration), so the
// preview shows the same markup the Community page will show. If one changes, change the other the same way.
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Thai letters in the mono date line keep normal spacing (same .th0 the hand-written cards use).
const thai = (html) => html.replace(/[\u0E00-\u0E7F]+/g, (t) => '<span class="th0">' + t + "</span>");
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
/** "2026-12-20" -> "20 ธ.ค. 2026" (the year as the hand-written cards write it). */
export const cardDate = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ""); return m ? +m[3] + " " + MONTHS[+m[2] - 1] + " " + m[1] : ""; };
/** Run name as the hand-written cards end it: with a full stop, unless it already ends with a mark. */
export const cardTitle = (t) => { t = String(t || "").trim(); return !t || /[.!?…]$/.test(t) ? t : t + "."; };
const safeHttps = (u) => { try { const x = new URL(u); return x.protocol === "https:" && !x.username && !x.password ? x.href : ""; } catch { return ""; } };

/** One card. ev comes from publicCommunity() in event-catalog.mjs. */
export function communityCard(ev) {
  const where = ev.area || ev.place;
  const when = [cardDate(ev.date), where].filter(Boolean).map((t) => thai(esc(t))).join(" · ");
  const tags = (ev.tags || []).length ? '<ul class="run-facts">' + ev.tags.map((t) => "<li>" + esc(t) + "</li>").join("") + "</ul>" : "";
  const story = ev.story ? "<p>" + esc(ev.story).replace(/\n+/g, "<br>") + "</p>" : "";
  const fb = safeHttps(ev.fbUrl);
  const link = fb ? '<a class="run-link" href="' + esc(fb) + '" target="_blank" rel="noopener noreferrer">ดูภาพทั้งหมดบน Facebook</a>' : "";
  const credit = ev.credit ? '<p class="run-credit">ภาพ: ' + esc(ev.credit) + "</p>" : "";
  const photos = ev.photos || [];
  const name = String(ev.title || "").trim();
  // Desktop grid: two big photos, then rows of three. Leftovers fill their row (see community.css). n1, n2 and n4 keep
  // the hand-written cards' own layout.
  const rest = photos.length - 2, left = photos.length > 4 || photos.length === 3 ? rest % 3 : 0;
  const fit = (i) => (left === 1 && i === photos.length - 1 ? ' class="full"' : left === 2 && i >= photos.length - 2 ? ' class="half"' : "");
  const figures = photos.map((p, i) => {
    const alt = p.alt || "ภาพจาก " + name + " รูปที่ " + (i + 1);
    const wh = p.w && p.h ? ' width="' + p.w + '" height="' + p.h + '"' : "";
    return "<figure" + fit(i) + '><a class="zoom" href="' + esc(p.url) + '" aria-label="ดูภาพเต็ม: ' + esc(alt) + '"><img src="' + esc(p.url) + '" sizes="(max-width:660px) 78vw, ' + (i < 2 ? "33vw" : "22vw") + '"' + wh
      + ' alt="' + esc(alt) + '" loading="lazy" decoding="async"></a></figure>';
  }).join("");
  return '<article class="run" id="run-' + esc(ev.slug) + '" data-from="admin"><div class="run-info"><span class="mono">' + when + "</span><h3>" + esc(cardTitle(name)) + "</h3>"
    + tags + story + link + credit + '</div><div class="run-gallery n' + photos.length + '" tabindex="0" role="group" aria-label="ภาพจากงาน ' + esc(name) + '">' + figures + "</div></article>";
}
