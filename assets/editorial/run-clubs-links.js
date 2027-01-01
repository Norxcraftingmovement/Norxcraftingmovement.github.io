// [Claude] 1 Jan 2027 (homepage flow, rule "ส่วนที่ไม่มีข้อมูลให้ซ่อน"). Not on /help/ (kept network-free on purpose), /cart/ or run pages (protected paths). The Run Clubs links in the menu and footer lead to
// /events/clubs/, which is empty until NORX adds a club in /admin. Until /api/events/clubs lists at least one club, this hides
// those links on every page (the club page itself keeps them). It asks once per visit and keeps the answer for the visit.
(() => {
  if (location.pathname.startsWith("/events/clubs")) return;
  const links = () => [...document.querySelectorAll('a[href="/events/clubs/"]')].filter((a) => a.closest("#norx-menu, footer"));
  // footer: the link sits in its own <li>; menu: it sits inside the Events <li>, so only the link itself is hidden
  const box = (a) => (a.parentElement && a.parentElement.tagName === "LI" ? a.parentElement : a);
  const hide = () => { for (const a of links()) box(a).style.display = "none"; }; // inline style: menu CSS sets display on links, which beats [hidden]
  const show = () => { for (const a of links()) box(a).style.display = ""; };
  let known = null; try { known = sessionStorage.getItem("norx-clubs"); } catch {}
  if (known === "0") return hide();
  if (known === "1") return;
  hide();
  fetch("/api/events/clubs", { headers: { Accept: "application/json" } }).then((r) => (r.ok ? r.json() : null)).then((j) => {
    if (!j || !Array.isArray(j.clubs)) return show(); // cannot tell: leave the links as the page drew them
    const has = j.clubs.length > 0; try { sessionStorage.setItem("norx-clubs", has ? "1" : "0"); } catch {}
    if (has) show();
  }).catch(show);
})();
