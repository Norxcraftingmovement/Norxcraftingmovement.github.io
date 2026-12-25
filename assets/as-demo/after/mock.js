/* TEST SITE ONLY. Replays made-up admin answers recorded from the real admin code (record.mjs). Nothing is saved anywhere:
   a tap that would save shows a note instead. Meetups keep a small in-page state so "ขึ้นเว็บ" and the tick can be tried. */
(function () {
  var REC = null, real = window.fetch.bind(window);
  var load = function () { if (REC) return Promise.resolve(REC); return real("./recorded.json", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) { REC = d; return d; }); };
  var res = function (d, s) { return new Response(typeof d === "string" ? d : JSON.stringify(d), { status: s || 200, headers: { "Content-Type": "application/json" } }); };
  var nope = function () { return res({ ok: false, error: "DEMO", message: "หน้าตัวอย่าง: ไม่ได้บันทึกจริง" }, 400); };
  var EV = null;
  var places = { ok: true, places: [
    { id: "demo-food", kind: "food", name: "ร้านอาหารตัวอย่าง", district: "อำเภอตัวอย่าง", status: "open", checked: "2026-12-20", point: [19.9, 99.8] },
    { id: "demo-cafe", kind: "cafe", name: "ร้านกาแฟตัวอย่าง", district: "อำเภอตัวอย่าง", status: "open", checked: "2026-12-20", point: [19.91, 99.81], norx: true },
    { id: "demo-stay", kind: "stay", name: "ที่พักตัวอย่าง", district: "อำเภอตัวอย่าง", status: "open", checked: "2026-12-20", point: [19.92, 99.82] } ] };
  window.fetch = function (u, o) {
    var url = new URL(typeof u === "string" ? u : u.url, location.href), p = url.pathname, m = (o && o.method) || "GET", key = p + url.search;
    if (p.indexOf("/api/") !== 0) return real(u, o);
    if (p === "/api/events/places") return Promise.resolve(res(places));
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
      if (m !== "GET") return nope();
      if (rec[key]) return res(rec[key].body, rec[key].status);
      var same = Object.keys(rec).filter(function (k) { return k.split("?")[0] === p; })[0];
      return same ? res(rec[same].body, rec[same].status) : res({ ok: true });
    });
  };
  if (navigator.serviceWorker) { try { navigator.serviceWorker.register = function () { return Promise.reject(new Error("demo")); }; } catch (e) {} }
})();
