// [Claude] 1 Jan 2027 (แมน "ใช้ทั้งชุด"): homepage flow, mockup D.
// 1) Race Calendar teaser: races from /api/events/races that still take sign-ups (not closed, deadline not past,
//    not cancelled), up to 3, each row opens the race's own registration page. No race like that: the section stays hidden.
// 2) Start here: the Race Calendar row says how many races are coming; the Shop row copies the preorder status line.
(() => {
  const MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const DAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
  const KIND = { road: "Road", trail: "Trail" };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const ymd = (s) => { const [y, m, d] = String(s).slice(0, 10).split("-").map(Number); return { y, m, d, wd: new Date(Date.UTC(y, m - 1, d)).getUTCDay() }; };
  const km = (d) => (Number.isInteger(d) ? d : Math.round(d * 10) / 10) + "K";
  const https = (u) => { try { const x = new URL(u); return x.protocol === "https:" ? x.href : null; } catch { return null; } };
  const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); // Chiang Rai date
  const open = (r, t) => r && r.title && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.date >= t && r.eventStatus !== "cancelled" &&
    r.registrationStatus !== "closed" && !(r.registrationDeadline && String(r.registrationDeadline).slice(0, 10) < t);
  // Codex audit 1 Jan 2027 #08: the homepage lists the next races by race day, like the calendar, and says which ones
  // are closed or past the last sign-up day we were told, instead of showing only the open ones under "N งานถัดไป".
  const lapsed = (r, t) => r.registrationStatus !== "closed" && r.registrationDeadline && String(r.registrationDeadline).slice(0, 10) < t;
  const status = (r, t) => r.registrationStatus === "closed" ? "ปิดรับสมัครแล้ว"
    : lapsed(r, t) ? "เลยวันปิดรับที่แจ้งไว้ เช็กกับเจ้าของงานอีกครั้ง"
    : r.registrationDeadline ? "รับสมัครถึง " + ymd(r.registrationDeadline).d + " " + MON[ymd(r.registrationDeadline).m - 1]
    : r.registrationStatus === "open" ? "เปิดรับสมัคร" : "ดูค่าสมัครและวันปิดรับที่หน้าสมัคร";

  function row(r, today) {
    const li = el("li"), url = https(r.registrationUrl), a = el(url ? "a" : "div"), t = ymd(r.date);
    if (url) { a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.setAttribute("aria-label", r.title + " " + t.d + " " + MON[t.m - 1] + (open(r, today) ? " ดูหน้าสมัคร" : " ดูรายละเอียดงาน") + " (เปิดหน้าใหม่)"); }
    const date = el("span", "hf-date"); date.append(el("strong", null, String(t.d)), el("span", "m", MON[t.m - 1]), el("span", "w", DAYS[t.wd]));
    const body = el("span", "hf-rb"), head = el("span", "hf-head");
    const kind = [KIND[r.raceType], r.place || r.area].filter(Boolean).join(" · ");
    if (kind) head.append(el("span", "hf-rk", kind));
    head.append(el("span", "hf-rt", r.title));
    body.append(head);
    const ds = Array.isArray(r.distances) ? r.distances.filter((d) => typeof d === "number") : [];
    body.append(el("span", "hf-rd", ds.map(km).join(" · ")), el("span", "hf-rs", status(r, today)));
    a.append(date, body); li.append(a); return li;
  }

  async function races() {
    const sec = document.getElementById("races"), list = sec && sec.querySelector(".hf-rlist"), meta = document.querySelector('[data-hf="races"]');
    if (!list) return;
    try {
      const demo = new URLSearchParams(location.search).get("demo") === "races" ? "?demo=races" : "";
      const r = await fetch("/api/events/races" + demo, { headers: { Accept: "application/json" } });
      if (!r.ok) return;
      const j = await r.json(), t = today();
      const all = (Array.isArray(j.races) ? j.races : []).filter((x) => x && x.title && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && x.date >= t && x.eventStatus !== "cancelled")
        .sort((a, b) => a.date.localeCompare(b.date));
      if (meta && all.length) meta.textContent = all.length + " งานในปฏิทิน · เช็กกับหน้าสมัครแล้ว";
      const shown = all.slice(0, 3);
      if (!shown.length) return;
      list.replaceChildren(...shown.map((x) => row(x, t)));
      sec.hidden = false;
    } catch { /* the teaser stays hidden; Start here still links to the calendar */ }
  }

  function shop() {
    const src = document.getElementById("availability"), meta = document.querySelector('[data-hf="shop"]');
    if (!src || !meta) return;
    const base = meta.textContent, bad = /กำลังโหลด|ไม่ได้|ผิดพลาด/;
    // shop.js shows a closed or upcoming round in #availability and hides it once a round is open (Codex P2, 1 Jan):
    // then the open-round badge says it; otherwise keep the plain line.
    const copy = () => {
      const s = (src.textContent || "").trim(), badge = document.querySelector("[data-open-badge]"), b = badge ? (badge.textContent || "").trim() : "";
      meta.textContent = !src.hidden && s && !bad.test(s) ? s : src.hidden && b && !bad.test(b) && !/^พรีออเดอร์$/.test(b) ? b + " · " + base : base;
    };
    copy();
    const mo = new MutationObserver(copy);
    mo.observe(src, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
    for (const b of document.querySelectorAll("[data-open-badge]")) mo.observe(b, { childList: true, characterData: true, subtree: true });
  }

  races(); shop();
})();
