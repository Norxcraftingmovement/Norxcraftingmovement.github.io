// [Claude] Preview only (never on norxcraftingmovement.com): /events/?demo=others shows one sample run by another
// group, so แมน can look at the #others section before the admin form exists. Facts checked against GOOD 2 RUNN's
// own Facebook post (link from แมน, 21 Dec 2026) and the poster in it. On the real site this comes from /admin.
export const OTHERS_DEMO = Object.freeze({
  slug: "demo-doitung-5k", url: "https://www.facebook.com/share/p/1CbK7AyazX/", poster: null, cover: null,
  startsAt: "2027-01-10T06:30:00+07:00", showUntil: "2027-01-10T23:59:59+07:00",
  registration: { open: false, full: false, closesAt: "2027-01-10T06:30:00+07:00", spotsLeft: null, signedUp: 0 },
  content: { type: "other", title: "DOITUNG 5K MORNING RUN", organizer: "GOOD 2 RUNN", sourceUrl: "https://www.facebook.com/share/p/1CbK7AyazX/",
    organizerUrl: "", kind: "", date: "2027-01-10", startTime: "06:30", endTime: "08:15", distanceKm: 5,
    place: "สวนแม่ฟ้าหลวง ดอยตุง", area: "", joinHow: "สมัครผ่านลิงก์ฟอร์มในโพสต์ รับ 30 คน", fee: 150,
    note: "วิ่งผ่านไร่แมคคาเดเมียของดอยตุง ในงาน Doitung Specialty Coffee and Cocoa Day", checked: "2026-12-21" },
});
/** True on a preview (workers.dev / localhost) asked for the sample; never on the real site. */
export const wantsOthersDemo = (url) => url.searchParams.get("demo") === "others" && url.origin !== "https://norxcraftingmovement.com";
