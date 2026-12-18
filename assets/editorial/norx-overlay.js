/* NORX overlay helper
   1) ปุ่มย้อนกลับของมือถือ/เบราว์เซอร์ ปิดรูปหรือกล่องที่เปิดอยู่ก่อน ไม่พาออกจากหน้า
   2) รูปที่ลิงก์ไปไฟล์ .jpg ใน [data-photo-viewer] เปิดเป็นรูปขยายในหน้าเดิม มีปุ่ม "ปิด" ปัดลงเพื่อปิด */
(() => {
  if (window.NORX_OVERLAY) return;
  window.NORX_OVERLAY = true;

  /* ---------- 1) Back closes the open dialog ---------- */
  const D = window.HTMLDialogElement && HTMLDialogElement.prototype;
  if (D && D.showModal && history.pushState) {
    const open = D.showModal, stack = [];
    let skip = 0;
    D.showModal = function () {
      const r = open.apply(this, arguments);
      if (stack.indexOf(this) < 0) {
        const d = this;
        stack.push(d);
        try { history.pushState({ norxOverlay: stack.length }, ''); } catch (e) {}
        const onClose = () => {
          d.removeEventListener('close', onClose);
          const k = stack.indexOf(d);
          if (k < 0) return;
          stack.splice(k, 1);
          if (d._norxPopped) { d._norxPopped = false; return; }
          if (history.state && history.state.norxOverlay) { skip++; history.back(); }
        };
        d.addEventListener('close', onClose);
      }
      return r;
    };
    addEventListener('popstate', () => {
      if (skip) { skip--; return; }
      const d = stack[stack.length - 1];
      if (d && d.open) { d._norxPopped = true; d.close(); }
    });
  }

  /* ---------- 2) In-page photo viewer ---------- */
  const css = `
.nv{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;box-sizing:border-box;background:#0E0D0B;color:#EEEAE1;font-family:inherit}
.nv[open]{display:flex;flex-direction:column}
.nv::backdrop{background:#0E0D0B}
.nv .nv-top{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 16px}
.nv .nv-count{font-size:14px;color:#CFC9BC;font-variant-numeric:tabular-nums}
.nv .nv-stage{position:relative;flex:1;min-height:0;touch-action:pan-y}
.nv .nv-stage img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;transition:transform .2s,opacity .2s}
.nv .nv-cap{margin:8px 16px 0;font-size:14px;line-height:1.5;color:#CFC9BC;text-align:center;min-height:21px}
.nv .nv-bar{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 16px 20px}
.nv .nv-hint{font-size:13px;color:#8F8A80;text-align:center;flex:1}
.nv button{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 20px;border:1px solid #EEEAE1;border-radius:999px;background:transparent;color:#EEEAE1;font:inherit;font-size:15px;font-weight:700;cursor:pointer;white-space:nowrap}
.nv button:focus-visible{outline:2px solid #EEEAE1;outline-offset:3px}
.nv .nv-close{background:#EEEAE1;color:#161512;min-width:96px}
.nv button[hidden]{display:none}
@media (min-width:1024px){.nv .nv-top,.nv .nv-bar{padding-left:32px;padding-right:32px}}`;

  function setup() {
    const roots = document.querySelectorAll('[data-photo-viewer]');
    if (!roots.length || !D || !D.showModal) return;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    const d = document.createElement('dialog');
    d.className = 'nv'; d.setAttribute('aria-label', 'ดูรูปขนาดใหญ่');
    d.innerHTML = '<div class="nv-top"><span class="nv-count" aria-live="polite"></span><button type="button" class="nv-close">ปิด</button></div>' +
      '<div class="nv-stage"><img alt=""></div><p class="nv-cap"></p>' +
      '<div class="nv-bar"><button type="button" class="nv-prev">ก่อนหน้า</button><span class="nv-hint">ปัดลงหรือกดย้อนกลับเพื่อปิด</span><button type="button" class="nv-next">ถัดไป</button></div>';
    document.body.appendChild(d);
    const img = d.querySelector('img'), cap = d.querySelector('.nv-cap'), cnt = d.querySelector('.nv-count');
    const prev = d.querySelector('.nv-prev'), next = d.querySelector('.nv-next');
    let set = [], i = 0;
    const show = () => {
      const a = set[i], th = a.querySelector('img'), fc = a.closest('figure') && a.closest('figure').querySelector('figcaption');
      img.style.transform = ''; img.style.opacity = '';
      img.src = a.getAttribute('href'); img.alt = th ? th.alt : '';
      cap.textContent = fc ? fc.textContent : '';
      cnt.textContent = 'รูป ' + (i + 1) + ' / ' + set.length;
      prev.hidden = next.hidden = set.length < 2;
    };
    const step = n => { i = (i + n + set.length) % set.length; show(); };
    d.querySelector('.nv-close').onclick = () => d.close();
    prev.onclick = () => step(-1); next.onclick = () => step(1);
    d.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); });
    let x0 = null, y0 = null;
    const stage = d.querySelector('.nv-stage');
    stage.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    stage.addEventListener('touchmove', e => {
      if (y0 === null) return;
      const dy = e.touches[0].clientY - y0, dx = e.touches[0].clientX - x0;
      if (dy > 0 && dy > Math.abs(dx)) { img.style.transform = 'translateY(' + dy + 'px)'; img.style.opacity = String(Math.max(.3, 1 - dy / 400)); }
    }, { passive: true });
    stage.addEventListener('touchend', e => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
      x0 = y0 = null;
      if (dy > 90 && dy > Math.abs(dx)) { d.close(); return; }
      img.style.transform = ''; img.style.opacity = '';
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) && set.length > 1) step(dx < 0 ? 1 : -1);
    });
    d.addEventListener('close', () => { img.removeAttribute('src'); });
    for (const root of roots) {
      root.addEventListener('click', e => {
        const a = e.target.closest('a[href]');
        if (!a || !root.contains(a) || !/\.(jpe?g|png|webp)(\?.*)?$/i.test(a.getAttribute('href'))) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
        e.preventDefault();
        set = [...root.querySelectorAll('a[href]')].filter(x => /\.(jpe?g|png|webp)(\?.*)?$/i.test(x.getAttribute('href')));
        i = Math.max(0, set.indexOf(a)); show(); d.showModal();
      });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();
})();
