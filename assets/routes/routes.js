// [Claude] 2 Jan 2027: Routes pages. Everything here only adds to a page that already works without it:
// the list, the links, the GPX and the numbers are in the HTML from the server.
(() => {
  "use strict";
  const PAGE_SIZE = 12, PREVIEW_SIZE = 6;
  const normalized = (s) => String(s || "").normalize("NFKC").toLocaleLowerCase("th").trim().replace(/\s+/g, " ");
  // Keep result selection independent of the DOM: all filters run across the complete set, not just the first page.
  function routeMatches(r, f, includeArea = true) {
    const km = Number(r.km);
    if ((f.type && r.type !== f.type) || (f.level && r.level !== f.level) || (includeArea && f.area && r.area !== f.area)) return false;
    if (f.distance === "short" && !(km < 10)) return false;
    if (f.distance === "medium" && !(km >= 10 && km <= 20)) return false;
    if (f.distance === "long" && !(km > 20)) return false;
    const q = normalized(f.q), source = normalized(r.search);
    return !q || q.split(" ").every((word) => source.includes(word));
  }
  function resultPlan(rows, f, limit = PAGE_SIZE) {
    const matches = rows.filter((r) => routeMatches(r.dataset || r, f));
    return { total: matches.length, visible: matches.slice(0, limit), remaining: Math.max(0, matches.length - limit) };
  }
  function readDiscovery(search, areas, total) {
    const p = new URLSearchParams(search);
    const one = (key, values) => values.includes(p.get(key)) ? p.get(key) : "";
    const f = { area: one("area", areas), type: one("type", ["road", "trail"]), level: one("level", ["easy", "mid", "hard"]),
      distance: one("distance", ["short", "medium", "long"]), q: (p.get("q") || "").slice(0, 100).trim() };
    const n = /^\d+$/.test(p.get("shown") || "") ? Number(p.get("shown")) : PAGE_SIZE;
    const opened = p.has("open") ? (p.get("open") || "").split(",").filter(a => areas.includes(a)) : f.area ? [f.area] : [];
    const areaLimits = {};
    for (const pair of (p.get("more") || "").split(",")) { const [a,k] = pair.split(":"); if (areas.includes(a) && /^\d+$/.test(k || "")) areaLimits[a] = Math.max(PAGE_SIZE, Math.min(total, Number(k))); }
    if (f.area && !areaLimits[f.area] && n > PAGE_SIZE) areaLimits[f.area] = Math.min(total,n);
    return { f, limit: Math.max(PAGE_SIZE, Math.min(total, n)), opened, areaLimits };
  }
  // Node regression tests use the exact production filter and pagination logic without needing a browser shim.
  if (typeof document === "undefined") {
    if (typeof module !== "undefined") module.exports = { PAGE_SIZE, PREVIEW_SIZE, routeMatches, resultPlan, readDiscovery };
    return;
  }
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  // ---- zoom: two fingers or the + − buttons (แมน 2 Jan: "ซูมอินเอาท์แบบมือจีบ"); one finger keeps scrolling the page ----
  function zoomable(fig) {
    if (fig.hasAttribute("data-nozoom")) return;
    const body = fig.querySelector(".ra-body"), cv = fig.querySelector("[data-ra-canvas]"), bar = fig.querySelector(".ra-zoom"), hint = fig.querySelector(".ra-hint");
    if (!body || !cv || !bar) return;
    bar.hidden = false;
    const bin = bar.querySelector('[data-z="in"]'), bout = bar.querySelector('[data-z="out"]'), ball = bar.querySelector('[data-z="reset"]');
    const MAX = 4;
    let z = 1, tx = 0, ty = 0;
    const size = () => body.getBoundingClientRect();
    function clamp() {
      const r = size();
      tx = Math.min(0, Math.max(r.width - r.width * z, tx));
      ty = Math.min(0, Math.max(r.height - r.height * z, ty));
    }
    function apply() {
      clamp();
      cv.style.transform = z === 1 ? "" : `translate(${tx}px,${ty}px) scale(${z})`;
      cv.style.setProperty("--iz", String(1 / z));
      cv.style.setProperty("--izl", String(1 / Math.sqrt(z)));
      if (z > 1.35) fig.setAttribute("data-z", ""); else fig.removeAttribute("data-z");
      bin.disabled = z >= MAX - 0.01; bout.disabled = z <= 1.001; ball.hidden = z <= 1.001;
      scaleBar(fig);
    }
    function zoomAt(nz, cx, cy) { // cx, cy: point in the body box that stays still
      nz = Math.max(1, Math.min(MAX, nz));
      const px = (cx - tx) / z, py = (cy - ty) / z;
      z = nz; tx = cx - px * z; ty = cy - py * z; apply();
    }
    const centre = () => { const sel = fig.querySelector(".ra-pin.is-on, .rm-pin.is-on"), r = size(); if (!sel || z > 1.001) return [r.width / 2, r.height / 2]; const p = sel.getBoundingClientRect(); return [p.left + p.width / 2 - r.left, p.top + p.height / 2 - r.top]; };
    bin.addEventListener("click", () => { const [x, y] = centre(); zoomAt(z * 1.6, x, y); });
    bout.addEventListener("click", () => { const r = size(); zoomAt(z / 1.6, r.width / 2, r.height / 2); });
    ball.addEventListener("click", () => { z = 1; tx = ty = 0; apply(); });
    // pointers: two fingers pinch and move; a mouse drags when zoomed; one finger is left to the page
    const pts = new Map(); let start = null, hintT = 0, moved = false;
    const mid = () => { const a = [...pts.values()], r = size(); return [(a[0].x + a[1].x) / 2 - r.left, (a[0].y + a[1].y) / 2 - r.top, Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y)]; };
    body.addEventListener("pointerdown", (e) => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
      moved = false;
      if (pts.size === 2) { const [x, y, d] = mid(); start = { x, y, d, z, tx, ty }; }
      else if (e.pointerType === "mouse" && z > 1) start = { mx: e.clientX, my: e.clientY, tx, ty };
    });
    body.addEventListener("pointermove", (e) => {
      const p = pts.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (pts.size === 2 && start && start.d) {
        const [x, y, d] = mid(), nz = Math.max(1, Math.min(MAX, start.z * d / start.d));
        const px = (start.x - start.tx) / start.z, py = (start.y - start.ty) / start.z;
        z = nz; tx = x - px * z; ty = y - py * z; apply(); moved = true; e.preventDefault();
      } else if (e.pointerType === "mouse" && start && start.mx !== undefined && (e.buttons & 1)) {
        tx = start.tx + (e.clientX - start.mx); ty = start.ty + (e.clientY - start.my); apply(); if (Math.abs(dx) + Math.abs(dy) > 0) moved = true;
      } else if (e.pointerType === "touch" && pts.size === 1 && z > 1 && Math.abs(dx) + Math.abs(dy) > 6 && hint) {
        hint.hidden = false; clearTimeout(hintT); hintT = setTimeout(() => { hint.hidden = true; }, 1400);
      }
    }, { passive: false });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) start = null; };
    body.addEventListener("pointerup", up); body.addEventListener("pointercancel", up); body.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") up(e); });
    // a drag that moved the map is not a tap on a pin
    body.addEventListener("click", (e) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
    body.addEventListener("touchmove", (e) => { if (e.touches.length === 2) e.preventDefault(); }, { passive: false });
    window.addEventListener("resize", () => apply());
    apply();
  }
  function scaleBar(fig) {
    const s = (fig.closest(".rm-wrap") || fig).querySelector(".ra-scale"), cv = fig.querySelector("[data-ra-canvas]"), svg = s && s.querySelector("svg");
    if (!s || !cv || !svg) return;
    const k = cv.getBoundingClientRect().width / Number(fig.dataset.vbw || 1000);
    const [vx, vy] = s.dataset.vec.split(",").map(Number), dx = vx * k, dy = vy * k, w = Math.abs(dx) + 8, h = Math.abs(dy) + 8;
    svg.setAttribute("width", w.toFixed(0)); svg.setAttribute("height", h.toFixed(0)); svg.setAttribute("viewBox", `0 0 ${w.toFixed(1)} ${h.toFixed(1)}`);
    svg.querySelector("path").setAttribute("d", `M4 4 L${(4 + dx).toFixed(1)} ${(4 + dy).toFixed(1)} M4 1 V7 M${(4 + dx).toFixed(1)} ${(1 + dy).toFixed(1)} V${(7 + dy).toFixed(1)}`);
  }
  $$("[data-atlas], [data-route-map]").forEach((f) => { zoomable(f); scaleBar(f); });
  addEventListener("load", () => $$("[data-atlas], [data-route-map]").forEach(scaleBar));

  // ---- the Routes block (homepage and /routes/): pick an area on the map or the index; /routes/ also filters the list ----
  const mob = matchMedia("(max-width: 699px)");
  $$("[data-cx]").forEach((cx) => {
    const fig = cx.querySelector("[data-atlas]"), W = Number(fig.dataset.vbw), H = Number(fig.dataset.vbh);
    const pins = $$(".ra-pin", fig), picks = $$("[data-pick]", cx), cards = $$("[data-area-card]", cx);
    const tag = fig.querySelector("[data-cx-tag]"), line = fig.querySelector("[data-cx-line]");
    const page = cx.closest(".rt-wrap"), list = page && page.querySelector(".rt-list");
    const rows = list ? $$(".rt-row", list) : [], heads = list ? $$(".rt-head", list) : [], groups = list ? $$("[data-route-group]",list) : [];
    if (!pins.length) return;
    const areaIds = pins.map((p) => p.dataset.area);
    let { f: filt, opened = [], areaLimits = {} } = page ? readDiscovery(location.search, areaIds, rows.length) : { f: { type: "", level: "", area: "", distance: "", q: "" } };
    let area = filt.area || (pins.find((p) => p.classList.contains("is-on")) || pins[0]).dataset.area;
    // the name box goes beside the chosen dot on whichever corner covers no other dot and stays inside the map (Cream: "ป้ายหลบจุดอื่น")
    function place() {
      const p = pins.find((x) => x.dataset.area === area); if (!p || !tag) return;
      tag.textContent = (cards.find((c) => c.dataset.areaCard === area)?.querySelector(".cx-an") || {}).textContent || "";
      tag.hidden = !!p.hidden;
      const body = fig.querySelector(".ra-body"), bw = body.clientWidth, bh = body.clientHeight;
      if (p.hidden || !bw) { if (line) line.setAttribute("d", ""); return; }
      const k = bw / W, x = +p.dataset.x * k, y = +p.dataset.y * k, tw = tag.offsetWidth, th = tag.offsetHeight;
      const r = parseFloat(getComputedStyle(cx).getPropertyValue("--d")) / 2 + 6 || 18;
      const others = pins.filter((o) => o !== p && !o.hidden).map((o) => [+o.dataset.x * k, +o.dataset.y * k]);
      let best = null;
      const cand = [];
      for (const [dx, dy] of [[18, 30], [18, 46], [28, 16]]) for (const [sx, sy] of [[1, -1], [-1, -1], [1, 1], [-1, 1]]) cand.push([dx, dy, sx, sy]);
      for (const dx of [26, 40]) for (const sx of [1, -1]) cand.push([dx, 0, sx, 0]);
      for (const [dx, dy, sx, sy] of cand) {
        const ax = x + sx * dx, ay = y + sy * dy, L = sx > 0 ? ax : ax - tw, T = sy < 0 ? ay - th : sy > 0 ? ay : ay - th / 2;
        let cost = 0;
        for (const [ox, oy] of others) { const cxp = Math.max(L, Math.min(ox, L + tw)), cyp = Math.max(T, Math.min(oy, T + th)); if (Math.hypot(ox - cxp, oy - cyp) < r) cost += 100; }
        cost += (Math.max(0, -L) + Math.max(0, L + tw - bw) + Math.max(0, -T) + Math.max(0, T + th - bh)) * 20;
        cost += (sy > 0 ? 4 : sy === 0 ? 3 : 0) + (dy > 30 ? 1 : 0) + (dx > 18 ? 1 : 0);
        if (!best || cost < best.cost) best = { cost, ax, ay, sx, sy };
      }
      tag.style.left = (best.ax / bw * 100).toFixed(3) + "%"; tag.style.top = (best.ay / bh * 100).toFixed(3) + "%";
      const ty = best.sy < 0 ? "-100%" : best.sy > 0 ? "0" : "-50%";
      tag.style.transform = `translate(${best.sx > 0 ? "0" : "-100%"},${ty}) scale(var(--iz,1))`;
      tag.style.transformOrigin = `${best.sx > 0 ? "0" : "100%"} ${best.sy < 0 ? "100%" : best.sy > 0 ? "0" : "50%"}`;
      if (line) line.setAttribute("d", `M${(x / k).toFixed(1)} ${(y / k).toFixed(1)} L${(best.ax / k).toFixed(1)} ${(best.ay / k).toFixed(1)}`);
    }
    addEventListener("resize", place);
    const bar = page && page.querySelector("[data-filters]");
    const qInput = bar && bar.querySelector("[data-route-q]"), areaSelect = bar && bar.querySelector("[data-route-area]");
    const distanceSelect = bar && bar.querySelector("[data-route-distance]"), clear = bar && bar.querySelector("[data-route-clear]");
    function syncFolds() {
      for (const group of groups) {
        const d = group.querySelector("[data-area-fold]"), id = group.dataset.routeGroup;
        if (d && d.open !== opened.includes(id)) d.open = opened.includes(id);
      }
    }
    function syncControls() {
      if (!bar) return;
      if (qInput && qInput.value !== filt.q) qInput.value = filt.q;
      if (areaSelect) areaSelect.value = filt.area;
      if (distanceSelect) distanceSelect.value = filt.distance;
      $$(".rt-chip", bar).forEach((b) => b.setAttribute("aria-pressed", String(filt[b.dataset.g] === b.dataset.v)));
      if (clear) clear.hidden = !Object.values(filt).some(Boolean);
      syncFolds();
    }
    function writeState() {
      if (!page) return;
      const u = new URL(location.href);
      for (const [key, value] of Object.entries(filt)) {
        if (value) u.searchParams.set(key, value); else u.searchParams.delete(key);
      }
      u.searchParams.delete("shown"); u.searchParams.delete("list");
      const openKey = opened.join(",");
      // Explicit empty keeps an area folded on Back even if it is selected on the map.
      if (opened.length || filt.area) u.searchParams.set("open", openKey); else u.searchParams.delete("open");
      const moreKey = Object.entries(areaLimits).filter(([a,k]) => areaIds.includes(a) && k>PAGE_SIZE).map(([a,k])=>a+":"+k).join(",");
      if (moreKey) u.searchParams.set("more",moreKey); else u.searchParams.delete("more");
      if (u.href !== location.href) history.replaceState(history.state, "", u);
    }
    function pick(id) {
      area = id;
      pins.forEach((p) => { const on = p.dataset.area === id; p.classList.toggle("is-on", on); p.setAttribute("aria-pressed", String(on)); });
      // On the index "all areas" is a list scope, while the atlas may still preview the first available area.
      picks.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pick === (page ? filt.area : id))));
      cards.forEach((c) => { c.hidden = c.dataset.areaCard !== id || c.dataset.empty === "1"; });
      heads.forEach((h) => h.classList.toggle("is-on", h.dataset.areaHead === id));
      place();
    }
    function chooseArea(id) {
      if (!page) { pick(id); return; }
      filt.area = id;
      areaLimits = {}; opened = id ? [id] : [];
      if (id) area = id;
      apply();
      writeState();
    }
    pins.forEach((p) => p.addEventListener("click", () => chooseArea(p.dataset.area)));
    picks.forEach((b) => b.addEventListener("click", () => chooseArea(b.dataset.pick)));
    $$(".cx-more[data-area-link]", cx).forEach((a) => a.addEventListener("click", () => chooseArea(a.dataset.areaLink)));
    mob.addEventListener ? mob.addEventListener("change", place) : mob.addListener(place);
    function apply() {
      const plan = resultPlan(rows, filt, rows.length);
      groups.forEach((g) => {
        const id=g.dataset.routeGroup, h=g.querySelector("[data-area-head]"), subset=$$(".rt-row",g);
        const p=resultPlan(subset,filt,areaLimits[id] || PAGE_SIZE), shown=new Set(p.visible);
        subset.forEach(r=>{r.hidden=!shown.has(r);});
        g.hidden=!p.total;
        const n=h?.querySelector("[data-head-n]"); if(n)n.textContent=p.total+(p.total===1?" ROUTE":" ROUTES");
        const pg=g.querySelector("[data-route-pages]"), btn=g.querySelector("[data-route-more]"), pr=g.querySelector("[data-route-progress]");
        if(pg)pg.hidden=!p.total || !p.remaining && p.total<=PAGE_SIZE;
        if(pr)pr.textContent="แสดง "+p.visible.length+" จาก "+p.total+" เส้นทาง";
        if(btn){btn.hidden=!p.remaining;btn.textContent="ดูเพิ่มอีก "+Math.min(PAGE_SIZE,p.remaining)+" เส้นทาง";}
      });
      cards.forEach((c) => {
        const lis = $$(".cx-rs li", c), matches = lis.filter((li) => routeMatches(li.dataset, filt, false));
        const preview = new Set(matches.slice(0, PREVIEW_SIZE));
        lis.forEach((li) => { li.hidden = !preview.has(li); });
        const k = matches.length, id = c.dataset.areaCard;
        c.dataset.empty = k ? "" : "1";
        const p = pins.find((x) => x.dataset.area === id), b = picks.find((x) => x.dataset.pick === id);
        if (p) { p.hidden = !k; const d = p.querySelector(".ra-dot"); if (d) d.textContent = String(k); p.setAttribute("aria-label", (c.querySelector(".cx-an") || {}).textContent + " " + k + " เส้นทาง"); }
        if (b) b.hidden = !page && !k; // leave the area index navigable on /routes/, even with no current matches
        const link = c.querySelector(".cx-more");
        if (link) {
          link.hidden = k <= PREVIEW_SIZE;
          link.textContent = "ดูทั้ง " + k + " เส้นทางในพื้นที่นี้";
        }
        const summary = c.querySelector(".cx-asum");
        if (page && summary && k) {
          const km = matches.map((li) => Number(li.dataset.km)).filter(Number.isFinite);
          const fmt = (v) => Math.round(v * 10) / 10;
          const lo = Math.min(...km), hi = Math.max(...km);
          summary.textContent = k + " เส้นทาง" + (km.length ? " · " + fmt(lo) + (lo !== hi ? "–" + fmt(hi) : "") + " กม." : "");
        }
      });
      const c = page && page.querySelector("[data-count]"); if (c) c.textContent = plan.total + (plan.total === 1 ? " ROUTE" : " ROUTES");
      const none = page && page.querySelector("[data-none]"); if (none) none.hidden = plan.total > 0;
      const live = pins.filter((p) => !p.hidden);
      // Do not silently clear the chosen area when another filter gives zero results.
      if (filt.area) pick(filt.area);
      else if (!live.some((p) => p.dataset.area === area) && live[0]) pick(live[0].dataset.area); else pick(area);
      syncControls();
      return plan;
    }
    const changed = () => { areaLimits = {}; 
      if (filt.q.trim()) { const matches=rows.filter(r=>routeMatches(r.dataset,filt)); if(matches.length<=PAGE_SIZE) opened=[...new Set(matches.map(r=>r.dataset.area))]; }
      apply(); writeState(); };
    if (bar) {
      bar.hidden = false;
      for (const g of groups) {
        const id=g.dataset.routeGroup,d=g.querySelector("[data-area-fold]"),more=g.querySelector("[data-route-more]");
        d?.addEventListener("toggle",()=>{ if(d.open===opened.includes(id))return; opened=d.open?[...opened,id]:opened.filter(a=>a!==id);writeState(); });
        more?.addEventListener("click",(e)=>{const old=areaLimits[id]||PAGE_SIZE;areaLimits[id]=Math.min(rows.length,old+PAGE_SIZE);apply();writeState();if(e.detail===0)$$(".rt-row:not([hidden]) a",g)[old]?.focus();});
      }
      $$(".rt-chip", bar).forEach((b) => b.addEventListener("click", () => { filt[b.dataset.g] = b.dataset.v; changed(); }));
      if (qInput) qInput.addEventListener("input", () => { filt.q = qInput.value.slice(0, 100); changed(); });
      if (areaSelect) areaSelect.addEventListener("change", () => chooseArea(areaSelect.value));
      if (distanceSelect) distanceSelect.addEventListener("change", () => { filt.distance = distanceSelect.value; changed(); });
      if (clear) clear.addEventListener("click", () => {
        filt = { area: "", type: "", level: "", distance: "", q: "" }; opened=[]; changed();
        if (qInput) qInput.focus();
      });
      addEventListener("popstate", () => {
        ({ f: filt, opened, areaLimits } = readDiscovery(location.search, areaIds, rows.length)); apply();
      });
    }
    apply();
  });

  // ---- /routes/<slug>/: the stops along the way light up on the map, the graph and the list together ----
  const stopBtns = $$(".rt-stops [data-stop]");
  if (stopBtns.length) {
    const map = document.querySelector("[data-route-map]");
    const pins = map ? $$(".rm-pin", map) : [], marks = $$(".rt-pw [data-stop]");
    const sel = (i) => {
      stopBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.stop === String(i))));
      pins.forEach((p) => p.classList.toggle("is-on", p.dataset.stop === String(i)));
      marks.forEach((c) => c.classList.toggle("is-on", c.dataset.stop === String(i)));
    };
    stopBtns.forEach((b) => b.addEventListener("click", () => sel(b.dataset.stop)));
    pins.forEach((p) => p.addEventListener("click", () => { sel(p.dataset.stop); }));
    sel("0");
  }
  const share = document.getElementById("rt-share");
  if (share) {
    share.hidden = false;
    share.addEventListener("click", async () => {
      const d = { title: document.title, url: location.href.split("#")[0].split("?")[0] };
      try { if (navigator.share) { await navigator.share(d); return; } await navigator.clipboard.writeText(d.url); share.textContent = "คัดลอกลิงก์แล้ว"; setTimeout(() => { share.textContent = "แชร์เส้นนี้"; }, 2000); } catch { /* closed */ }
    });
  }
})();
