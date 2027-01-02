// [Claude] 2 Jan 2027: turn แมน's watch GPX into the two files the Routes page uses.
//   node scripts/routes/add-route.mjs <export.gpx> <slug> "<ชื่อเส้นทาง>"
// Writes assets/routes/<slug>.gpx (clean copy: points and heights only, no time, heart rate or device)
// and assets/routes/<slug>.json (distance, climb, start point, the drawn line and height graph).
// The original export stays on his machine or in the chat; never commit it.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { measure, cleanGpx } from "../../src/gpx-route.mjs";

const [input, slug, name] = process.argv.slice(2);
if (!input || !/^[a-z0-9-]{2,40}$/.test(slug || "") || !name) {
  console.error('ใช้แบบนี้: node scripts/routes/add-route.mjs <ไฟล์.gpx> <slug a-z 0-9 -> "<ชื่อเส้นทาง>"');
  process.exit(1);
}
const text = readFileSync(input, "utf8");
const out = new URL("../../assets/routes/", import.meta.url);
mkdirSync(out, { recursive: true });
const m = measure(text);
writeFileSync(new URL(slug + ".gpx", out), cleanGpx(text, name));
writeFileSync(new URL(slug + ".json", out), JSON.stringify({ slug, name, ...m }, null, 0) + "\n");
console.log(slug + ": " + m.distanceKm + " กม., ขึ้นสะสม " + (m.climbM ?? "ไม่มีข้อมูลความสูง") + " ม., " + m.points + " จุด");
