// [Claude] Codex QA round 1 on 596c41a (26 Dec 2026): one browser check per finding, on the local server (synthetic data).
// Run it against the old and the new checkout to get before/after evidence:
//   PW_DIR=<folder with node_modules/playwright-core> [CHROME_PATH=...] node tests/browser/round2-qa.mjs <port>
const PW = process.env.PW_DIR || ".";
const { chromium: pw } = await import(PW + "/node_modules/playwright-core/index.mjs");
const chromium = process.env.CHROME_PATH ? { executablePath: async () => process.env.CHROME_PATH, args: [] } : (await import(PW + "/node_modules/@sparticuz/chromium/build/index.js")).default;
const port = process.argv[2] || 8787, B = `http://localhost:${port}`;
const b = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
const out = []; const R = (ok, name, info = "") => out.push(`${ok ? "PASS" : "FAIL"} ${name}${info ? " — " + info : ""}`);
const ITEM = JSON.stringify({ roundId: "R5", items: [{ product: "drop03", fit: "boxy", sleeve: "short", size: "M", qty: 1 }] });
const EMPTY = JSON.stringify({ roundId: "R5", items: [] });
async function page(w, path, cart, h = 844) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 800, hasTouch: w < 800 });
  if (cart !== undefined) await ctx.addInitScript((c) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("norx-cart-v2", c); sessionStorage.setItem("seeded", "1"); } }, cart);
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", (e) => p.errs.push(String(e)));
  await p.goto(B + path, { waitUntil: "load" }); await p.waitForTimeout(900); return p;
}
// Text contrast of every visible .btn: its own colour against the first solid background behind it.
const BTN_CONTRAST = () => {
  const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bg = (e) => { for (let n = e; n; n = n.parentElement) { const c = rgb(getComputedStyle(n).backgroundColor); if (c.length >= 3 && (c[3] === undefined || c[3] > 0.9)) return c; } return [255, 255, 255]; };
  return [...document.querySelectorAll(".btn")].filter((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.height > 0 && s.visibility !== "hidden"; })
    .map((e) => { const a = lum(rgb(getComputedStyle(e).color)), c = lum(bg(e)); return { t: e.textContent.trim().slice(0, 24), r: Math.round(((Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05)) * 100) / 100 }; });
};

await fetch(B + "/__fx?set=clubs&orders=open");
// P2-01 every button on the shirt pages and the cart reads at ≥4.5:1 (was 1.17:1 on "+ เลือกรุ่นอื่นเพิ่ม")
for (const [path, cart] of [["/home-terrain/", ITEM], ["/woven-stride/", ITEM], ["/cart/", ITEM]]) {
  const p = await page(390, path, cart);
  const low = (await p.evaluate(BTN_CONTRAST)).filter((x) => x.r < 4.5);
  R(!low.length, `P2-01 ${path}@390 every button ≥4.5:1`, low.map((x) => `"${x.t}" ${x.r}:1`).join(", "));
  const more = await p.evaluate(BTN_CONTRAST).then((l) => l.find((x) => /เลือกรุ่นอื่นเพิ่ม|เลือกเสื้อเพิ่ม/.test(x.t)));
  if (more) R(more.r >= 4.5, `P2-01 ${path}@390 "${more.t}"`, more.r + ":1");
  await p.context().close();
}

// P2-02 round list down on the cart: no checkout steps or form; retry and back; the cart stays; a good retry recovers
for (const [label, cart] of [["empty", EMPTY], ["with a shirt", ITEM]]) for (const w of [320, 390]) {
  await fetch(B + "/__fx?orders=down");
  const p = await page(w, "/cart/", cart);
  const st = await p.evaluate(() => {
    const vis = (s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.height > 0 && c.display !== "none" && c.visibility !== "hidden" && !e.closest("[hidden]"); };
    const btn = [...document.querySelectorAll("#availability button")].find((b) => b.textContent === "ลองอีกครั้ง");
    return { steps: vis("#order .steps"), form: vis("#orderForm"), empty: vis("#cartEmpty"), bar: vis("#mobileBar"), retry: !!btn && vis("#availability button"),
      back: [...document.querySelectorAll("#availability a")].some((a) => a.textContent === "กลับหน้าร้าน" && a.getAttribute("href") === "/#shop"),
      closedWord: /ปิดรับ/.test(document.querySelector("[data-open-badge]").textContent + document.getElementById("availability").textContent),
      cart: JSON.parse(localStorage.getItem("norx-cart-v2") || "null") };
  });
  R(!st.steps && !st.form && !st.bar && !st.empty, `P2-02 /cart/ ${label}@${w} list down: no checkout steps, form, bar or shopping state`, JSON.stringify({ steps: st.steps, form: st.form, bar: st.bar, empty: st.empty }));
  R(st.retry && st.back && !st.closedWord, `P2-02 /cart/ ${label}@${w} list down: retry + back to shop, not called closed`);
  R(JSON.stringify(st.cart) === cart, `P2-02 /cart/ ${label}@${w} saved cart untouched`);
  R(p.errs.length === 0, `P2-02 /cart/ ${label}@${w} no JS errors`, p.errs.join(" | "));
  if (st.retry) {
    const r = await p.evaluate(() => { const e = [...document.querySelectorAll("#availability button")].find((b) => b.textContent === "ลองอีกครั้ง"); const x = e.getBoundingClientRect(); const t = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2); return { tall: x.height, hit: t === e || e.contains(t) }; });
    R(r.hit && r.tall >= 44, `P2-02 /cart/ ${label}@${w} retry tappable`, r.tall + "px");
    await fetch(B + "/__fx?orders=open");
    await p.click("#availability button"); await p.waitForTimeout(900);
    const after = await p.evaluate(() => ({ down: document.body.classList.contains("shop-down"), form: !document.getElementById("order").hidden && getComputedStyle(document.getElementById("orderForm")).display !== "none", empty: !document.getElementById("cartEmpty").hidden }));
    R(!after.down && (cart === ITEM ? after.form : after.empty), `P2-02 /cart/ ${label}@${w} retry after recovery shows the ${cart === ITEM ? "form" : "empty state"}`, JSON.stringify(after));
  }
  await p.context().close();
}
await fetch(B + "/__fx?orders=open");

// P3-01 Tab order on the homepage follows the screen (case B: club runs first)
for (const [fx, want] of [["clubs", "clubs"], ["norx", "next"]]) {
  await fetch(B + "/__fx?set=" + fx);
  const p = await page(390, "/");
  await p.focus('.fh3 .jump a[href="/story/"]'); await p.keyboard.press("Tab");
  const got = await p.evaluate(() => { const a = document.activeElement; const s = a && a.closest("section"); return (s ? s.id : "?") + " " + (a.textContent || "").trim().slice(0, 30) + " y" + Math.round(a.getBoundingClientRect().top + scrollY); });
  const domFirst = await p.evaluate(() => document.getElementById("next").compareDocumentPosition(document.getElementById("clubs")) & 2 ? "clubs" : "next");
  R(got.startsWith(want + " ") && domFirst === want, `P3-01 home [${fx}] Tab after About goes to ${want} first`, got);
  await p.context().close();
}
await fetch(B + "/__fx?set=clubs");

// P3-02 short screen 320×568: the bar never covers the shirt photo at load or while the photo is on screen
for (const path of ["/home-terrain/", "/woven-stride/"]) for (const [w, h] of [[320, 568], [320, 844], [390, 844]]) {
  const p = await page(w, path, EMPTY, h);
  const cover = async () => p.evaluate(() => { const i = document.querySelector(".hero .hero-image img").getBoundingClientRect(), bar = document.getElementById("mobileBar"), s = getComputedStyle(bar);
    if (bar.hidden || s.visibility === "hidden" || s.display === "none") return 0; const t = bar.getBoundingClientRect().top; return Math.max(0, Math.min(i.bottom, innerHeight) - Math.max(i.top, t)); });
  const c0 = await cover(); await p.evaluate(() => scrollBy(0, 150)); await p.waitForTimeout(500); const c1 = await cover();
  R(c0 === 0 && c1 === 0, `P3-02 ${path}@${w}×${h} bar does not cover the photo`, `at load ${Math.round(c0)}px, after 150px ${Math.round(c1)}px`);
  await p.evaluate(() => document.getElementById("photos").scrollIntoView()); await p.waitForTimeout(600);
  R(await p.evaluate(() => getComputedStyle(document.getElementById("mobileBar")).visibility !== "hidden"), `P3-02 ${path}@${w}×${h} bar comes back once the photo and buttons are passed`);
  await p.context().close();
}

// P3-03 at 195px (a 390px phone at 200% zoom) the header buttons sit inside the screen; same header height as at 390
for (const path of ["/", "/home-terrain/", "/cart/", "/events/", "/community/"]) {
  const p = await page(195, path), q = await page(390, path);
  const m = await p.evaluate(() => { const r = (s) => { const e = document.querySelector(s); if (!e) return null; const x = e.getBoundingClientRect(); const t = document.elementFromPoint(Math.min(x.left + x.width / 2, innerWidth - 1), x.top + x.height / 2); return { l: Math.round(x.left), r: Math.round(x.right), hit: t === e || e.contains(t) }; };
    return { menu: r(".hdr .mbtn"), cart: r(".hdr .hb:not(.mbtn)"), w: innerWidth, h: Math.round(document.querySelector(".hdr").getBoundingClientRect().height) }; });
  const h390 = await q.evaluate(() => Math.round(document.querySelector(".hdr").getBoundingClientRect().height));
  R(m.menu && m.menu.r <= m.w && m.menu.hit && (!m.cart || (m.cart.r <= m.w && m.cart.hit)), `P3-03 ${path}@195 header buttons inside the screen and tappable`, `menu x${m.menu && m.menu.l}–${m.menu && m.menu.r}${m.cart ? ", cart x" + m.cart.l + "–" + m.cart.r : ""}`);
  R(m.h === h390, `P3-03 ${path}@195 header height same as at 390`, m.h + " vs " + h390);
  await p.context().close(); await q.context().close();
}

await b.close();
console.log(out.join("\n")); const f = out.filter((l) => l.startsWith("FAIL")).length;
console.log(`\n${out.length - f}/${out.length} PASS`); process.exitCode = f ? 1 : 0;
