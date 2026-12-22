// [Claude] TEST ONLY, never merge: preview sample for the Community cards from /admin (round 3, 22 Dec 2026).
// /community/?demo=after (3 photos), ?demo=one (1 photo), ?demo=ten (10 photos). Made-up text; photos are NORX's own
// pictures already on the site, used only to show the layout. Never on norxcraftingmovement.com.
const pic = (name, alt) => ({ url: "/assets/community/" + name + ".jpg", alt, w: 1200, h: 800 });
const P = ["ep2fb-01", "ep2fb-02", "ep2fb-03", "ep2fb-04", "ep2fb-05", "maesalong-01", "maesalong-02", "maesalong-03", "maesalong-04", "maesalong-05"].map((n, i) => pic(n, "รูปตัวอย่าง " + (i + 1)));
const card = (photos) => ({ slug: "demo-after", url: "/events/demo-after/", title: "การ์ดตัวอย่าง ข้อมูลสมมติ 12K", date: "2026-12-20", place: "", area: "เมืองเชียงราย",
  story: "ข้อความตัวอย่างสำหรับดูหน้าตาการ์ด ไม่ใช่เรื่องจริง ตรงนี้คือเรื่องเล่าที่แมนพิมพ์ในหลังบ้านหลังจบนัด\nขึ้นบรรทัดใหม่ได้", tags: ["12K", "Trail", "Group Run"],
  fbUrl: "https://www.facebook.com/profile.php?id=61587303667289", credit: "ช่างภาพตัวอย่าง", photos });
export const AFTER_DEMO = { after: [card(P.slice(0, 3))], one: [card(P.slice(0, 1))], ten: [card(P)] };
export const wantsAfterDemo = (url) => url.origin !== "https://norxcraftingmovement.com" && Object.hasOwn(AFTER_DEMO, url.searchParams.get("demo") || "");
