// [Claude] 25 Dec 2026: shared names for the stats pages (page paths, sources, link tags).
export const SITE = "https://norxcraftingmovement.com";
export const PAGE = { "/": "หน้าแรก", "/events/": "นัดวิ่ง", "/community/": "Community", "/story/": "Our Story", "/events/move-kids-2026/": "MOVE KIDS (หน้าสมัคร)",
  "/home-terrain/": "เสื้อ Home Terrain", "/woven-stride/": "เสื้อ Woven Stride", "/cart/": "ตะกร้า", "/help/": "ช่วยเหลือ", "/pay/": "ชำระเงิน" };
// Facebook and Instagram come under several host names: add them up under one name each.
export const REF = { "": "ไม่ทราบที่มา", "facebook.com": "Facebook", "l.facebook.com": "Facebook", "m.facebook.com": "Facebook", "www.facebook.com": "Facebook", "lm.facebook.com": "Facebook", "web.facebook.com": "Facebook", "mbasic.facebook.com": "Facebook", "messenger.com": "Messenger", "www.messenger.com": "Messenger",
  "www.google.com": "Google", "google.com": "Google", "www.google.co.th": "Google", "instagram.com": "Instagram", "l.instagram.com": "Instagram", "www.instagram.com": "Instagram", "m.instagram.com": "Instagram", "line.me": "LINE", "liff.line.me": "LINE", "t.co": "X", "x.com": "X" };
const CH = { "fb-group": "โพสต์ใน Group", "fb-page": "โพสต์บนเพจ", chat: "ห้องแชท", line: "LINE", ig: "Instagram", poster: "ป้าย/QR", facebook: "Facebook (ลิงก์ไม่ได้ติดป้าย)" };
/** "fb-group-1225" -> "โพสต์ใน Group 25/12"; unknown tags stay as typed. "" is a sign-up with no tag. */
export function tagName(tag) {
  if (!tag) return "ไม่ได้มาจากลิงก์ติดป้าย";
  const m = /^(fb-group|fb-page|chat|line|ig|poster)(?:-(\d{2})(\d{2}))?$/.exec(tag);
  if (m) return CH[m[1]] + (m[2] ? " " + +m[3] + "/" + +m[2] : "");
  return CH[tag] ?? tag;
}
