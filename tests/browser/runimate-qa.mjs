// [Claude] Regression checks for Codex QA of candidate/runimate-c2-h3 at f31297d (28 Dec 2026), one block per finding,
// plus the top bar rules แมน chose (hide on scroll down, black bar only on a quick flick up, one height on every page).
// Usage: PW_DIR=<folder with node_modules/playwright-core> node tests/browser/runimate-qa.mjs [port]   (local-server.mjs running)
const PW = process.env.PW_DIR || ".";
const { chromium: pw } = await import(PW + "/node_modules/playwright-core/index.mjs");
const chromium = process.env.CHROME_PATH ? { executablePath: async () => process.env.CHROME_PATH, args: [] } : (await import(PW + "/node_modules/@sparticuz/chromium/build/index.js")).default;
const port = process.argv[2] || 8787, B = `http://localhost:${port}`;
const b = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
const out = []; const R = (ok, name, info = "") => out.push(`${ok ? "PASS" : "FAIL"} ${name}${info ? " — " + info : ""}`);
const PAGES = ["/", "/events/", "/community/", "/story/", "/help/", "/home-terrain/", "/woven-stride/", "/cart/", "/events/fx-norx-run/"];
const W = [320, 390, 1280];
await fetch(B + "/__fx?set=norx");
async function open(w, path) {
  const ctx = await b.newContext({ viewport: { width: w, height: 844 }, isMobile: w < 800, hasTouch: w < 800 });
  const p = await ctx.newPage(); p.ctx = ctx; await p.goto(B + path, { waitUntil: "load" }); await p.waitForTimeout(800); return p;
}
const bar = (p) => p.evaluate(() => { const h = document.querySelector("header.hdr"); const r = h.getBoundingClientRect();
  return { hidden: h.classList.contains("hfx-hide") || r.bottom <= 1, solid: h.classList.contains("hfx-solid"), h: h.offsetHeight,
    logo: getComputedStyle(h.querySelector(".logo img")).filter }; });
const wheel = async (p, dy, wait = 120) => { await p.mouse.move(100, 400); await p.mouse.wheel(0, dy); await p.waitForTimeout(wait); };

for (const w of W) for (const path of PAGES) {
  const tag = `${path}@${w}`; const p = await open(w, path);
  const top = await bar(p);
  // P3-2: one bar height on every page (80 on phones, 96 on desktop)
  R(top.h === (w < 1024 ? 80 : 96), `P3-2 ${tag} bar height`, String(top.h));
  // hide on scroll down
  await wheel(p, 500, 500); const down = await bar(p);
  R(down.hidden, `${tag} bar hides on scroll down`, JSON.stringify(down));
  // slow scroll up keeps it hidden
  for (let i = 0; i < 6; i++) await wheel(p, -12, 80);
  await p.waitForTimeout(400); const slow = await bar(p);
  R(slow.hidden, `${tag} slow scroll up keeps the bar hidden`, JSON.stringify(slow));
  // round 2 P2-01: slow steps with gaps (30px every ~200ms) also keep it hidden
  for (let i = 0; i < 4; i++) await wheel(p, -30, 200);
  await p.waitForTimeout(300); const spaced = await bar(p);
  R(spaced.hidden, `R2-P2-01 ${tag} spaced slow steps keep the bar hidden`, JSON.stringify(spaced));
  // P2-3: stop, then one quick flick up brings it back, black
  await p.waitForTimeout(700); await wheel(p, -180, 500); const fast = await bar(p);
  R(!fast.hidden && fast.solid, `P2-3 ${tag} pause then quick flick up shows the black bar`, JSON.stringify(fast));
  R(fast.h === top.h, `${tag} bar height unchanged while solid`, `${top.h}/${fast.h}`);
  // P2-1: the logo is never darkened on the black bar
  R(fast.logo === "none", `P2-1 ${tag} logo not darkened on the black bar`, fast.logo);
  await p.ctx.close();
}

// P2-2: tap the menu open and closed, then scroll down: the bar must go away (a tap leaves focus behind)
for (const w of [320, 390]) for (const path of ["/", "/help/", "/story/", "/events/"]) {
  const tag = `${path}@${w}`; const p = await open(w, path);
  await p.tap("header.hdr .mbtn"); await p.waitForTimeout(300);
  const opened = await p.evaluate(() => !document.getElementById("norx-menu").hidden);
  await p.tap("#norx-menu .mclose"); await p.waitForTimeout(300);
  await wheel(p, 600, 600); const st = await bar(p);
  R(opened && st.hidden, `P2-2 ${tag} tap open, tap close, scroll down hides the bar`, JSON.stringify({ opened, ...st }));
  await p.ctx.close();
}

// P2-4: keyboard menu on every page at phone sizes: Enter opens, Shift+Tab stays inside, Escape closes, focus back on the menu button
for (const w of [320, 390]) for (const path of PAGES) {
  const tag = `${path}@${w}`; const p = await open(w, path);
  await p.focus("header.hdr .mbtn"); await p.keyboard.press("Enter"); await p.waitForTimeout(300);
  const opened = await p.evaluate(() => !document.getElementById("norx-menu").hidden);
  await p.keyboard.press("Shift+Tab"); await p.keyboard.press("Shift+Tab"); await p.waitForTimeout(100);
  const inside = await p.evaluate(() => document.getElementById("norx-menu").contains(document.activeElement));
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  const st = await p.evaluate(() => ({ closed: document.getElementById("norx-menu").hidden, back: document.activeElement === document.querySelector("header.hdr .mbtn") }));
  R(opened && inside && st.closed && st.back, `P2-4 ${tag} keyboard menu`, JSON.stringify({ opened, inside, ...st }));
  await p.ctx.close();
}

// round 2 P2-02 and round 3: every focus stop inside the open menu (Tab all the way round, both ways) shows a ring of at least 3:1 against the menu
const lum = (c) => { const m = c.match(/[\d.]+/g).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
const ring = (p) => p.evaluate(() => { const a = document.activeElement, c = getComputedStyle(a); let n = a, bg = "rgba(0, 0, 0, 0)";
  while (n && n !== document.documentElement) { const b = getComputedStyle(n).backgroundColor; if (!/rgba\(0, 0, 0, 0\)|transparent/.test(b)) { bg = b; break; } n = n.parentElement; }
  return { inMenu: document.getElementById("norx-menu").contains(a), text: (a.textContent.trim() || a.getAttribute("aria-label") || a.tagName).slice(0, 20), style: c.outlineStyle, width: parseFloat(c.outlineWidth), color: c.outlineColor, bg }; });
for (const w of [320, 390]) for (const path of PAGES) {
  const tag = `${path}@${w}`; const p = await open(w, path);
  await p.focus("header.hdr .mbtn"); await p.keyboard.press("Enter"); await p.waitForTimeout(300);
  const stops = await p.evaluate(() => [...document.getElementById("norx-menu").querySelectorAll("a[href],button:not([disabled])")].filter((n) => n.getClientRects().length).length);
  const bad = []; let seen = 0;
  for (const key of ["Tab", "Shift+Tab"]) for (let i = 0; i < stops + 1; i++) {
    await p.keyboard.press(key); await p.waitForTimeout(40); const f = await ring(p); seen++;
    const L1 = lum(f.color), L2 = lum(f.bg), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    if (!(f.inMenu && f.style !== "none" && f.width >= 2 && ratio >= 3)) bad.push({ ...f, ratio: ratio.toFixed(2) });
  }
  R(bad.length === 0 && stops > 0, `R3-P2-02 ${tag} menu focus ring visible on all ${stops} stops`, bad.length ? JSON.stringify(bad.slice(0, 3)) : `${seen} checks`);
  await p.ctx.close();
}

// round 2 P3-01: the help page makes no API call, even when opened from a tagged link
for (const w of [320, 390, 1280]) for (const q of ["", "?src=qa"]) {
  const ctx = await b.newContext({ viewport: { width: w, height: 844 }, isMobile: w < 800 }); const p = await ctx.newPage(); const api = [];
  await p.route("**/api/**", (r) => { api.push(r.request().method() + " " + r.request().url()); r.abort(); });
  await p.goto(B + "/help/" + q, { waitUntil: "load" }); await p.waitForTimeout(1200);
  R(api.length === 0, `R2-P3-01 /help/${q}@${w} no API call`, api.join(", "));
  await ctx.close();
}

// P3-1: end of the story page, the two buttons are one size
for (const w of [320, 390, 1280]) {
  const p = await open(w, "/story/");
  const s = await p.evaluate(() => [...document.querySelector("#close-h + div").children].map((a) => { const r = a.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }));
  R(s.length === 2 && s[0][0] === s[1][0] && s[0][1] === s[1][1], `P3-1 /story/@${w} closing buttons one size`, JSON.stringify(s));
  await p.ctx.close();
}

await b.close();
console.log(out.join("\n"));
const fails = out.filter((l) => l.startsWith("FAIL")).length;
console.log(`${out.length - fails} PASS / ${fails} FAIL`);
process.exitCode = fails ? 1 : 0;
