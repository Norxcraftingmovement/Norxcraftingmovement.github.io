// [Claude] 1 Jan 2027 (แมน "เพิ่มจำนวนด้วย"). Counts beside the Journal tabs (รอตรวจ / ไอเดียบทความ / บทความบนเว็บ) and the
// links on รอตรวจ, so every Journal page shows how much there is. Read only. A count that is 0 or could not be read shows
// nothing, so no tab ever reads "0" (แมน "ทำไมมีศูนย์"). A page that already holds a list passes its own number.
const SRC = {
  inbox: ["/api/admin/event-manager/inbox", (d) => (d.items || []).filter((x) => x.type === "article").length],
  ideas: ["/api/admin/journal/ideas", (d) => (d.ideas || []).length],
  live: ["/api/admin/journal", (d) => (d.articles || []).filter((x) => x.status === "published").length],
};
const counts = {};
function paint(key) {
  const n = counts[key];
  for (const s of document.querySelectorAll(`[data-jcount="${key}"]`)) { s.hidden = !n; s.textContent = n ? String(n) : ""; }
}
export function setJournalCount(key, n) { counts[key] = n; paint(key); }
export async function loadJournalCounts(keys = Object.keys(SRC)) {
  await Promise.all(keys.filter((k) => document.querySelector(`[data-jcount="${k}"]`)).map(async (k) => {
    try { const r = await fetch(SRC[k][0], { credentials: "same-origin" }); if (r.ok) setJournalCount(k, SRC[k][1](await r.json())); }
    catch { /* the tabs work without their numbers */ }
  }));
}
