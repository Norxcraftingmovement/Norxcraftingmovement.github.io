# Orders production write set — one approval checkpoint (prepared 1 Dec 2026)

Prepared by Claude; developer-reported, solo self-review. **Nothing below has been written to production.**
Customer-facing ordering is still V1 (Apps Script "NORX Order System (ตะกร้า)" v7 → cart workbook).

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
