// [Claude] 1 Jan 2027 (แมน "ทำไมมีศูนย์"). With nothing waiting, no count anywhere on the Journal pages shows 0 or stays as an empty box.
// Run tests/ui/inbox-serve.mjs (empty) first; needs a Chromium. Not part of node --test.
import chromiumPkg from "/home/user/tools/node_modules/@sparticuz/chromium/build/index.js";
import { chromium } from "/home/user/tools/node_modules/playwright-core/index.mjs";
const [port] = process.argv.slice(2); const b = await chromium.launch({ executablePath: await chromiumPkg.executablePath(), args: chromiumPkg.args });
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL " + m); } };
for (const [w, h] of [[1280, 900], [390, 844], [320, 640]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  for (const path of ["/admin/inbox/", "/admin/inbox/articles/", "/admin/inbox/ideas/"]) {
    await p.goto("http://127.0.0.1:" + port + path); await p.waitForTimeout(1500);
    const vis = await p.evaluate(() => [...document.querySelectorAll("[data-inbox-count], [data-jcount]")].filter((e) => e.offsetParent && getComputedStyle(e).display !== "none").map((e) => e.textContent));
    ok(!vis.includes("0") && !vis.includes(""), w + path + " visible counts " + JSON.stringify(vis));
  }
  await p.close();
}
await b.close(); console.log(fails ? "fails " + fails : "ALL OK");
