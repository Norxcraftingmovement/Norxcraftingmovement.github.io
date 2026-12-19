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
//   gid      Google Maps place ID (starts ChIJ), optional. Google's terms allow keeping place IDs; the meetup page's
//            "รีวิว" button opens that exact place with it, so a same-name place elsewhere can never open instead
//   phone    only a number the place publishes itself, else leave out
//   sources  public pages that show the place (https); 2 or more counts as popular
//   status   "open" | "unsure" | "closed" | "hidden"  (only "open" shows on meetup pages)
//   why      why it counts as open and popular, in a few words
//   norx     true when NORX recommends it; norxNote = the short reason shown on the page
//   checked  date of the last check, YYYY-MM-DD
//
// Changes go through a pull request, and reach the site only after แมน types "ขึ้นเว็บ".
// The twice-monthly recheck proposes changes for him to approve; it never edits this file by itself.
export const PLACES = [
  // Doi Pang Khon (Running Together 20 Dec 2026): แมน sent these from Google Maps around the meet point
  // ("มีแค่นี้แหละ ถ้าไม่เจอก็เอาแค่นั้น", 19 Dec 2026). Points copied from each place's Google Maps page.
  {
    id: "pangkhon-original-coffee",
    gid: "ChIJAZQnpe0Z1zARjbyCN7tU4Qg",
    kind: "cafe",
    name: "ร้านกาแฟปางขอนต้นตำหรับ",
    point: "19.899475, 99.621015",
    district: "เมืองเชียงราย",
    area: "บ้านปางขอน ต.ห้วยชมภู",
    sources: ["https://www.google.com/maps/place/%E0%B8%A3%E0%B9%89%E0%B8%B2%E0%B8%99%E0%B8%81%E0%B8%B2%E0%B9%81%E0%B8%9F%E0%B8%9B%E0%B8%B2%E0%B8%87%E0%B8%82%E0%B8%AD%E0%B8%99%E0%B8%95%E0%B9%89%E0%B8%99%E0%B8%95%E0%B8%B3%E0%B8%AB%E0%B8%A3%E0%B8%B1%E0%B8%9A/data=!4m7!3m6!1s0x30d719eda5279401:0x8e154bb3782bc8d!8m2!3d19.8994751!4d99.6210147!16s%2Fg%2F11g65gpfv3!19sChIJAZQnpe0Z1zARjbyCN7tU4Qg"],
    status: "open",
    why: "แมนเลือกจากแผนที่ ร้านกาแฟในหมู่บ้าน คนรีวิวเยอะ แผนที่บอกว่าเปิดอยู่",
    checked: "2026-12-19",
  },
  {
    id: "pangkhon-coffee",
    gid: "ChIJHT9jsDgZ1zAR6Z9KKGHAsQA",
    kind: "cafe",
    name: "หจก. ปางขอน คอฟฟี่",
    point: "19.900196, 99.618532",
    district: "เมืองเชียงราย",
    area: "บ้านปางขอน ต.ห้วยชมภู",
    sources: ["https://www.google.com/maps/place/%E0%B8%AB%E0%B8%88%E0%B8%81.+%E0%B8%9B%E0%B8%B2%E0%B8%87%E0%B8%82%E0%B8%AD%E0%B8%99+%E0%B8%84%E0%B8%AD%E0%B8%9F%E0%B8%9F%E0%B8%B5%E0%B9%88/data=!4m7!3m6!1s0x30d71938b0633f1d:0xb1c061284a9fe9!8m2!3d19.9001959!4d99.6185318!16s%2Fg%2F11h898vj0m!19sChIJHT9jsDgZ1zAR6Z9KKGHAsQA"],
    status: "open",
    why: "แมนเลือกจากแผนที่ ร้านกาแฟในหมู่บ้าน แผนที่บอกว่าเปิดอยู่",
    checked: "2026-12-19",
  },
  {
    id: "mayoe-coffee-farm",
    gid: "ChIJj9RqFcYZ1zAR8HOKM_CV-_4",
    kind: "stay",
    name: "ไร่กาแฟมาเยอะ",
    point: "19.895688, 99.616812",
    district: "เมืองเชียงราย",
    area: "บ้านปางขอน ต.ห้วยชมภู",
    sources: ["https://www.google.com/maps/search/?api=1&query=%E0%B9%84%E0%B8%A3%E0%B9%88%E0%B8%81%E0%B8%B2%E0%B9%81%E0%B8%9F%E0%B8%A1%E0%B8%B2%E0%B9%80%E0%B8%A2%E0%B8%AD%E0%B8%B0"],
    status: "open",
    why: "แมนเลือกจากแผนที่ ที่พักในไร่กาแฟ ใกล้จุดนัด รีวิวล่าสุดเก่าราว 3 ปี ควรโทรถามก่อน",
    checked: "2026-12-19",
  },
  {
    id: "ma-family-coffee-farm",
    gid: "ChIJ_9ZuKoQZ1zARWpgL7FiCpBI",
    kind: "stay",
    name: "ไร่กาแฟครอบครัวมะ",
    point: "19.900812, 99.619812",
    district: "เมืองเชียงราย",
    area: "บ้านปางขอน ต.ห้วยชมภู",
    sources: [
      "https://ma-family-coffee-farm-airkaaaefkhr-bkhrawma.hotelrunner.com/",
      "https://readthecloud.co/ma-family-coffee-farm",
    ],
    status: "open",
    why: "แมนถามถึง ฟาร์มสเตย์และคาเฟ่ในไร่ เปิดจองห้องบนเว็บจองที่พักอยู่ (เช็ก 19 ธ.ค. 2026) คนรีวิวเยอะ",
    checked: "2026-12-19",
  },
  {
    id: "huai-chomphu-campground",
    gid: "ChIJO4OyYgAZ1zARJmTVicywXg4",
    kind: "stay",
    name: "ลานกางเต้นท์ ต.ห้วยชมภู",
    point: "19.896638, 99.620828",
    district: "เมืองเชียงราย",
    area: "บ้านปางขอน ต.ห้วยชมภู",
    sources: ["https://maps.app.goo.gl/i5VZ4Cfwgu5yfUKC7"],
    status: "open",
    why: "แมนถามถึง ลานกางเต็นท์ข้างโรงเรียนจีนปางขอนเก่า ตรงจุดนัดพอดี มีรีวิวใหม่ ธ.ค. 2026",
    checked: "2026-12-19",
  },
  {
    id: "akha-pangkhon-coffee-homestay",
    gid: "ChIJC9Ufn2IZ1zARkfGv5ZgSXvE",
    kind: "stay",
    name: "อาข่า ปางขอน กาแฟ & โฮมสเตย์",
    point: "19.898064, 99.615144",
    district: "เมืองเชียงราย",
    area: "บ้านปางขอน ต.ห้วยชมภู",
    sources: ["https://www.google.com/maps/place/%E0%B8%AD%E0%B8%B2%E0%B8%82%E0%B9%88%E0%B8%B2+%E0%B8%9B%E0%B8%B2%E0%B8%87%E0%B8%82%E0%B8%AD%E0%B8%99+%E0%B8%81%E0%B8%B2%E0%B9%81%E0%B8%9F+%26+%E0%B9%82%E0%B8%AE%E0%B8%A1%E0%B8%AA%E0%B9%80%E0%B8%95%E0%B8%A2%E0%B9%8C/data=!4m7!3m6!1s0x30d719629f1fd50b:0xf15e1298e5aff191!8m2!3d19.8980639!4d99.6151438!16s%2Fg%2F11fphbxr4v!19sChIJC9Ufn2IZ1zARkfGv5ZgSXvE"],
    status: "open",
    why: "โฮมสเตย์และร้านกาแฟในหมู่บ้าน ห่างจุดนัดราว 0.6 กม. ยังไม่ได้เช็กว่าเปิดล่าสุด ควรโทรถามก่อน",
    checked: "2026-12-19",
  },
];
