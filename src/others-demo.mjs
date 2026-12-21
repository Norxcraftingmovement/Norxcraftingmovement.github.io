// [Claude] Preview only (never on norxcraftingmovement.com): /events/?demo=others shows one sample run by another
// group, so แมน can look at the #others section before the admin form exists. Facts are from the poster he sent
// on 19 Dec 2026; the link is NOT the organiser's real post yet (marked on the card).
export const OTHERS_DEMO = Object.freeze({
  slug: "demo-doitung-5k", url: "https://www.facebook.com/search/top?q=Good2Runn", poster: null, cover: null,
  startsAt: "2027-01-10T06:30:00+07:00", showUntil: "2027-01-10T23:59:59+07:00",
  registration: { open: false, full: false, closesAt: "2027-01-10T06:30:00+07:00", spotsLeft: null, signedUp: 0 },
  content: { type: "other", title: "DOITUNG 5K MORNING RUN", organizer: "Good2Runn", sourceUrl: "https://www.facebook.com/search/top?q=Good2Runn",
    organizerUrl: "", kind: "", date: "2027-01-10", startTime: "06:30", endTime: "08:15", distanceKm: 5,
    place: "สวนแม่ฟ้าหลวง ดอยตุง", area: "", joinHow: "ลงทะเบียนผ่าน QR ในโปสเตอร์ของผู้จัด รับ 30 คน", fee: null,
    note: "ตัวอย่างบนเว็บทดลองเท่านั้น ปุ่มด้านล่างยังเปิดหน้าค้นหา ไม่ใช่โพสต์จริงของผู้จัด", checked: "2026-12-21" },
});
/** True on a preview (workers.dev / localhost) asked for the sample; never on the real site. */
export const wantsOthersDemo = (url) => url.searchParams.get("demo") === "others" && url.origin !== "https://norxcraftingmovement.com";
