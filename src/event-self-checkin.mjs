// QR self check-in at the event table: /events/move-kids-2026/checkin/ posts here.
// The page is open to anyone who scans the QR, and many participants are children, so it never shows the list.
// A person types the phone number they signed up with; only the sign-ups on that number come back, as nickname and the
// first letter of the name (no full names, ages or contacts), and they tick themselves in. The tick goes into the same
// move_kids_checkins record the staff desk uses, marked checked_in_via='self', so the desk sees it and counts it.
// Open only on the event day, when EVENTS_SELF_CHECKIN_DATE (YYYY-MM-DD, Bangkok) is today, on the real site
// (or in local test mode). Every request is rate-limited per IP, like registration.
export const selfCheckinRoute = "/api/events/move-kids-2026/self-checkin";
const MK = /^MK-[A-F0-9]{12}$/;
const MAX_MATCHES = 8;
const reply = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

// Thai numbers: "+66 81-234-5678", "66812345678" and "0812345678" are the same number.
export function phoneKey(value) {
  let d = String(value ?? "").replace(/\D/g, "");
  if (d.startsWith("66") && d.length === 11) d = "0" + d.slice(2);
  return d.length >= 9 && d.length <= 15 ? d : "";
}
export const bangkokDate = (now = Date.now()) => new Date(now + 7 * 3600e3).toISOString().slice(0, 10);

function isOpen(env, url, now) {
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && env.EVENTS_TEST_MODE === "1";
  if (local) return true;
  return url.origin === "https://norxcraftingmovement.com" && /^\d{4}-\d\d-\d\d$/.test(env.EVENTS_SELF_CHECKIN_DATE ?? "") && env.EVENTS_SELF_CHECKIN_DATE === bangkokDate(now);
}

async function matches(db, key) {
  const { results } = await db.prepare(
    "SELECT r.reference AS ref, r.full_name AS name, r.nickname AS nick, r.phone AS phone, c.checked_in_at AS at FROM move_kids_roster r LEFT JOIN move_kids_checkins c ON c.reference=r.reference ORDER BY r.created_at ASC, r.reference ASC LIMIT 2000",
  ).all();
  return results.filter((r) => phoneKey(r.phone) === key);
}
const show = (r) => ({ ref: r.ref, nick: String(r.nick || "").slice(0, 60), initial: Array.from(String(r.name || "").trim())[0] || "", at: r.at ?? null });

export async function selfCheckinFetch(request, env, now = Date.now()) {
  const url = new URL(request.url);
  if (url.pathname !== selfCheckinRoute) return null;
  const open = isOpen(env, url, now);
  if (request.method === "GET") return reply({ open });
  if (request.method !== "POST") return reply({ error: "METHOD" }, 405);
  if (request.headers.get("Origin") !== url.origin) return reply({ error: "ORIGIN" }, 403);
  if (!open) return reply({ open: false, error: "CLOSED" }, 403);
  if (!env.EVENTS_DB || !env.REGISTRATION_LIMITER) return reply({ error: "UNAVAILABLE" }, 503);
  try {
    const ip = request.headers.get("CF-Connecting-IP");
    if (!ip) return reply({ error: "UNAVAILABLE" }, 503);
    if (!(await env.REGISTRATION_LIMITER.limit({ key: "self-checkin:" + ip })).success) return reply({ error: "RATE_LIMIT" }, 429);
    if (request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json") return reply({ error: "INVALID" }, 400);
    const text = await request.text();
    if (text.length > 600) return reply({ error: "INVALID" }, 400);
    let body; try { body = JSON.parse(text); } catch { return reply({ error: "INVALID" }, 400); }
    const keys = body && typeof body === "object" && !Array.isArray(body) ? Object.keys(body).sort().join() : "";
    const key = phoneKey(typeof body?.phone === "string" && body.phone.length <= 25 ? body.phone : "");
    if (!key || (keys !== "phone" && keys !== "phone,refs")) return reply({ error: "INVALID" }, 400);
    const found = await matches(env.EVENTS_DB, key);
    if (found.length > MAX_MATCHES) return reply({ ok: true, people: [], tooMany: true });
    if (keys === "phone") return reply({ ok: true, people: found.map(show) });
    // Tick in: only people on this phone number, nobody else, even if other references are sent.
    if (!Array.isArray(body.refs) || !body.refs.length || body.refs.length > MAX_MATCHES || !body.refs.every((r) => typeof r === "string" && MK.test(r))) return reply({ error: "INVALID" }, 400);
    const mine = new Set(found.map((r) => r.ref));
    if (!body.refs.every((r) => mine.has(r))) return reply({ error: "NOT_FOUND" }, 404);
    for (const ref of new Set(body.refs)) {
      try {
        await env.EVENTS_DB.prepare("INSERT INTO move_kids_checkins (reference,checked_in_at,checked_in_via,updated_at) VALUES (?1,CURRENT_TIMESTAMP,'self',CURRENT_TIMESTAMP) ON CONFLICT(reference) DO UPDATE SET checked_in_via=CASE WHEN move_kids_checkins.checked_in_at IS NULL THEN 'self' ELSE move_kids_checkins.checked_in_via END, checked_in_at=COALESCE(move_kids_checkins.checked_in_at,CURRENT_TIMESTAMP), updated_at=CURRENT_TIMESTAMP").bind(ref).run();
      } catch {
        // before migration 0005 the record has no "via" column: the arrival is still saved
        await env.EVENTS_DB.prepare("INSERT INTO move_kids_checkins (reference,checked_in_at,updated_at) VALUES (?1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP) ON CONFLICT(reference) DO UPDATE SET checked_in_at=COALESCE(move_kids_checkins.checked_in_at,CURRENT_TIMESTAMP), updated_at=CURRENT_TIMESTAMP").bind(ref).run();
      }
    }
    return reply({ ok: true, people: (await matches(env.EVENTS_DB, key)).map(show) });
  } catch {
    return reply({ error: "UNAVAILABLE" }, 503);
  }
}
