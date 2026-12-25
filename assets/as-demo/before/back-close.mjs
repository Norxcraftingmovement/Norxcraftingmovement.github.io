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
