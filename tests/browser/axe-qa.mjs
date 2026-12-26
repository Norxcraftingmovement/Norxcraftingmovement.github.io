// [Claude] Codex QA round 1 (26 Dec 2026): axe-core on every public page, on the local server (synthetic data).
// axe-core is not a dependency of the site: install it in a separate folder (npm i axe-core@4) and point AXE_DIR at it.
//   PW_DIR=<playwright-core folder> AXE_DIR=<axe-core folder> node tests/browser/axe-qa.mjs <port> [width]
// Prints each WCAG 2 A/AA violation per page with how many elements it hit. Exit 1 if any page has a violation.
import { readFileSync } from "node:fs";
const PW = process.env.PW_DIR || ".", AXE = readFileSync((process.env.AXE_DIR || ".") + "/node_modules/axe-core/axe.min.js", "utf8");
const { chromium: pw } = await import(PW + "/node_modules/playwright-core/index.mjs");
const chromium = process.env.CHROME_PATH ? { executablePath: async () => process.env.CHROME_PATH, args: [] } : (await import(PW + "/node_modules/@sparticuz/chromium/build/index.js")).default;
const port = process.argv[2] || 8787, W = +(process.argv[3] || 390), B = `http://localhost:${port}`;
const b = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
const ITEM = JSON.stringify({ roundId: "R5", items: [{ product: "drop03", fit: "boxy", sleeve: "short", size: "M", qty: 1 }] });
const PAGES = [["/", null], ["/home-terrain/", ITEM], ["/woven-stride/", ITEM], ["/cart/", null], ["/cart/", ITEM], ["/events/", null], ["/community/", null], ["/story/", null], ["/help/", null]];
await fetch(B + "/__fx?set=clubs&orders=open");
let total = 0; const lines = [];
for (const [path, cart] of PAGES) {
  const ctx = await b.newContext({ viewport: { width: W, height: 844 }, isMobile: W < 800, hasTouch: W < 800 });
  await ctx.addInitScript((c) => localStorage.setItem("norx-cart-v2", c || JSON.stringify({ roundId: "R5", items: [] })), cart);
  const p = await ctx.newPage(); await p.goto(B + path, { waitUntil: "load" }); await p.waitForTimeout(1200);
  await p.addScriptTag({ content: AXE });
  const v = await p.evaluate(async () => (await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } })).violations
    .map((x) => ({ id: x.id, impact: x.impact, n: x.nodes.length, eg: x.nodes.slice(0, 2).map((n) => n.target.join(" ") + (n.any[0] && n.any[0].data && n.any[0].data.contrastRatio ? " " + n.any[0].data.contrastRatio + ":1" : "")) })));
  const name = path + (cart ? " (1 shirt)" : path === "/cart/" ? " (empty)" : "");
  const n = v.reduce((a, x) => a + x.n, 0); total += n;
  lines.push(`${n ? "FAIL" : "PASS"} ${name}@${W} ${n} element(s)` + (n ? "\n" + v.map((x) => `     ${x.id} [${x.impact}] ×${x.n}: ${x.eg.join(" | ")}`).join("\n") : ""));
  await ctx.close();
}
await b.close();
console.log(lines.join("\n") + `\n\naxe WCAG 2 A/AA: ${total} element(s) across ${PAGES.length} pages`);
process.exitCode = total ? 1 : 0;
