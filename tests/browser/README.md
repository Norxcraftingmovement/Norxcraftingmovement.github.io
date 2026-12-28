# Local browser QA (Design System V1)

Synthetic data only; nothing is sent to production. Needs Node 22+ (node:sqlite) and a Chromium.

1. `WEB=$PWD PORT=8787 node tests/browser/local-server.mjs` — the site's own Worker with fake events and a fake shop catalog.
   Data sets: `/__fx?set=clubs` (no NORX run, 2 club runs), `one`, `norx` (NORX run + clubs), `norxonly`, `empty`, `nodb` (list unreadable).
   Shop: `/__fx?orders=open|down`.
2. `PW_DIR=<folder with node_modules/playwright-core> [CHROME_PATH=<chrome>] node tests/browser/tap-qa.mjs 8787` — taps and keys at 320/390, 200% zoom, focus rings.
3. `node tests/browser/screens.mjs http://localhost:8787 <outdir>` — screenshots at 320/390/1440 plus overflow probes.

Before/after pictures from 26 Dec 2026 are in `docs/qa/ds-v1/` (base 1239ffe vs this branch, same server and viewport).
4. `PW_DIR=... node tests/browser/round2-qa.mjs 8787` — one check per Codex round-1 finding (P2-01 to P3-03). Run it on the old checkout too for before/after.
5. `PW_DIR=... AXE_DIR=<folder with node_modules/axe-core> node tests/browser/axe-qa.mjs 8787 [width]` — axe-core WCAG 2 A/AA on 9 page states. axe-core is installed outside the site (`npm i axe-core@4` in a separate folder), never as a site dependency.

Round 2 before/after pictures (596c41a vs round 2) are in `docs/qa/ds-v1/round2/`.
6. `PW_DIR=... node tests/browser/runimate-qa.mjs 8787` — one check per Codex finding on candidate/runimate-c2-h3 at f31297d, plus the top bar rules (one height, hide on scroll down, black bar only on a quick flick up) on 9 pages at 320/390/1280. Before/after in `docs/qa/runimate-c2-h3-round2/`.
