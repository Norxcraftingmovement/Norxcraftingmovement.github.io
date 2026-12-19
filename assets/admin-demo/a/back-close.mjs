// Phone/browser Back closes the open dialog first instead of leaving the page (and losing what was typed).
// Each showModal() adds one history entry; closing by a button removes it again.
(() => {
  const D = globalThis.HTMLDialogElement && HTMLDialogElement.prototype;
  if (!D || !D.showModal || !history.pushState || D.showModal.norxBack) return;
  const open = D.showModal, stack = [];
  let skip = 0;
  const patched = function () {
    const r = open.apply(this, arguments);
    if (stack.indexOf(this) < 0) {
      const d = this;
      stack.push(d);
      try { history.pushState({ ...(history.state || {}), norxDialog: stack.length }, ""); } catch {}
      const onClose = () => {
        d.removeEventListener("close", onClose);
        const k = stack.indexOf(d);
        if (k < 0) return;
        stack.splice(k, 1);
        if (d.norxPopped) { d.norxPopped = false; return; }
        if (history.state && history.state.norxDialog) { skip++; history.back(); }
      };
      d.addEventListener("close", onClose);
    }
    return r;
  };
  patched.norxBack = true;
  D.showModal = patched;
  addEventListener("popstate", () => {
    if (skip) { skip--; return; }
    const d = stack[stack.length - 1];
    if (d && d.open) { d.norxPopped = true; d.close(); }
  });
})();

// Opened from an iPhone Home Screen icon ("Open as Web App"), a page has no browser Back button (แมน, 19 Dec 2026:
// "เข้ามาหน้านี้ไม่มีกดย้อนกลับ"). In that mode only, every admin page gets one "ย้อนกลับ" button at the start of its
// top bar: it goes back like the browser would, or to the overview when there is nothing to go back to.
// The check-in desk keeps its own back link ("Admin" / "นัดทั้งหมด") and gets no second one.
(() => {
  // Preview copies on *.workers.dev only: ?app=1 shows the button without a Home Screen icon. The real admin never runs there.
  const preview = () => { try { if (!/\.workers\.dev$/.test(location.hostname)) return false; if (new URLSearchParams(location.search).has("app")) sessionStorage.setItem("norx-app-test", "1"); return sessionStorage.getItem("norx-app-test") === "1"; } catch { return false; } };
  const standalone = () => { try { return preview() || navigator.standalone === true || matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches; } catch { return false; } };
  const add = () => {
    if (!standalone() || document.querySelector(".app-back") || document.getElementById("ci-back")) return;
    const bar = document.querySelector("header.admin-shell") || document.querySelector("header.print-top");
    if (!bar) return;
    const print = location.pathname.startsWith("/admin/print");
    let fromHere = false;
    try { fromHere = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch {}
    const canBack = fromHere && history.length > 1, home = print ? "" : "/admin/";
    if (!canBack && (!home || location.pathname === home)) return; // nowhere to go
    const b = document.createElement("button");
    b.type = "button"; b.className = "app-back"; b.textContent = "ย้อนกลับ";
    b.addEventListener("click", () => { if (canBack) history.back(); else location.href = home; });
    bar.prepend(b);
  };
  if (typeof document === "undefined") return;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", add); else add();
})();
