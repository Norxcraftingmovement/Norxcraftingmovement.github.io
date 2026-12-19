// NORX place library: food, coffee and places to stay that NORX has checked (แมน: "สร้างตามแบบนี้", 18 Dec 2026).
// Rule "0 บาท": no paid map or AI service. Every place here is checked by hand from public pages,
// never made up. A meetup page shows the open places within 15 km of its meet point.
//
// Each place:
//   id       short unique name, a-z 0-9 and -
//   kind     "stay" | "food" | "cafe"
//   name     the name the place uses itself
//   point    "lat, lng" (decimal degrees)
//   district อำเภอ the place is in, plain name such as "เทิง" (the admin list groups by it; แมน: "เพิ่มกลุ่มตามอำเภอ")
//   area     ตำบล or village inside the district, optional; shown under the name on meetup pages
//   phone    only a number the place publishes itself, else leave out
//   sources  public pages that show the place (https); 2 or more counts as popular
//   status   "open" | "unsure" | "closed" | "hidden"  (only "open" shows on meetup pages)
//   why      why it counts as open and popular, in a few words
//   norx     true when NORX recommends it; norxNote = the short reason shown on the page
//   checked  date of the last check, YYYY-MM-DD
//
// Changes go through a pull request, and reach the site only after แมน types "ขึ้นเว็บ".
// The twice-monthly recheck proposes changes for him to approve; it never edits this file by itself.
export const PLACES = [];
