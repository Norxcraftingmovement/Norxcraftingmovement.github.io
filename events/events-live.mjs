// Event system round 1: show events made in /admin on the Events page (#upcoming) and in the homepage Next Run (#next).
// Hand-written cards stay as they are; events from the back office are added in front of them, soonest first.
// If the list is empty or can't be read, the page stays exactly as the static HTML.
const DAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const longDate = (d) => { const [y, m, day] = d.split("-").map(Number); return DAYS[new Date(Date.UTC(y, m - 1, day)).getUTCDay()] + " " + day + " " + MONTHS[m - 1] + " " + y; };
const fee = (c) => (c.fee ? c.fee.toLocaleString("en-US") + " บาท" : "ฟรี");
const route = (c) => [c.kind === "trail" ? "Trail" : "Road", c.distanceKm && "ประมาณ " + c.distanceKm + " กม.", c.elevationM && "ขึ้นเขาสะสม +" + c.elevationM + " ม."].filter(Boolean).join(" · ");
const time = (c) => [c.meetTime && "นัดพบ " + c.meetTime + " น.", c.startTime && "ออกวิ่ง " + c.startTime + " น."].filter(Boolean).join(" · ");
const h = (tag, attrs = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v); n.append(...kids.filter((k) => k !== null && k !== undefined && k !== "")); return n; };
// Invite sign-up only while registration is open; otherwise the same link just opens the details.
// A practice run (content.type "practice", แมน 18 Dec 2026) says ลงชื่อ instead of สมัคร and shows no fee.
const practice = (ev) => ev.content.type === "practice";
const cta = (ev) => (ev.registration.open ? (practice(ev) ? "ดูรายละเอียดและลงชื่อ" : "ดูรายละเอียดและสมัคร") : "ดูรายละเอียด");
const openTxt = (ev) => (practice(ev) ? "เปิดลงชื่อ" : "เปิดรับสมัคร");
const show = new URLSearchParams(location.search).get("show");
const API = document.documentElement.dataset.eventsApi || "/api/events/list";

function card(ev) {
  const c = ev.content, regTxt = ev.registration.open ? openTxt(ev) : ev.registration.full ? "เต็มแล้ว" : practice(ev) ? "ตอนนี้ปิดลงชื่อ" : "ตอนนี้ปิดรับสมัคร";
  const row = (field, dt, dd) => dd ? h("div", { "data-field": field }, h("dt", {}, dt), h("dd", {}, dd)) : null;
  const place = c.place || c.area ? h("dd", { class: "ev-place" }, [c.place, c.area].filter(Boolean).join(" · "), ...(c.mapUrl ? [" · ", h("a", { class: "nw", href: c.mapUrl, target: "_blank", rel: "noopener" }, "เปิดแผนที่")] : [])) : null;
  const st = h("p", { class: "ev-status" + (ev.registration.open ? " is-open" : ""), role: "status" }, regTxt);
  // Sign-up count, shown from the first person (แมน, 18 Dec 2026: "โชว์ทุกจำนวน").
  const n = ev.registration.signedUp || 0, count = n ? h("p", { class: "ev-count", style: "margin:8px 0 0;font-size:14px;font-weight:700" }, (practice(ev) ? "ลงชื่อแล้ว " : "สมัครแล้ว ") + n + " คน") : null;
  return h("article", { class: "event next", "data-until": ev.showUntil, "data-source": "back-office" },
    ev.poster ? h("img", { class: "ev-ph ev-poster", src: ev.poster, width: "959", height: "1200", alt: "โปสเตอร์ " + c.title, loading: "lazy", decoding: "async" }) : null,
    h("div", { class: "ev-tx" }, h("p", { class: "meta" }, [practice(ev) ? "นัดซ้อม" : "", longDate(c.date), c.area].filter(Boolean).join(" · ")), h("h3", { style: "overflow-wrap:anywhere;text-wrap:balance" }, c.title),
      h("dl", { class: "ev-facts" }, row("time", "เวลา", time(c)), row("route", "เส้นทาง", [c.route, route(c)].filter(Boolean).join(" · ")), practice(ev) ? null : row("fee", "ค่าสมัคร", fee(c)), row("fit", "เหมาะกับ", c.fit),
        place ? h("div", { "data-field": "place" }, h("dt", {}, "จุดนัด"), place) : null), st, count),
    h("a", { href: ev.url, class: "button" }, cta(ev)));
}

function eventsPage(list) {
  const up = document.getElementById("upcoming"); if (!up) return;
  const anchor = up.querySelector(".event.next, .first-time, .ev-none");
  for (const ev of list) up.insertBefore(card(ev), anchor);
  const visible = [...up.querySelectorAll(".event.next")].filter((c) => !c.hidden && Date.parse(c.dataset.until || "") > Date.now());
  for (const c of up.querySelectorAll(".event.next")) if (!visible.includes(c)) c.hidden = true;
  const none = up.querySelector(".ev-none");
  if (visible.length) { if (none) none.hidden = true; up.classList.remove("is-empty"); }
}

function homepage(ev) {
  const n = document.getElementById("next"); if (!n) return;
  const c = ev.content;
  n.dataset.until = ev.showUntil; n.classList.remove("is-empty"); n.setAttribute("aria-labelledby", "next-h");
  const none = n.querySelector(".fn-none"); if (none) none.hidden = true;
  const img = n.querySelector(".pic img");
  const pic = n.querySelector(".pic"), title = n.querySelector("#next-h");
  if (title) title.textContent = c.title;
  // แมน (16 Dec 2026): with a poster, the card looks like the MOVE KIDS card: the picture fills the 4:5 photo box
  // and the big event name sits on it, as the homepage sheet styles it. Only the picture changes.
  // The homepage picture ("รูปหน้าแรก") is used when the back office has one; otherwise the poster.
  const picture = ev.cover || ev.poster;
  if (img && picture) {
    img.removeAttribute("srcset"); img.removeAttribute("sizes");
    img.src = picture; img.alt = (ev.cover ? "ภาพ " : "โปสเตอร์ ") + c.title;
    if (pic) pic.classList.add("has-poster");
    // แมน (18 Dec 2026): a poster has its own words, so the big name laid over it clashes (on phones the name sits
    // on the picture). With a poster only (no homepage picture), the name goes above the picture as a normal heading.
    // A homepage picture ("รูปหน้าแรก") keeps the big name on it, like MOVE KIDS.
    if (!ev.cover && title && pic) {
      const box = pic.querySelector(".im"); if (box) pic.insertBefore(title, box);
      pic.classList.add("poster-only");
      const imp = { position: "static", left: "auto", right: "auto", top: "auto", bottom: "auto", "mix-blend-mode": "normal", "text-shadow": "none",
        "overflow-wrap": "anywhere", "text-wrap": "balance" };
      // The phone layout lays the name over the picture in white; give it the normal heading look there.
      if (matchMedia("(max-width: 1023px)").matches) Object.assign(imp, { color: "#161512", "font-size": "clamp(30px, 8vw, 56px)", "line-height": "1.1",
        "letter-spacing": "-0.02em", margin: "0 0 16px", padding: "0 20px" });
      for (const [k, v] of Object.entries(imp)) title.style.setProperty(k, v, "important");
    }
  } else {
    // No poster: no photo, and the event name becomes a normal heading above the details (not the big name, which needs a picture under it).
    if (img) { const box = img.closest(".im") || img; box.hidden = true; box.style.display = "none"; box.classList.add("no-poster"); img.removeAttribute("srcset"); img.removeAttribute("src"); img.alt = ""; }
    if (title && pic) {
      pic.before(title);
      // The homepage sheet sets this heading's size, column and side offsets with !important, so these must be important too.
      const imp = { position: "static", left: "auto", right: "auto", top: "auto", bottom: "auto", "grid-column": "1 / -1", "grid-row": "2", "font-size": "clamp(30px, 6vw, 56px)",
        "line-height": "1.1", "letter-spacing": "-0.02em", "overflow-wrap": "anywhere", "text-wrap": "balance", margin: "12px 0 0", padding: "0 20px", "mix-blend-mode": "normal" };
      for (const [k, v] of Object.entries(imp)) title.style.setProperty(k, v, "important");
      const info = n.querySelector(".info"); if (info) info.style.gridRow = "3";
    }
    if (pic) { pic.classList.add("no-poster"); pic.style.display = "none"; }
  }
  const when = n.querySelector(".when"); if (when) when.textContent = longDate(c.date);
  const lines = n.querySelector("dl.lines");
  if (lines) {
    const rows = [["เวลา", time(c)], ["ระยะ", [c.route, route(c)].filter(Boolean).join(" · ")], ["เหมาะกับ", c.fit], ["จุดนัดพบ", [c.place, c.area].filter(Boolean).join(" ")],
      ["เข้าร่วม", (practice(ev) ? "นัดซ้อม" : fee(c)) + (ev.registration.open ? " · " + openTxt(ev) : "")], ["ร่วมกับ", c.partner]].filter(([, v]) => v);
    lines.replaceChildren(...rows.map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, v))));
  }
  const act = n.querySelector(".info .act");
  if (act) {
    const main = act.querySelector("a.btn"); if (main) { main.href = ev.url; main.textContent = cta(ev); }
    const map = act.querySelector("a.arrow"); if (map) { if (c.mapUrl) map.href = c.mapUrl; else map.remove(); }
  }
}

if (show !== "none") {
  try {
    const r = await fetch(API, { cache: "no-store" });
    const { events = [] } = r.ok ? await r.json() : {};
    const list = events.filter((e) => Date.parse(e.showUntil) > Date.now());
    if (list.length) {
      eventsPage(list);
      // Homepage: a back-office event wins only when the hand-written Next Run has ended or comes later.
      const n = document.getElementById("next");
      const staticUntil = Date.parse(n?.dataset.until || "");
      if (n && (n.classList.contains("is-empty") || !(staticUntil > Date.now()) || Date.parse(list[0].startsAt) < staticUntil)) homepage(list[0]);
    }
  } catch { /* keep the static page */ }
}
