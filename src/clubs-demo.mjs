// [Claude] Preview only (never on norxcraftingmovement.com): /events/clubs/?demo=clubs fills the Run Clubs page with
// sample clubs so แมน can look at the page before real clubs are typed in /admin. Every name says ตัวอย่าง and every
// link goes to example.com; the "logo" is NORX's own mark. On the real site the list comes from /admin only.
const C = (o) => ({ district: "", kinds: [], beginners: false, schedule: [], facebook: "", instagram: "", checkedOn: "", logo: null, next: null, ...o });
export const CLUBS_DEMO = Object.freeze([
  C({ slug: "demo-club-a", name: "คลับตัวอย่าง A", district: "เมืองเชียงราย", kinds: ["road"], beginners: true, checkedOn: "2026-12-28",
    schedule: [{ days: ["mon", "tue", "wed", "thu", "fri"], time: "18:00", place: "สนามกีฬาตัวอย่าง", point: "19.907000, 99.833000" }, { day: "sun", time: "05:30", place: "สวนสาธารณะตัวอย่าง" }],
    facebook: "https://example.com/club-a", instagram: "https://example.com/club-a-ig", logo: "/assets/icons/icon-192.png",
    next: { date: "2027-01-03", title: "Sunday Long Run 12K (ตัวอย่าง)", url: "https://example.com/run" } }),
  C({ slug: "demo-club-b", name: "คลับตัวอย่าง B เทรลชื่อยาวสำหรับดูการตัดบรรทัด", district: "เทิง", kinds: ["trail"], checkedOn: "2026-12-20",
    schedule: [{ days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], time: "06:00", place: "จุดนัดตัวอย่าง", point: "19.917000, 99.795000" }], facebook: "https://example.com/club-b" }),
  C({ slug: "demo-club-c", name: "คลับตัวอย่าง C", district: "แม่สาย", kinds: ["road", "trail", "xc"], instagram: "https://example.com/club-c" }),
]);
// Codex r3: sample data only on a preview link (*.workers.dev) or a test server on this computer, never on
// norxcraftingmovement.com, www., staging. or any other host.
export const wantsClubsDemo = (url) => url.searchParams.get("demo") === "clubs" && (url.hostname.endsWith(".workers.dev") || url.hostname === "localhost" || url.hostname === "127.0.0.1");
