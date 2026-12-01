# Orders production write set — one approval checkpoint (prepared 1 Dec 2026)

Prepared by Claude; developer-reported, solo self-review. **Phase A (A0–A6) and Phase B (B1–B6) executed 1 Dec 2026 —
see "Phase A execution" and "Phase B execution" at the end. Orders V2 is LIVE; V1 is frozen (LIVE_ENABLED=false).**

## Readiness evidence (already done, do not repeat without changed input)
- Commerce on staging: receipt/handover/shipping rehearsal, double-click lock, label PDF bytes (A6/A4), label without
  tracking line + duplicate-tracking guard on Admin staging b170cd2b — docs/A2_COMMERCE_REHEARSAL_2026-12-01.md.
- Data: fresh V1 snapshot (1 Dec 11:11) imports with 0 diff (18 orders / 10,800 baht / 20 pieces); factory list parity;
  old form channel contained; deployed V1 identified; real-Sheet COPY reverse import 323/323 after the phone fix —
  docs/PRODUCTION_CUTOVER_2026-12.md.
- Production-like local run: migrations + `scripts/production-seed.mjs` (from the live V1 config) + snapshot import →
  reconcile 0 diff, public config identical to V1 (products, sizes, prices, receiving account, links, current
  round, shipping, deliveries, rolling) and the storefront opens CLOSED.
- Read-only today: production has no `norx-orders-production` D1 and no `norx-orders` / `norx-orders-public` Workers
  (D1s: norx-events, norx-events-staging, norx-orders-staging). Production candidates rendered with placeholder ids
  pass `deploy --dry-run` (admin 904.8 KiB, public 244.3 KiB). Storefront switch candidate pushed, NOT merged:
  branch `claude/production-storefront-switch` (3ad8772, based on live main e10fc38; 4 pages → `/api/orders`,
  V2 shop.js, /pay/ + assets/pay-panel.js; sensitive scan 0).
- Private inputs (never committed): `.staging/production-candidate/` (rendered configs, seed.sql with the receiving
  account), `private/lot2-20261201/` (V1 snapshot, V1 config, V1 v7 code).

## Phase A — prepare production (no customer impact; V1 keeps taking orders)
| Step | Exact write | Check after | Undo |
|---|---|---|---|
| A0 | none — re-read account, D1 list, Worker status, zone routes, Access apps | identities match; 3 legacy routes present | — |
| A1 | `wrangler d1 create norx-orders-production` | new UUID ≠ staging/Events; stored privately | delete the empty DB |
| A2 | render final configs (real D1 UUID, Access AUD from A4, rate-limit ns 2026120101) | `deploy --dry-run` both pass | — |
| A3 | `d1 migrations apply norx-orders-production --remote` (0001–0003), then `d1 execute --file seed.sql` | meta=production; 2 products / 4 prices / 17 sizes; storefront liveEnabled=false | drop + recreate (no customer data yet) |
| A4 | Cloudflare Access: new self-hosted app "NORX Orders Admin" for `norxcraftingmovement.com/admin` and `/api/admin`, allow = owner e-mail only | AUD stored privately; /admin/events, /admin/media apps unchanged | delete the new app |
| A5 | deploy Workers `norx-orders` + `norx-orders-public` (workers_dev off, NO routes yet) | deployments 100%; unreachable publicly | delete both Workers |
| A6 | set a private test key hash in storefront settings (test-mode orders before opening) | public config testOnly=true | remove the key |

## Phase B — cutover window (owner present, ~1–2 h, ordering paused briefly)
| Step | Exact write | Check after | Undo |
|---|---|---|---|
| B1 | V1 freeze: Apps Script property `LIVE_ENABLED=false` | V1 refuses new orders | set back to `true` |
| B2 | owner downloads 3 CSV tabs → local rehearsal 0 diff + factory parity → `import-v1-to-d1 plan --env production` (review counts) → D1 export backup → apply | re-plan is a no-op; reconcile 0 diff; money/pieces equal | restore the B2 backup (DB had no V2 orders yet) |
| B3 | add 3 routes only: `/api/orders*` → norx-orders-public, `/api/admin/*` and `/admin*` → norx-orders; keep the 3 legacy routes | probes: /admin/events/console, /admin/events/qr, /admin/media/ still legacy; /admin/orders/ and /api/admin/dashboard need Access; /api/orders config OK | delete the 3 added routes |
| B4 | owner in production Admin: PromptPay ID + bank-app scan verification (no payment), sender address for labels, print 1 label at 100% | payment settings verified; label 105×148 mm on paper | — |
| B5 | merge `claude/production-storefront-switch` into main (GitHub Pages) | live pages call /api/orders; one test-key order → Admin + owner notice → cancel it | revert the merge commit |
| B6 | Admin settings: storefront `liveEnabled=true` | public config testOnly=false; V1 stays frozen (one writer) | liveEnabled=false |

Fallback after opening: code rollback first, keep the DB. Returning intake to V1 = freeze V2 (liveEnabled=false),
export V2-born/changed orders, apply to a Sheet COPY first (rehearsed, phones kept as text), owner-approved live sync,
then V1 `LIVE_ENABLED=true` and revert the storefront merge. Keep issued payment links readable. Never two writers.

## Not in scope / unchanged
Events/Media Workers, DB and routes; DNS; Billing; website CMS publication (WEBSITE_MANAGEMENT_ENABLED=0; no product R2);
customer e-mail (notifications go only to the owner's verified address). Independent/owner acceptance remains open.

## Phase A execution — 1 Dec 2026, 12:18–12:35 Bangkok (developer-reported, solo self-review)
Owner approval in chat: "อนุมัติ ทำแชตใหม่" = A0–A6 only (Trello status card). Full ids, AUD, test key, rendered
configs and command outputs stay in git-ignored `.staging/production-candidate/` (`phase-a-summary.json`); below are
prefixes/counts only. Wrangler 4.168.0.
- **A0 (read-only)**: one account, equal to the staging account. D1: norx-events, norx-events-staging,
  norx-orders-staging. `norx-orders` / `norx-orders-public` absent (10007). Zone routes 8 = the 3 legacy
  `norx-admin-access` routes (`/admin/events/qr`, `/admin/events*`, `/admin/media*`) + 5 staging. Access apps 2:
  `staging` and `NORX Media Manager` (admin/media, admin/media/*, admin/events, admin/events/*). Both reusable
  "NORX Owner Only" policies = Allow exactly one e-mail whose sha256 equals the staging `MEDIA_ADMIN_EMAIL_HASH`.
- **A1**: D1 `norx-orders-production` created (APAC), id prefix d32d8e97; distinct from every other DB and every
  committed Events/Media id.
- **A4**: self-hosted Access app "NORX Orders Admin" with destinations `norxcraftingmovement.com/admin`, `/admin/*`,
  `/api/admin`, `/api/admin/*`; policy = existing "NORX Owner Only" (the Media Manager one, owner e-mail only, not
  edited); all IdPs, session 24 h. AUD prefix b7cec17c (≠ staging). Existing apps unchanged. Login-redirect check:
  `/admin/`, `/admin/orders/`, `/api/admin/dashboard` → new app; `/admin/events/qr`, `/admin/events/console`,
  `/admin/media/` → still the Media Manager app.
  Side effect: the live GitHub Pages `/admin/` page (owner-only button linking to the V1 Apps Script admin) now asks
  for the owner's Cloudflare Access login first. Customers are unaffected; the V1 Apps Script URL is unchanged.
- **A2**: `renderProduction()` with the real D1 id, AUD and rate-limit namespace 2026120101. Versus the placeholder
  candidates only the D1 id and `MEDIA_ACCESS_AUD` differ; no routes, workers_dev/preview_urls false,
  WEBSITE_MANAGEMENT_ENABLED=0, no R2, no staging/Events identifiers. `deploy --dry-run`: admin 904.80 KiB,
  public 244.26 KiB.
- **A3**: migrations 0001–0003 applied (relist: none pending). Pre-seed: 23 tables, empty meta/products/orders/settings.
  `seed.sql` (sha256 prefix 44b09f89, its own marker + fresh-DB guards) executed: meta environment=production;
  2 products (drop03, drop02 active) / 4 prices (sum 2,160 baht) / 17 sizes; storefront liveEnabled=false; 0 orders,
  0 rounds (rounds/orders arrive with the Phase B import).
- **A5**: `norx-orders` version 19608c4b at 100% ("No targets deployed"); `norx-orders-public` 692f8f0c at 100%
  (only the `* * * * *` notification cron; empty queue, no e-mail). Zone routes re-read: still the same 8.
  Probes: `https://norxcraftingmovement.com/api/orders` 404 (not routed); both workers.dev hosts 404; `/`, `/cart/`,
  `/home-terrain/` 200.
- **A6**: private 32-character random test key kept only in `.staging/production-candidate/`; guarded
  `d1 execute` (production marker + storefront closed) added `testKeyHash` only. Check: hash equals the private key,
  every other storefront field unchanged, liveEnabled=false (public config testOnly=true).
- Final production D1: environment=production, 2/4/17 catalogue, 1 settings row, 0 orders. Undo for all of Phase A
  (no customer data): delete both Workers, the "NORX Orders Admin" Access app and the D1.
- Not done (Phase B, separate approval with the owner present): V1 freeze, final import, the 3 production routes,
  owner PromptPay/label checks, storefront switch merge, opening. No V1/Sheet/main/route/DNS/Billing/Events/Media write.

## Phase B execution — 1 Dec 2026, 22:02–23:15 Bangkok (developer-reported, solo self-review; owner present)
Owner approval in chat: "ผมจะทำเฉพาะ b4 คุณทำให้ผมทั้งหมด" (whole Phase B; owner does B4), later "แก้แล้วทำต่อ",
"เราจะเดินหน้าต่อ" and "ให้ Claude อัปเลย" for the deviations below. Private files: `private/cutover-20261201/`,
`.staging/storefront-switch-20261201/` (CSV, backups, SQL, logs, version ids).
- **B0**: production D1 still seed-only (0 orders), Workers 19608c4b / 692f8f0c at 100%. V1 project unchanged since
  26 Nov; owner-only deployment still Version 7.
- **B1 (22:08)**: V1 script property LIVE_ENABLED true → false (only that value changed; re-read after save). V1
  config then returned testOnly=true and the live storefront showed "ยังไม่เปิดรับพรีออเดอร์".
- **B2**: owner saved the 3 CSV tabs (cart workbook) at 22:10; byte-identical (sha256) to the 11:11 snapshot, so the
  earlier 0-diff rehearsal applied unchanged. Plan v1-wins: 18 orders / 3 rounds, 0 warnings/errors, no mail rows.
  D1 export backup (seed state) taken, then applied. **Finding:** reconcile showed 3 whitespace-only diffs (2 multi-line
  addresses flattened, 1 double space in a name): `renderSql()` collapsed whitespace after binding values. Fixed in
  `src/v1-import.mjs` (collapse the template before binding) + regression test (affected tests 24/24); corrective
  delta sync touched exactly those 3 orders (audit rows) → verify: re-plan no-op, **reconcile 0 diff**. Aggregates:
  18 orders, 10,800 baht, 20 pieces, 16 confirmed payments, rounds ROUND-001/002 sent + ROUND-003 open, mail queue 0.
  **Finding 2 (owner):** the pay-on-site order of the sent ROUND-001 had its 2 items as production `pending`
  (the importer only batches in_production/completed). Guarded SQL set exactly those 2 items to `batched`
  (+ audit row), matching what a native V2 cut-off does; live pieces 19 batched = V1 factory list 16 + 3.
- **B3**: added via dashboard `norxcraftingmovement.com/api/orders*` → norx-orders-public, `/api/admin/*` and
  `/admin*` → norx-orders; legacy 3 + staging 5 unchanged (11 total). Probes: /admin/, /admin/orders/,
  /api/admin/dashboard → Orders Access app; /admin/events/qr, /admin/events/console, /admin/media/ → Media Manager
  app; public config OK (round 3, closes 6 Dec 23:59, prices 490/590), customer pages 200.
- **B4 (owner)**: sender saved; PromptPay (mobile type, Krungthai) saved and payee confirmed; storefront receiving
  account changed by the owner to Krungthai. Paper label not printed: the shipping staff want **A5 portrait with two
  landscape labels** — new layout needed before shipping starts (after the 11 Dec receipt).
- **B5 — deviation**: PR #35 (claude/production-storefront-switch) was merged to `main` (ac63920), but the live site is
  **not** served from main/GitHub Pages: it is Worker `norx-crafting-movement` (Events/Media worker with static
  assets, custom domain), uploaded from `feature/cloudflare-migration` c227b7a. Owner chose to proceed. That branch was
  read only (git archive, not modified); its build matched the live site byte-for-byte (7/7 pages) and live version
  136a816c bindings/vars equalled its config. New versions uploaded with only storefront changes:
  28444551 = 4 pages `NORX_API="/api/orders"` + PR #35 shop.js + `/pay/` + `assets/pay-panel.js`; then **9e52d5a6**
  (current) = cart page also loads pay-panel.js and the old static KBank QR block is removed (the account is now
  Krungthai). Events/Community pages byte-identical; Events code/bindings unchanged. Rollback: deploy 136a816c.
  Cloudflare cache purged for the 12 storefront URLs. Test order NORX-1FDB67AB (test key via clipboard, fake person,
  city pickup, 490 baht): is_test=1, ROUND-003, payment request created, owner notification sent; cancelled in Admin.
- **B6 (~23:10)**: storefront liveEnabled=true (owner confirmed the browser dialog). Public config testOnly=false;
  live cart: API /api/orders, bank Krungthai, QR panel loaded, no static QR, not test mode.
- Final: 19 orders (18 imported + 1 cancelled test), live=1, queue sent:1. Workers norx-orders 19608c4b,
  norx-orders-public 692f8f0c, norx-crafting-movement 9e52d5a6. V1 stays frozen (one writer).
- **Must-know for the website workstream**: `feature/cloudflare-migration` does NOT contain the storefront switch.
  Any future deploy of `norx-crafting-movement` from that branch would point the shop back at the frozen V1. The
  branch owner must first apply the same changes (see `.staging/storefront-switch-20261201/SWITCH-README.md`).
- Open follow-ups: per-order QR on the cart not yet seen with a real order; A5 two-up label layout; importer should
  batch pay-on-site orders of sent rounds; overview tile wording; `main` now has PR #35 (GitHub Pages copy only);
  independent/owner acceptance of the live flow.
