// [Claude] 30 Dec 2026. Run Clubs directory, public side (/events/clubs/, mockups approved by แมน 30 Dec 16:22).
// Reads table run_clubs (admin migration 0013), filled by the owner in /admin. Only clubs ticked "แสดงคลับนี้บนเว็บ".
// A logo is offered only while the owner's tick says the club allowed NORX to use it.
import * as cat from "./event-catalog.mjs";

const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, "");
const SLUG = /^[a-z0-9][a-z0-9-]{1,59}$/;
export const CLUBS_MAX = 200;

/** The clubs on the website, with each one's next club run (a published Community Run whose club name matches). */
export async function publicClubs(db, now = Date.now()) {
  const { results } = await db.prepare("SELECT slug,name,data,logo_key FROM run_clubs WHERE visible=1 ORDER BY sort_name LIMIT ?1").bind(CLUBS_MAX).all();
  let runs = [];
  try { runs = (await cat.publicList(db, now)).filter((e) => e.content?.type === "other"); } catch { runs = []; }
  return results.map((r) => {
    let d = {}; try { d = JSON.parse(r.data); } catch { d = {}; }
    const mine = runs.filter((e) => norm(e.content?.organizer || e.organizer) === norm(r.name));
    const next = mine[0];
    return {
      slug: r.slug, name: r.name, district: d.district || "", kinds: Array.isArray(d.kinds) ? d.kinds : [], beginners: d.beginners === true,
      schedule: Array.isArray(d.schedule) ? d.schedule.map((x) => ({ day: x.day, time: x.time || "", place: x.place || "" })) : [],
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
