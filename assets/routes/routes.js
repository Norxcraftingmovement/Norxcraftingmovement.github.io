// [Claude] 2 Jan 2027: Routes pages. Everything here only adds to a page that already works without it:
// the list, the links, the GPX and the numbers are in the HTML from the server.
(() => {
  "use strict";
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
    const s = fig.querySelector(".ra-scale"), cv = fig.querySelector("[data-ra-canvas]"), svg = s && s.querySelector("svg");
    if (!s || !cv || !svg) return;
    const k = cv.getBoundingClientRect().width / Number(fig.dataset.vbw || 1000);
    const [vx, vy] = s.dataset.vec.split(",").map(Number), dx = vx * k, dy = vy * k, w = Math.abs(dx) + 8, h = Math.abs(dy) + 8;
    svg.setAttribute("width", w.toFixed(0)); svg.setAttribute("height", h.toFixed(0)); svg.setAttribute("viewBox", `0 0 ${w.toFixed(1)} ${h.toFixed(1)}`);
    svg.querySelector("path").setAttribute("d", `M4 4 L${(4 + dx).toFixed(1)} ${(4 + dy).toFixed(1)} M4 1 V7 M${(4 + dx).toFixed(1)} ${(1 + dy).toFixed(1)} V${(7 + dy).toFixed(1)}`);
  }
  $$("[data-atlas], [data-route-map]").forEach((f) => { zoomable(f); scaleBar(f); });
  addEventListener("load", () => $$("[data-atlas], [data-route-map]").forEach(scaleBar));

  // ---- /routes/: pick an area on the map, filter road/trail and level ----
  const list = document.querySelector(".rt-list");
  if (list) {
    const fig = document.querySelector("[data-atlas]:not([data-nozoom])");
    const pins = fig ? $$(".ra-pin", fig) : [];
    const rows = $$(".rt-row", list), heads = $$(".rt-head", list);
    const filt = { type: "", level: "" };
    let area = (pins.find((p) => p.classList.contains("is-on")) || {}).dataset?.area || "";
    const shown = () => rows.filter((r) => !r.hidden);
    function pick(id, fromUser) {
      area = id;
      const live = pins.filter((p) => !p.hidden);
      pins.forEach((p) => { const on = p.dataset.area === id; p.classList.toggle("is-on", on); p.setAttribute("aria-pressed", String(on)); });
      $$("[data-area-card]").forEach((c) => { c.hidden = c.dataset.areaCard !== id; });
      rows.forEach((r) => r.classList.toggle("is-on", r.dataset.area === id));
      heads.forEach((h) => h.classList.toggle("is-on", h.dataset.areaHead === id));
      const i = live.findIndex((p) => p.dataset.area === id), no = fig && fig.querySelector("[data-ra-no]"), cnt = fig && fig.querySelector("[data-ra-cnt]");
      if (no) no.textContent = String(i + 1).padStart(2, "0") + " / " + String(live.length).padStart(2, "0");
      const k = shown().filter((r) => r.dataset.area === id).length;
      if (cnt) cnt.textContent = k + (k === 1 ? " ROUTE" : " ROUTES");
      const idx = fig && fig.querySelector(".ra-idx"); if (idx) idx.hidden = !id;
      if (fromUser) { const u = new URL(location.href); u.searchParams.set("area", id); u.hash = ""; history.replaceState(null, "", u); }
    }
    pins.forEach((p) => p.addEventListener("click", () => pick(p.dataset.area, true)));
    function apply() {
      let n = 0, road = 0;
      rows.forEach((r) => { const ok = (!filt.type || r.dataset.type === filt.type) && (!filt.level || r.dataset.level === filt.level); r.hidden = !ok; if (ok) { n++; if (r.dataset.type === "road") road++; } });
      heads.forEach((h) => { const k = rows.filter((r) => r.dataset.area === h.dataset.areaHead && !r.hidden).length; h.hidden = !k; const s = h.querySelector("[data-head-n]"); if (s) s.textContent = k + " เส้น"; });
      pins.forEach((p) => { const k = rows.filter((r) => r.dataset.area === p.dataset.area && !r.hidden).length; p.hidden = !k; const d = p.querySelector(".ra-dot"); if (d) d.textContent = String(k); p.setAttribute("aria-label", p.querySelector(".ra-tip").textContent + " " + k + " เส้นทาง"); });
      const c = document.querySelector("[data-count]");
      if (c) c.textContent = n ? n + " เส้น" + (filt.type ? "" : " · ถนน " + road + " · เทรล " + (n - road)) : "";
      const none = document.querySelector("[data-none]"); if (none) none.hidden = n > 0;
      if (area && !pins.some((p) => p.dataset.area === area && !p.hidden)) { const first = pins.find((p) => !p.hidden); if (first) pick(first.dataset.area, false); }
      else pick(area, false);
    }
    const bar = document.querySelector("[data-filters]");
    if (bar) {
      bar.hidden = false;
      $$(".rt-chip", bar).forEach((b) => b.addEventListener("click", () => {
        filt[b.dataset.g] = b.dataset.v;
        $$(`.rt-chip[data-g="${b.dataset.g}"]`, bar).forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
        apply();
      }));
    }
    apply();
  }

  // ---- /routes/<slug>/: the stops along the way light up on the map, the graph and the list together ----
  const stopBtns = $$(".rt-stops [data-stop]");
  if (stopBtns.length) {
    const map = document.querySelector("[data-route-map]");
    const pins = map ? $$(".rm-pin", map) : [], marks = $$(".rt-prof [data-stop]");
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
