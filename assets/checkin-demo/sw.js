// Offline copy of the check-in desk, served at /assets/checkin-demo/sw.js (scope /assets/checkin-demo/).
// It does nothing until staff press "เตรียมใช้ออฟไลน์" on the page, which makes the cache below and fills it with the
// page and its files. Names never go in here: the page keeps the list of its own meetup in the phone's storage.
// Page and files: ask the network first, so a new version, or the sign-in page when the login has run out, still
// comes through while there is signal. If the network fails or is slower than WAIT_MS, the saved copy is used, and
// the network answer (when it comes) refreshes the saved copy. The API (/api/...) is never touched here.
const CACHE = "norx-checkin-offline-v1";
const WAIT_MS = 4000;
const SCOPE = "/assets/checkin-demo/";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE) || url.pathname === SCOPE + "sw.js") return;
  e.respondWith(answer(req));
});

// A copy worth keeping: a normal answer from this site, not a sign-in page reached by a redirect.
const keepable = (r) => r && r.ok && r.type === "basic" && !r.redirected;

async function saved(req) {
  const c = await caches.open(CACHE);
  return (await c.match(req)) || (req.mode === "navigate" ? await c.match(SCOPE, { ignoreSearch: true }) : await c.match(req, { ignoreSearch: true }));
}

async function answer(req) {
  if (!(await caches.has(CACHE))) return fetch(req); // not prepared on this phone: behave as if this file did not exist
  const net = fetch(req).then(async (r) => {
    if (keepable(r)) { try { await (await caches.open(CACHE)).put(req, r.clone()); } catch {} }
    return r;
  });
  let timer;
  const slow = new Promise((resolve) => { timer = setTimeout(resolve, WAIT_MS); });
  try {
    const first = await Promise.race([net.then((r) => ({ r })), slow.then(() => ({ late: true }))]);
    if (!first.late) return first.r;
    const copy = await saved(req);
    if (copy) { net.catch(() => {}); return copy; }
    return await net;
  } catch {
    const copy = await saved(req);
    if (copy) return copy;
    return Response.error();
  } finally { clearTimeout(timer); }
}
