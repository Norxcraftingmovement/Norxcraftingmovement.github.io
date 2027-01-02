// [Claude] 30 Dec 2026. Run Clubs directory, public side (/events/clubs/, mockups approved by แมน 30 Dec 16:22).
// Reads table run_clubs (admin migration 0013), filled by the owner in /admin. Only clubs ticked "แสดงคลับนี้บนเว็บ".
// A logo is offered only while the owner's tick says the club allowed NORX to use it.
import * as cat from "./event-catalog.mjs";

// Codex r3 P1: "Synthetic Trail" and "SyntheticTrail" are two clubs, so names never decide which runs are a club's.
// A run counts as the club's only when its club page link (the run's organizerUrl, typed by the owner) is the
// same Facebook or Instagram page that the owner saved for the club. No link, no "นัดที่จะถึง".
const FB = new Set(["facebook.com", "www.facebook.com", "m.facebook.com", "web.facebook.com", "fb.com", "www.fb.com"]);
const IG = new Set(["instagram.com", "www.instagram.com"]);
export function pageKey(v) {
  let u; try { u = new URL(String(v || "")); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const h = u.hostname.toLowerCase(), parts = u.pathname.split("/").filter(Boolean).map((x) => x.toLowerCase());
  if (FB.has(h)) {
    if (parts.length === 1 && parts[0] === "profile.php") { const id = u.searchParams.get("id"); return id && /^\d+$/.test(id) ? "fb:id:" + id : null; }
    return parts.length ? "fb:" + parts.join("/") : null;
  }
  if (IG.has(h)) return parts.length === 1 ? "ig:" + parts[0] : null;
  return null;
}
const SLUG = /^[a-z0-9][a-z0-9-]{1,59}$/;
export const CLUBS_MAX = 200;

/** The clubs on the website, with each one's next club run (a published Community Run whose club page link is the club's own page). */
export async function publicClubs(db, now = Date.now()) {
  const { results } = await db.prepare("SELECT slug,name,data,logo_key FROM run_clubs WHERE visible=1 ORDER BY sort_name LIMIT ?1").bind(CLUBS_MAX).all();
  let runs = [];
  try { runs = (await cat.publicList(db, now)).filter((e) => e.content?.type === "other"); } catch { runs = []; }
  const parsed = results.map((r) => { let d = {}; try { d = JSON.parse(r.data); } catch { d = {}; } return { r, d, keys: new Set([pageKey(d.facebook), pageKey(d.instagram)].filter(Boolean)) }; });
  // Codex r4: a page link that two shown clubs share settles nothing, so neither club gets that link's runs.
  const owners = new Map();
  for (const { r, keys } of parsed) for (const k of keys) owners.set(k, (owners.get(k) || 0) + 1);
  return parsed.map(({ r, d, keys }) => {
    const own = new Set([...keys].filter((k) => owners.get(k) === 1));
    const mine = own.size ? runs.filter((e) => own.has(pageKey(e.content?.organizerUrl))) : [];
    const next = mine[0];
    return {
      slug: r.slug, name: r.name, district: d.district || "", kinds: Array.isArray(d.kinds) ? d.kinds : [], beginners: d.beginners === true,
      // 2 Jan 2027: a row holds several days (days); rows saved before that hold one (day). point = the meet point's pin.
      schedule: Array.isArray(d.schedule) ? d.schedule.filter((x) => x && typeof x === "object").map((x) => ({ days: Array.isArray(x.days) ? x.days : x.day ? [x.day] : [],
        time: x.time || "", place: x.place || "", point: typeof x.point === "string" ? x.point : "" })) : [],
      facebook: d.facebook || "", instagram: d.instagram || "", checkedOn: d.checkedOn || "",
      logo: r.logo_key && d.logoOk === true ? "/media/events/clubs/" + r.slug + "/logo" : null,
      next: next ? { date: next.content?.date || "", title: next.content?.title || "", url: "/events/c/" + next.slug + "/" } : null,
    };
  });
}
/** The logo file key, only for a club on the website whose logo the owner marked as allowed. */
export async function publicLogoKey(db, slug) {
  if (!SLUG.test(slug)) return null;
  const r = await db.prepare("SELECT data,logo_key FROM run_clubs WHERE slug=?1 AND visible=1").bind(slug).first();
  if (!r?.logo_key) return null;
  try { return JSON.parse(r.data).logoOk === true ? r.logo_key : null; } catch { return null; }
}
