# Local browser QA (Design System V1)

Synthetic data only; nothing is sent to production. Needs Node 22+ (node:sqlite) and a Chromium.

1. `WEB=$PWD PORT=8787 node tests/browser/local-server.mjs` — the site's own Worker with fake events and a fake shop catalog.
   Data sets: `/__fx?set=clubs` (no NORX run, 2 club runs), `one`, `norx` (NORX run + clubs), `norxonly`, `empty`, `nodb` (list unreadable).
   Shop: `/__fx?orders=open|down`.
2. `PW_DIR=<folder with node_modules/playwright-core> [CHROME_PATH=<chrome>] node tests/browser/tap-qa.mjs 8787` — taps and keys at 320/390, 200% zoom, focus rings.
3. `node tests/browser/screens.mjs http://localhost:8787 <outdir>` — screenshots at 320/390/1440 plus overflow probes.

Before/after pictures from 26 Dec 2026 are in `docs/qa/ds-v1/` (base 1239ffe vs this branch, same server and viewport).
