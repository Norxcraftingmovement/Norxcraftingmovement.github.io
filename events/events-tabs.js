// [Claude] 1 Jan 2027 (แมน "ใช้ทั้งชุด", mockup E): Events tabs. On /events/ the Upcoming Runs and Past Runs tabs switch
// the page's own sections (the address keeps #upcoming or #past, so menu and footer links still land on the right tab);
// Race Calendar is its own page. Run Clubs appears as a tab only when /api/events/clubs lists at least one club.
(() => {
  const nav = document.querySelector(".ev-tabs"); if (!nav) return;
  // Codex audit 1 Jan 2027 #12: on a phone the four tabs scroll sideways; the strip opens with the current tab in view.
  const strip = nav.querySelector(".ev-tabs-in"), cur = () => nav.querySelector('[aria-current="page"]');
  const reveal = () => { const c = cur(); if (!strip || !c || c.hidden) return; const l = c.offsetLeft - strip.offsetLeft, r = l + c.offsetWidth;
    if (r > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = r - strip.clientWidth; else if (l < strip.scrollLeft) strip.scrollLeft = l; };
  reveal(); addEventListener("resize", reveal);
  const clubs = nav.querySelector("[data-tab-clubs]");
  const uxPreview = new URLSearchParams(location.search).get("demo") === "ux" && (location.hostname.endsWith(".workers.dev") || ["localhost","127.0.0.1"].includes(location.hostname));
  if (clubs) fetch("/api/events/clubs" + (uxPreview ? "?demo=clubs" : ""), { headers: { Accept: "application/json" } }).then((r) => (r.ok ? r.json() : null))
    .then((j) => { if (j && Array.isArray(j.clubs) && j.clubs.length) clubs.hidden = false; }).catch(() => {});
  const past = document.getElementById("past"); if (!past) return; // Race Calendar page: links only
  const upPanels = ["upcoming", "others"].map((id) => document.getElementById(id)).concat([document.querySelector(".first-run")]).filter(Boolean);
  const tUp = nav.querySelector('[data-tab="upcoming"]'), tPast = nav.querySelector('[data-tab="past"]');
  function show() {
    const isPast = location.hash === "#past";
    past.classList.toggle("ev-hide", !isPast);
    for (const p of upPanels) p.classList.toggle("ev-hide", isPast);
    tUp.toggleAttribute("aria-current", !isPast); tPast.toggleAttribute("aria-current", isPast);
    if (isPast) tPast.setAttribute("aria-current", "page"); else tUp.setAttribute("aria-current", "page");
  }
  // The site's smooth-scroll script keeps in-page links from changing the address, so the tabs set it themselves.
  nav.addEventListener("click", (e) => {
    const a = e.target.closest("[data-tab]"); if (!a) return;
    e.preventDefault();
    const h = a.dataset.tab === "past" ? "#past" : "#upcoming";
    if (location.hash !== h) history.pushState(null, "", h);
    show();
    if (nav.getBoundingClientRect().top < 0) nav.scrollIntoView();
  });
  window.addEventListener("hashchange", show); window.addEventListener("popstate", show); show();
})();
