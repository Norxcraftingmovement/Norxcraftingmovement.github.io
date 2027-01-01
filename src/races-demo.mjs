// [Claude] Preview only (never on norxcraftingmovement.com): /events/races/?demo=races fills the Race Calendar with
// sample races so แมน can look at the page before real races are shown from /admin. Every name says ตัวอย่าง, links go to
// example.com, and the "posters" are NORX's own photos. On the real site the list comes from /admin only.
const R = (o) => ({ organizer: "", raceType: "road", endDate: "", startTime: "", distanceBasis: "exact", place: "", area: "", province: "เชียงราย",
  registrationStatus: "unknown", registrationDeadline: "", priceNote: "", eventStatus: "scheduled", previousDate: "", poster: null, posterCredit: "",
  source: "official-registration", checkedAt: "2026-12-30", ...o });
export const RACES_DEMO = Object.freeze([
  R({ slug: "demo-race-1", title: "งานถนนตัวอย่าง (มีโปสเตอร์แนวตั้ง)", date: "2027-01-17", startTime: "05:00", distances: [21.1, 10.5, 5.5], area: "อ.เมืองเชียงราย",
    registrationUrl: "https://example.com/", registrationStatus: "closed", poster: "/assets/editorial/move-kids-route-959.jpg", posterCredit: "ตัวอย่าง (รูปของ NORX)" }),
  R({ slug: "demo-race-2", title: "มาราธอนตัวอย่าง (ไม่มีโปสเตอร์)", date: "2027-01-31", distances: [42.195, 21.1, 10, 5], place: "สถานที่ตัวอย่าง", area: "อ.เมืองเชียงราย",
    registrationUrl: "https://example.com/", source: "organizer-page" }),
  R({ slug: "demo-race-3", title: "งานกลางคืนตัวอย่าง (โปสเตอร์จัตุรัส)", date: "2027-02-13", startTime: "17:30", distances: [10, 5], area: "อ.เมืองเชียงราย",
    registrationUrl: "https://example.com/", registrationStatus: "open", registrationDeadline: "2027-02-01", priceNote: "450 บาท",
    poster: "/assets/editorial/story-people-640.jpg", posterCredit: "ตัวอย่าง (รูปของ NORX)" }),
  R({ slug: "demo-race-4", title: "เทรลตัวอย่างที่เลื่อนวัน", raceType: "trail", date: "2027-02-21", previousDate: "2027-02-14", eventStatus: "postponed",
    distances: [50, 25, 12], place: "ดอยตัวอย่าง", area: "อ.เทิง", registrationUrl: "https://example.com/" }),
  R({ slug: "demo-race-5", title: "งานถนนตัวอย่างที่ยกเลิก", date: "2027-02-28", eventStatus: "cancelled", distances: [21], registrationUrl: "https://example.com/", sourceUrl: "https://example.com/" }),
  R({ slug: "demo-race-6", title: "เทรลสองวันตัวอย่าง", raceType: "trail", date: "2027-03-06", endDate: "2027-03-07", distances: [100, 70], registrationUrl: "https://example.com/" }),
]);
/** True on a preview (workers.dev / localhost) asked for the sample; never on the real site. */
// Codex r3: sample data only on a preview link (*.workers.dev) or a test server on this computer, never on
// norxcraftingmovement.com, www., staging. or any other host.
export const wantsRacesDemo = (url) => url.searchParams.get("demo") === "races" && (url.hostname.endsWith(".workers.dev") || url.hostname === "localhost" || url.hostname === "127.0.0.1");
