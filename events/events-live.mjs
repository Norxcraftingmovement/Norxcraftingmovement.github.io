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
const cta = (ev) => (ev.registration.open ? "ดูรายละเอียดและสมัคร" : "ดูรายละเอียด");
const show = new URLSearchParams(location.search).get("show");
const API = document.documentElement.dataset.eventsApi || "/api/events/list";

function card(ev) {
  const c = ev.content, regTxt = ev.registration.open ? "เปิดรับสมัคร" : ev.registration.full ? "เต็มแล้ว" : "ตอนนี้ปิดรับสมัคร";
  const row = (field, dt, dd) => dd ? h("div", { "data-field": field }, h("dt", {}, dt), h("dd", {}, dd)) : null;
  const place = c.place || c.area ? h("dd", { class: "ev-place" }, [c.place, c.area].filter(Boolean).join(" · "), ...(c.mapUrl ? [" · ", h("a", { class: "nw", href: c.mapUrl, target: "_blank", rel: "noopener" }, "เปิดแผนที่")] : [])) : null;
  const st = h("p", { class: "ev-status" + (ev.registration.open ? " is-open" : ""), role: "status" }, regTxt);
  return h("article", { class: "event next", "data-until": ev.showUntil, "data-source": "back-office" },
    ev.poster ? h("img", { class: "ev-ph", src: ev.poster, width: "959", height: "1200", alt: "โปสเตอร์ " + c.title, loading: "lazy", decoding: "async" }) : null,
    h("div", { class: "ev-tx" }, h("p", { class: "meta" }, [longDate(c.date), c.area].filter(Boolean).join(" · ")), h("h3", { style: "overflow-wrap:anywhere;text-wrap:balance" }, c.title),
      h("dl", { class: "ev-facts" }, row("time", "เวลา", time(c)), row("route", "เส้นทาง", [c.route, route(c)].filter(Boolean).join(" · ")), row("fee", "ค่าสมัคร", fee(c)), row("fit", "เหมาะกับ", c.fit),
        place ? h("div", { "data-field": "place" }, h("dt", {}, "จุดนัด"), place) : null), st),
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
  // แมน (16 Dec 2026): a back-office event shows its poster whole, in its own shape (never cropped),
  // and the event name sits above it as a heading, not on top of the picture.
  if (title && pic) {
    pic.before(title);
    // The homepage sheet sets this heading's size, column and side offsets with !important, so these must be important too.
    const imp = { position: "static", left: "auto", right: "auto", top: "auto", bottom: "auto", "grid-column": "1 / -1", "grid-row": "2", "font-size": "clamp(30px, 6vw, 56px)",
      "line-height": "1.1", "letter-spacing": "-0.02em", "overflow-wrap": "anywhere", "text-wrap": "balance", margin: "12px 0 0", padding: "0 20px", "mix-blend-mode": "normal" };
    for (const [k, v] of Object.entries(imp)) title.style.setProperty(k, v, "important");
    Object.assign(pic.style, { gridRow: "3" });
    const info = n.querySelector(".info"); if (info) info.style.gridRow = "3";
  }
  if (img && ev.poster) {
    img.removeAttribute("srcset"); img.removeAttribute("width"); img.removeAttribute("height"); img.removeAttribute("style");
    img.src = ev.poster; img.alt = "โปสเตอร์ " + c.title;
    img.style.setProperty("height", "auto", "important"); img.style.setProperty("object-fit", "contain", "important");
    const box = img.closest(".im"); if (box) { box.style.setProperty("aspect-ratio", "auto", "important"); box.style.setProperty("height", "auto", "important"); }
    if (pic) pic.classList.add("has-poster");
  } else if (img) {
    const box = img.closest(".im") || img; box.hidden = true; box.style.display = "none"; box.classList.add("no-poster"); img.removeAttribute("srcset"); img.removeAttribute("src"); img.alt = "";
    if (pic) { pic.classList.add("no-poster"); pic.style.display = "none"; }
  }
  const when = n.querySelector(".when"); if (when) when.textContent = longDate(c.date);
  const lines = n.querySelector("dl.lines");
  if (lines) {
    const rows = [["เวลา", time(c)], ["ระยะ", [c.route, route(c)].filter(Boolean).join(" · ")], ["เหมาะกับ", c.fit], ["จุดนัดพบ", [c.place, c.area].filter(Boolean).join(" ")],
      ["เข้าร่วม", fee(c) + (ev.registration.open ? " · เปิดรับสมัคร" : "")], ["ร่วมกับ", c.partner]].filter(([, v]) => v);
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
