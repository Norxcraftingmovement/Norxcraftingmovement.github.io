/* TEST SITE ONLY. Replays made-up admin answers recorded from the real admin code (record.mjs). Nothing is saved anywhere:
   a tap that would save shows a note instead. Meetups keep a small in-page state so "ขึ้นเว็บ" and the tick can be tried. */
(function () {
  var REC = null, real = window.fetch.bind(window);
  var load = function () { if (REC) return Promise.resolve(REC); return real("./recorded.json", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) { REC = d; return d; }); };
  var res = function (d, s) { return new Response(typeof d === "string" ? d : JSON.stringify(d), { status: s || 200, headers: { "Content-Type": "application/json" } }); };
  var nope = function () { return res({ ok: false, error: "DEMO", message: "หน้าตัวอย่าง: ไม่ได้บันทึกจริง" }, 400); };
  var EV = null, PK = null;
  var places = { ok: true, places: [
    { id: "demo-food", kind: "food", name: "ร้านอาหารตัวอย่าง", district: "อำเภอตัวอย่าง", status: "open", checked: "2026-12-20", point: "19.902000, 99.802000" },
    { id: "demo-cafe", kind: "cafe", name: "ร้านกาแฟตัวอย่าง", district: "อำเภอตัวอย่าง", status: "open", checked: "2026-12-20", point: "19.910000, 99.810000", norx: true },
    { id: "demo-stay", kind: "stay", name: "ที่พักตัวอย่าง", district: "อำเภอตัวอย่าง", status: "open", checked: "2026-12-20", point: "19.930000, 99.830000" } ] };
  window.fetch = function (u, o) {
    var url = new URL(typeof u === "string" ? u : u.url, location.href), p = url.pathname, m = (o && o.method) || "GET", key = p + url.search;
    if (p.indexOf("/api/") !== 0) return real(u, o);
    if (p === "/api/events/places") return Promise.resolve(res(places));
    if (p === "/api/admin/places/read" && m === "POST") {
      var lk = String(JSON.parse(o.body || "{}").link || "");
      if (!/^https:\/\/\S+$/.test(lk)) return Promise.resolve(res({ ok: false, error: "USER_ERROR", message: "วางลิงก์ Google Maps ของร้าน (ขึ้นต้นด้วย https://)" }, 400));
      return Promise.resolve(res({ ok: true, point: "19.903000, 99.803000", name: "ร้านตัวอย่างจากลิงก์", nearest: { title: "ตัวอย่าง Group Run 12K", km: 0.5 } }));
    }
    if (p === "/api/admin/places/add" && m === "POST") { var ab = JSON.parse(o.body || "{}"); return Promise.resolve(res({ ok: true, place: { id: "a-demo", kind: ab.kind, name: (ab.name || "ร้านตัวอย่างจากลิงก์") + " (หน้าตัวอย่าง ไม่ได้บันทึกจริง)" } })); }
    return load().then(function (rec) {
      if (p.indexOf("/api/admin/event-manager") === 0) {
        if (!EV) EV = JSON.parse(rec["/api/admin/event-manager"].body).events;
        var parts = p.replace("/api/admin/event-manager", "").split("/").filter(Boolean), ev = parts[0] && EV.filter(function (e) { return e.id === +parts[0]; })[0];
        if (!parts.length && m === "GET") return res({ ok: true, events: EV, posterReady: true });
        if (ev && parts.length === 1 && m === "GET") return res({ ok: true, event: ev });
        if (ev && parts[1] === "registrations") return res(rec[key] ? rec[key].body : { ok: true, registrations: [] });
        if (ev && parts[1] === "status" && m === "POST") {
          var b = JSON.parse(o.body || "{}"), st = b.status || ev.status, open = typeof b.registrationOpen === "boolean" ? b.registrationOpen : ev.registrationOpen;
          if (st !== "published" || ev.content.type === "other") open = false;
          if (st === "published" && !String(ev.content.place || "").trim()) return res({ ok: false, error: "USER_ERROR", message: "ใส่จุดนัดก่อนขึ้นเว็บ" }, 400);
          ev.status = st; ev.registrationOpen = open; ev.updatedAt = new Date().toISOString(); return res({ ok: true, event: ev });
        }
        if (ev && parts.length === 1 && m === "PUT") { var c = JSON.parse(o.body || "{}"); ev.content = Object.assign({ after: ev.content.after }, c.content || {}); ev.updatedAt = new Date().toISOString(); return res({ ok: true, event: ev }); }
        return nope();
      }
      // Packing keeps a small in-page state so ticking, "แพ็กครบตามใบ" and ยกเลิก can be tried. Nothing is saved.
      if (p === "/api/admin/packing" || p === "/api/admin/packing/packed" || p === "/api/admin/workflow/counts") {
        if (!PK) { var pk0 = Object.keys(rec).filter(function (k) { return k.split("?")[0] === "/api/admin/packing"; })[0]; PK = pk0 ? JSON.parse(rec[pk0].body) : { ok: true, orders: [], packedReady: true }; }
        if (p === "/api/admin/packing/packed" && m === "POST") {
          var pb = JSON.parse(o.body || "{}"), n = 0;
          PK.orders.forEach(function (x) { if (pb.orderNos.indexOf(x.orderNo) >= 0 && x.ready && x.packed !== pb.packed) { x.packed = pb.packed; n++; } });
          return res({ ok: true, changed: n });
        }
        if (p === "/api/admin/packing") return res(PK);
        var ck = Object.keys(rec).filter(function (k) { return k.split("?")[0] === p; })[0], cnt = ck ? JSON.parse(rec[ck].body) : { ok: true };
        cnt.pack = PK.orders.filter(function (x) { return !x.packed; }).length; return res(cnt);
      }
      if (m !== "GET") return nope();
      if (rec[key]) return res(rec[key].body, rec[key].status);
      var same = Object.keys(rec).filter(function (k) { return k.split("?")[0] === p; })[0];
      return same ? res(rec[same].body, rec[same].status) : res({ ok: true });
    });
  };
  if (navigator.serviceWorker) { try { navigator.serviceWorker.register = function () { return Promise.reject(new Error("demo")); }; } catch (e) {} }

  // Admin links made by the page's own script (run rows on the stats page): open the matching test page.
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[href^='/admin/']"); if (!a) return;
    var map = { "/admin/stats/run/": "stats-run.html", "/admin/stats/link/": "stats-link.html", "/admin/stats/": "stats.html", "/admin/event-manager/": "event-manager.html" };
    var u = new URL(a.getAttribute("href"), location.href), f = map[u.pathname]; if (!f) return;
    e.preventDefault(); location.href = "./" + f + (u.search || "");
  }, true);
})();
