// Server-rendered page for an event from the central `events` table: /events/<slug>/.
// Same shell as the MOVE KIDS page (v9 header/footer, events.css), so Google sees the full text.
// Round-1 fixes from the plan: one year style on the page (ค.ศ., like the rest of the site — Claude's pick,
// not yet confirmed by แมน), photo consent names this event, experience wording follows trail/road,
// optional items say "ไม่บังคับ".
const DAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const parts = (d) => { const [y, m, day] = d.split("-").map(Number); return { y, m, day, wd: new Date(Date.UTC(y, m - 1, day)).getUTCDay() }; };
export const longDate = (d) => { const p = parts(d); return DAYS[p.wd] + " " + p.day + " " + MONTHS[p.m - 1] + " " + p.y; };
export const shortDate = (d) => { const p = parts(d); return p.day + " " + SHORT[p.m - 1] + " " + p.y; };
const stamp = (iso) => { const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(iso); return m ? shortDate(m[1]) + " " + m[2] + " น." : ""; };
export const feeText = (c) => (c.fee ? c.fee.toLocaleString("en-US") + " บาท" : "ฟรี");
export const routeText = (c) => [c.kind === "trail" ? "Trail" : "Road", c.distanceKm ? "ประมาณ " + c.distanceKm + " กม." : "", c.elevationM ? "ขึ้นเขาสะสม +" + c.elevationM + " ม." : ""].filter(Boolean).join(" · ");
export const timeText = (c) => [c.meetTime && "นัดพบ " + c.meetTime + " น.", c.startTime && "ออกวิ่ง " + c.startTime + " น."].filter(Boolean).join(" · ");
export const EXPERIENCE = {
  trail: [["regular", "เคยวิ่งเทรลเป็นประจำ"], ["some", "เคยวิ่งเทรลบ้าง"], ["new", "มือใหม่ ยังไม่เคยวิ่งเทรล"]],
  road: [["regular", "วิ่งเป็นประจำ"], ["some", "วิ่งบ้างเป็นครั้งคราว"], ["new", "มือใหม่ เพิ่งเริ่มวิ่ง"]],
};
export const consentText = (c) => "ยินยอมให้ NORX" + (c.partner ? " และ " + c.partner : "") + " ถ่ายภาพและวิดีโอในกิจกรรม " + c.title + " เพื่อใช้ประชาสัมพันธ์";
const paras = (t) => esc(t).split(/\n{2,}/).map((p) => "<p>" + p.replace(/\n/g, "<br>") + "</p>").join("");
const PAGE_FB = "https://www.facebook.com/profile.php?id=61587303667289";

export function renderEventPage(ev, origin = "https://norxcraftingmovement.com") {
  const c = ev.content, url = origin + ev.url, title = c.title + (c.partner ? " | NORX × " + c.partner : " | NORX");
  const desc = [c.subtitle, longDate(c.date), c.area, routeText(c), "ค่าสมัคร " + feeText(c)].filter(Boolean).join(" · ");
  const ld = { "@context": "https://schema.org", "@type": "SportsEvent", name: c.title, description: desc, startDate: ev.startsAt,
    eventStatus: "https://schema.org/EventScheduled", eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode", isAccessibleForFree: !c.fee,
    location: { "@type": "Place", name: c.place || c.area || "เชียงราย", address: { "@type": "PostalAddress", addressRegion: c.area || "เชียงราย", addressCountry: "TH" }, ...(c.mapUrl ? { hasMap: c.mapUrl } : {}) },
    organizer: { "@type": "Organization", name: "NORX : Crafting Movement", url: origin + "/" }, url, ...(ev.poster ? { image: [origin + ev.poster] } : {}) };
  const facts = [["วันจัด", `<time datetime="${esc(c.date)}">${esc(longDate(c.date))}</time>`], ["เวลา", esc(timeText(c))], ["จุดนัด", esc([c.place, c.area].filter(Boolean).join(" · "))],
    ["เส้นทาง", esc([c.route, routeText(c)].filter(Boolean).join(" · "))], ["ค่าสมัคร", esc(feeText(c) + (c.feeNote ? " · " + c.feeNote : ""))], ["เหมาะกับ", esc(c.fit)],
    ["รับสมัคร", esc(ev.registration.open ? (ev.registration.spotsLeft !== null ? "เหลือ " + ev.registration.spotsLeft + " ที่ · " : "") + "ปิดรับ " + stamp(ev.registration.closesAt) : ev.registration.full ? "เต็มแล้ว" : "ตอนนี้ปิดรับสมัคร")]]
    .filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
  const sched = c.schedule.length ? `<section aria-labelledby="schedule"><h2 id="schedule">กำหนดการ</h2><dl class="facts">${c.schedule.map((s) => `<div><dt>${esc(s.time || "–")}</dt><dd>${esc(s.text)}</dd></div>`).join("")}</dl><p>เวลาอาจเปลี่ยนตามสภาพเส้นทาง</p></section>` : "";
  const bring = c.bring ? `<h3>สิ่งที่ต้องเตรียม</h3>${paras(c.bring)}` : "";
  const exp = EXPERIENCE[c.kind].map(([v, t], i) => `<label class="choice"><input name="experience" type="radio" value="${v}"${i ? "" : " required"}><span>${t}</span></label>`).join("");
  const short = [shortDate(c.date), c.area, feeText(c)].filter(Boolean).join(" · ");
  const success = [["วันจัด", longDate(c.date)], ["เวลา", timeText(c)], ["จุดนัด", c.place]].filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("");
  return `<!doctype html>
<html lang="th">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(desc)}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(desc)}">
  ${ev.poster ? `<meta property="og:image" content="${esc(origin + ev.poster)}">` : ""}
  <link rel="canonical" href="${esc(url)}">
  <link rel="stylesheet" href="/events/events.css">
  <link rel="stylesheet" href="/events/event-page.css">
  <link rel="preload" href="/assets/fonts/Arimo-Bold-latin.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/assets/editorial/v9-shell.css"><link rel="stylesheet" href="/assets/editorial/v9-header.css"><script src="/assets/editorial/v9-header.js" defer></script>
  <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
</head>
<body class="v9-skin">
  <a class="skip" href="#main">ข้ามไปเนื้อหา</a>
  <header class="hdr bar"><div class="in"><a class="logo" href="/" aria-label="NORX หน้าแรก"><img decoding="async" src="/assets/editorial/logo-white.png" alt="NORX Crafting Movement" width="96" height="32"></a><div class="hr"><nav class="hnav" aria-label="เมนูหลัก"><a href="/#shop">Shop</a><a href="/events/" aria-current="page">Events</a><a href="/community/">Community</a><a href="/story/">About</a></nav><a class="hb" href="/cart/" data-internal>ตะกร้า</a><button type="button" class="hb mbtn" aria-expanded="false" aria-controls="norx-menu">เมนู</button></div></div></header><div class="menu" id="norx-menu" role="dialog" aria-modal="true" aria-label="เมนู" hidden><div class="in">
<div class="top"><a href="/" data-internal aria-label="NORX หน้าแรก"><img src="/assets/editorial/logo-white.png" alt="NORX Crafting Movement" width="96" height="32"></a><button type="button" class="hb mclose">ปิด</button></div>
<ul class="mlist">
<li><a class="mbig" href="/#shop">Shop</a><div class="msub"><a href="/home-terrain/" data-internal>Home Terrain</a><a href="/woven-stride/" data-internal>Woven Stride</a><a href="/help/" data-internal>วิธีสั่งซื้อ</a></div></li>
<li><a class="mbig" href="/events/" data-internal>Events</a><div class="msub"><a href="/events/#upcoming" data-internal>นัดวิ่งครั้งถัดไป</a><a href="/community/" data-internal>กิจกรรมที่ผ่านมา</a></div></li>
<li><a class="mbig" href="/community/" data-internal>Community</a><div class="msub"><a href="/community/" data-internal>ภาพกิจกรรม</a></div></li>
<li><a class="mbig" href="/story/" data-internal>About</a><div class="msub"><a href="/story/" data-internal>เรื่องของ NORX</a></div></li>
</ul>
<div class="mfoot"><a class="msecondary" href="/cart/" data-internal>ตะกร้า</a><a class="msecondary" href="${PAGE_FB}" target="_blank" rel="noopener noreferrer">ทักแชทเพจ NORX</a></div>
</div></div><main id="main">
    <section class="detail-head">
      <a class="back" href="/events/">กิจกรรมทั้งหมด</a>
      <p class="meta">${esc(c.partner ? "NORX × " + c.partner : "NORX · " + (c.kind === "trail" ? "Trail" : "Road"))}</p>
      <h1>${esc(c.title)}</h1>
      ${c.subtitle ? `<p>${esc(c.subtitle)}</p>` : ""}
      ${ev.registration.open ? `<a class="button" href="#register">ดูการรับสมัคร</a>` : `<p class="reg-state">${ev.registration.full ? "เต็มแล้ว" : "ตอนนี้ปิดรับสมัคร"}</p>`}
    </section>
    ${ev.poster ? `<figure class="event-poster" style="margin:0 auto;max-width:1000px;padding:24px 20px 0"><img src="${esc(ev.poster)}" alt="โปสเตอร์กิจกรรม ${esc(c.title)}" style="display:block;max-width:100%;height:auto;margin:auto"></figure>` : ""}
    <div class="section detail">
      <section aria-labelledby="info">
        <h2 id="info">ข้อมูลกิจกรรม</h2>
        ${paras(c.description)}
        <dl class="facts">${facts}</dl>
        ${bring}
        ${c.hashtag ? `<p>แท็กรูปของคุณด้วย <b>#${esc(c.hashtag)}</b></p>` : ""}
        ${c.mapUrl ? `<a class="map" href="${esc(c.mapUrl)}" target="_blank" rel="noopener noreferrer">เปิดแผนที่จุดนัด</a>` : ""}
        ${c.chatUrl ? `<a class="map" href="${esc(c.chatUrl)}" target="_blank" rel="noopener noreferrer">เข้าห้องพูดคุยของนัดนี้</a>` : ""}
      </section>
      ${sched}
    </div>
    <section class="section registration" id="register" aria-labelledby="register-title" data-slug="${esc(ev.slug)}">
      <div class="registration-shell">
        <p class="registration-eyebrow">${esc(c.title)}</p>
        <h2 id="register-title">สมัครเข้าร่วม</h2>
        <p class="registration-summary">${esc(short)}</p>
        <div class="registration-status" role="status" aria-live="polite" tabindex="-1">กำลังตรวจสอบสถานะการรับสมัคร…</div>
        <div id="registration-closed" class="registration-message" hidden>
          <p id="closed-text">ติดตามประกาศเปิดรับสมัครได้ทางเพจ NORX</p>
          <a href="${PAGE_FB}" target="_blank" rel="noopener noreferrer">ไปที่เพจ NORX</a>
        </div>
        <form class="registration-form" hidden novalidate>
          <p class="form-intro">ช่องที่เขียนว่า "ไม่บังคับ" เว้นว่างได้<br>ข้อมูลใช้สำหรับจัดกิจกรรม ติดต่อ และดูแลความปลอดภัยเท่านั้น</p>
          <fieldset>
            <legend><span class="form-number">01</span> ข้อมูลผู้สมัคร</legend>
            <div class="field-grid">
              <label class="field-wide">ชื่อ–นามสกุล <input name="fullName" maxlength="120" autocomplete="name" required></label>
              <label>ชื่อเล่น <span class="optional">ไม่บังคับ</span> <input name="nickname" maxlength="60" autocomplete="nickname"></label>
              <label>อายุ (ปี) <input name="age" type="number" inputmode="numeric" min="1" max="120" step="1" required></label>
              <label class="field-wide">เบอร์โทรศัพท์ <input name="phone" maxlength="25" type="tel" inputmode="tel" autocomplete="tel" required aria-describedby="phone-hint"><small id="phone-hint">เบอร์ที่ทีมงานติดต่อได้</small></label>
            </div>
            <div class="experience-options" role="group" aria-labelledby="experience-title">
              <p id="experience-title" class="field-title">ประสบการณ์${c.kind === "trail" ? "วิ่งเทรล" : "วิ่ง"}</p>
              ${exp}
            </div>
          </fieldset>
          <fieldset>
            <legend><span class="form-number">02</span> ผู้ติดต่อฉุกเฉิน</legend>
            <p class="form-hint">กรุณาแจ้งผู้ติดต่อก่อนกรอกข้อมูล ทีมงานจะใช้ข้อมูลนี้เมื่อจำเป็น</p>
            <div class="field-grid">
              <label class="field-wide">ชื่อผู้ติดต่อ <input name="emergencyName" maxlength="120" autocomplete="off" required></label>
              <label>เบอร์โทรศัพท์ <input name="emergencyPhone" maxlength="25" type="tel" inputmode="tel" autocomplete="off" required></label>
              <label>ความสัมพันธ์ <span class="optional">ไม่บังคับ</span> <input name="emergencyRelationship" maxlength="60" placeholder="เช่น เพื่อน, พี่น้อง"></label>
            </div>
          </fieldset>
          <fieldset>
            <legend><span class="form-number">03</span> เตรียมตัวก่อนเข้าร่วม</legend>
            <p class="form-hint">อ่านและทำเครื่องหมายรับทราบทั้ง 2 ข้อ</p>
            <label class="choice check"><input name="termsAccepted" type="checkbox" required><span>จะมาเช็กชื่อก่อนเริ่ม ทำตามที่ทีมงานบรีฟ และเคารพชุมชนและสิ่งแวดล้อม</span></label>
            <label class="choice check"><input name="safetyAccepted" type="checkbox" required><span>ดูแลตัวเองเป็นหลัก และเตรียมน้ำ อาหาร และยาประจำตัว (ถ้ามี) มาเอง</span></label>
          </fieldset>
          <fieldset>
            <legend><span class="form-number">04</span> การถ่ายภาพและวิดีโอ <span class="optional">ไม่บังคับ</span></legend>
            <label class="choice check"><input name="mediaConsent" type="checkbox"><span>${esc(consentText(c))}</span></label>
            <p class="form-hint">ไม่ยินยอมก็สมัครได้</p>
          </fieldset>
          <details class="privacy-note">
            <summary>การใช้ข้อมูลส่วนบุคคล</summary>
            <p>ทีมงาน NORX ใช้ข้อมูลผู้สมัครเพื่อจัดการรายชื่อ ติดต่อและดูแลความปลอดภัยในกิจกรรม ส่วนข้อมูลผู้ติดต่อฉุกเฉินใช้เมื่อจำเป็น สอบถามหรือขอแก้ไขข้อมูลได้ทางเพจ NORX</p>
          </details>
          <p id="form-feedback" class="form-feedback" role="alert" tabindex="-1" hidden></p>
          <button class="button registration-submit" type="submit">ส่งใบสมัคร</button>
          <p class="submit-note">ไม่ต้องสร้างบัญชีหรือใช้รหัสยืนยันวันงาน</p>
        </form>
        <section id="registration-success" class="registration-message success" aria-labelledby="success-title" hidden>
          <div class="success-mark" aria-hidden="true">✓</div>
          <h3 id="success-title" tabindex="-1">ลงทะเบียนสำเร็จ!</h3>
          <p>เลขสมัคร <b id="success-ref"></b> · วันงานแจ้งชื่อกับทีมงาน NORX เพื่อเช็กอินได้เลย</p>
          <dl class="success-facts">${success}</dl>
          ${c.hashtag ? `<p>แท็กรูปของคุณด้วย <b>#${esc(c.hashtag)}</b></p>` : ""}
          ${c.mapUrl ? `<a class="button" href="${esc(c.mapUrl)}" target="_blank" rel="noopener noreferrer">เปิดแผนที่จุดนัด</a>` : ""}
          ${c.chatUrl ? `<a class="button" href="${esc(c.chatUrl)}" target="_blank" rel="noopener noreferrer">เข้าห้องพูดคุยของนัดนี้</a>` : ""}
          <button type="button" class="success-back" id="register-another">สมัครให้อีกคน</button>
        </section>
      </div>
    </section>
    <a class="jump-register" id="jump-register" href="#register" hidden>สมัครเลย</a>
  </main>
  <footer class="ft"><div class="in"><div class="grid"><div><p class="lab">NORX : Crafting Movement</p><p class="root">Rooted in<br>Chiang Rai.</p><div class="cbox"><p style="font-size:16px;font-weight:700;line-height:1.5">สอบถามเรื่องไซส์ การสั่งซื้อ หรือกิจกรรมวิ่ง</p><a href="${PAGE_FB}" target="_blank" rel="noopener noreferrer">ทักแชทเพจ NORX</a></div></div><nav class="fnav" aria-label="ลิงก์ท้ายหน้า"><div><p class="h">Shop</p><ul><li><a href="/home-terrain/" data-internal>Home Terrain</a></li><li><a href="/woven-stride/" data-internal>Woven Stride</a></li><li><a href="/help/" data-internal>วิธีสั่งซื้อและจัดส่ง</a></li><li><a href="/cart/" data-internal>ตะกร้า</a></li></ul></div><div><p class="h">Events</p><ul><li><a href="/events/#upcoming" data-internal>นัดวิ่งครั้งถัดไป</a></li><li><a href="/events/" data-internal>กิจกรรมทั้งหมด</a></li></ul></div><div><p class="h">Community</p><ul><li><a href="/community/" data-internal>ภาพกิจกรรม</a></li><li><a href="${PAGE_FB}" target="_blank" rel="noopener noreferrer">Facebook</a></li><li><a href="https://www.instagram.com/norx.craftingmovement/" target="_blank" rel="noopener noreferrer">Instagram</a></li></ul></div><div><p class="h">About</p><ul><li><a href="/story/" data-internal>เรื่องของ NORX</a></li></ul></div></nav></div><div class="fbot"><img decoding="async" src="/assets/editorial/logo-white.png" alt="NORX Crafting Movement" width="120" height="40"><p>Road · Trail · Community</p></div></div></footer>
  <script type="module" src="/events/event-register.mjs"></script>
<script src="/assets/editorial/v9-menu.js" defer></script></body>
</html>
`;
}
