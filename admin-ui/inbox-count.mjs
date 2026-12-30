// [Claude] 30 Dec 2026. Puts how many items wait in รอตรวจ on the menu. Read only; shows nothing if the inbox can't be read.
try {
  const r = await fetch("/api/admin/event-manager/inbox", { credentials: "same-origin" });
  const n = r.ok ? ((await r.json()).items || []).length : 0;
  for (const b of document.querySelectorAll("[data-inbox-count]")) { b.hidden = !n; b.textContent = n; }
} catch { /* the menu works without the count */ }
