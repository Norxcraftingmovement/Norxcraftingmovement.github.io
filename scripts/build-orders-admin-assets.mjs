// Bundles admin-ui/ (HTML, JS, CSS, Sarabun fonts, official logo) into one importable module so the
// admin Worker can serve them without Static Assets (which would drop Cloudflare Access identity).
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, extname } from "node:path";
import { websiteHomeSource, websiteHomeAssetModule } from "./website-home-source.mjs";
import { productThemeSources } from "./product-theme-sources.mjs";
import { productPublicationAssetModule } from "./product-publication-source.mjs";
const root = fileURLToPath(new URL("../admin-ui/", import.meta.url));
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".woff2": "font/woff2", ".png": "image/png", ".txt": "text/plain; charset=utf-8" };
// One menu for every admin page (server-rendered into the HTML, no JS needed). Content is intentionally absent until built.
// Layout approved by แมน 12 Dec 2026: overview on top, two groups, settings as a direct link.
// 18 Dec 2026 (แมน): the old homepage editor (/admin/website/) is out of the menu until it matches the live site; the page itself stays.
// Entry: [page file or null, href, label, group heading shown before it ("-" = separator line)].
export const MENU = [["overview.html", "/admin/", "ภาพรวม"], ["inbox.html", "/admin/inbox/", "รอตรวจ"],
  ["orders.html", "/admin/orders/", "ออเดอร์", "เสื้อ"], ["production.html", "/admin/production/", "รับของ"], ["packing.html", "/admin/packing/", "แพ็ก"],
  ["shipping.html", "/admin/shipping/", "ส่งพัสดุ"], ["pickup.html", "/admin/pickup/", "นัดรับ"], ["products.html", "/admin/products/", "สินค้า"],
  ["event-manager.html", "/admin/event-manager/", "นัดวิ่ง", "นัดวิ่งและเว็บ"], ["journal-articles.html", "/admin/inbox/articles/", "บทความ"], [null, "/admin/checkin/", "เช็กอิน"], ["places.html", "/admin/places/", "ที่กินที่พัก"], ["stats.html", "/admin/stats/", "สถิติเข้าเว็บ"],
  ["settings.html", "/admin/settings/", "ตั้งค่า", "-"]];
// 25 Dec 2026 (แมน เลือกแบบ 2): one word per thing everywhere (นัดวิ่ง, ที่กินที่พัก, ส่งพัสดุ, สินค้า), and นัดรับ is in the menu.
// Phone bottom bar: the five daily shirt-work pages, same words as the menu.
// The last tab "ส่งของ" covers both ways out: parcels (shipping) and hand-over (pickup); both pages show it as current.
export const DAILY = ["overview.html", "orders.html", "production.html", "packing.html", "shipping.html"];
const SHIP_TAB = ["shipping.html", "pickup.html"];
// Batch 4 (แมน 23 Dec 2026): on the meetup pages the bottom bar holds meetup work instead of shirt work.
// 1 Jan 2027 (แมน "แยก ควรแยก"): บทความ (articles on the website) is its own page; the ideas page counts as part of it.
// 30 Dec 2026 (แมน "ผ่าน" the inbox mockup): รอตรวจ sits under ภาพรวม and shows how many items wait.
export const EVENT_PAGES = ["inbox.html", "journal-ideas.html", "journal-articles.html", "event-manager.html", "clubs.html", "routes.html", "places.html", "place-add.html", "stats.html", "stats-run.html", "stats-link.html"];
export const EVENT_DAILY = [["overview.html", "/admin/", "ภาพรวม"], ["inbox.html", "/admin/inbox/", "รอตรวจ"], ["event-manager.html", "/admin/event-manager/", "นัดวิ่ง"], [null, "/admin/checkin/", "เช็กอิน"], ["places.html", "/admin/places/", "ที่กินที่พัก"]];
const isCurrent = (f, page) => f === page || (page === "journal-ideas.html" && f === "journal-articles.html") || ((page === "clubs.html" || page === "routes.html") && f === "event-manager.html") || (page === "product-content.html" && f === "products.html") || (page === "place-add.html" && f === "places.html") || ((page === "stats-run.html" || page === "stats-link.html") && f === "stats.html");
const COUNT = '<span class="nav-count" data-inbox-count hidden></span>';
const nav = (page) => {
  const links = MENU.map(([f, href, label, group]) => (group === "-" ? '<hr class="nav-sep">' : group ? '<p class="nav-group">' + group + "</p>" : "") + `<a href="${href}"${isCurrent(f, page) ? ' aria-current="page"' : ""}>${label}${f === "inbox.html" ? COUNT : ""}</a>`).join("");
  const label = MENU.find(([f]) => isCurrent(f, page))?.[2] || "เมนู";
  const ev = EVENT_PAGES.includes(page), items = ev ? EVENT_DAILY : MENU.filter(([f]) => DAILY.includes(f)).map((m) => m[0] === "shipping.html" ? [m[0], m[1], "ส่งของ"] : m);
  const here = (f) => isCurrent(f, page) || (f === "shipping.html" && SHIP_TAB.includes(page));
  const daily = '<nav class="daily-nav' + (ev ? ' ev' : '') + '" aria-label="' + (ev ? 'งานนัดบนมือถือ' : 'งานเสื้อบนมือถือ') + '">' + items.map(([f, href, label]) => '<a href="' + href + '"' + (here(f) ? ' aria-current="page"' : '') + '>' + label + (f === "inbox.html" ? COUNT : '') + '</a>').join('') + '</nav>';
  return '<header class="admin-shell"><a class="admin-brand" href="/admin/">NORX<span>ADMIN CONSOLE</span></a><nav class="main desktop-nav" aria-label="เมนูหลัก">' + links + '</nav><details class="mobile-nav"><summary><b>เมนู</b><span aria-label="หน้าปัจจุบัน">' + label + '</span></summary><nav class="main" aria-label="เมนูหลักบนมือถือ">' + links + '</nav></details></header>' + daily + (page === "inbox.html" ? '' : '<script type="module" src="/admin/assets/inbox-count.mjs"></script>');
};
export function generate() {
  const files = [];
  for (const dir of ["", "fonts"]) for (const f of readdirSync(join(root, dir)).sort()) if (extname(f) in types) files.push([dir ? dir + "/" + f : f, join(root, dir, f)]);
  const assets = {};
  const home=websiteHomeSource();
  assets["website-home-source.json"]={type:"application/json; charset=utf-8",text:JSON.stringify(home)};
  assets["website-home.css"]={type:"text/css; charset=utf-8",text:home.css};
  const { themes, fixtures } = productThemeSources();
  assets["product-content-defaults.json"] = { type: "application/json; charset=utf-8", text: JSON.stringify(fixtures) };
  const extras = readFileSync(join(root, "product-preview.css"), "utf8");
  for (const [id, theme] of Object.entries(themes)) assets["product-theme-" + id + ".css"] = { type: "text/css; charset=utf-8", text: theme.css + "\n" + extras };
  assets["product-template.css"] = assets["product-theme-home-terrain-v1.css"]; // cached clients from the previous release
  assets["product-theme-fixtures.mjs"] = { type: "text/javascript; charset=utf-8", text: "// GENERATED from current product pages; read-only preview fixtures.\nexport const productFixtures = " + JSON.stringify(fixtures) + ";\n" };
  for (const [name, path] of files.sort(([a], [b]) => a.localeCompare(b))) {
    const buf = readFileSync(path), flat = name.replace(/^fonts\//, ""), type = types[extname(name)];
    assets[flat] = type.startsWith("text/") ? { type, text: extname(name) === ".html" ? buf.toString("utf8").replace("<!--NAV-->", nav(flat)).replace("</head>", '<link rel="stylesheet" href="' + (flat === "print.html" ? "/admin/print/assets/" : "/admin/assets/") + 'theme.css"></head>') : buf.toString("utf8") } : { type, base64: buf.toString("base64") };
  }
  return "// GENERATED by scripts/build-orders-admin-assets.mjs from admin-ui/ — do not edit.\nexport const assets = " + JSON.stringify(assets, null, 1) + ";\n";
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { writeFileSync(new URL("../src/generated/orders-admin-assets.mjs", import.meta.url), generate()); writeFileSync(new URL("../src/generated/website-home-assets.mjs", import.meta.url), websiteHomeAssetModule()); writeFileSync(new URL("../src/generated/product-publication-assets.mjs", import.meta.url), productPublicationAssetModule()); console.log("orders admin assets generated"); }
