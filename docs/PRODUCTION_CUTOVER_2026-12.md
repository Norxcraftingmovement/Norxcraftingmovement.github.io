# Orders production cutover before the 11 December factory receipt

Owner decision, 1 Dec 2026 (Bangkok): move to the new live system before receiving Lot 2 from the factory on
11 Dec. The owner reports that live Lot 2 has already been sent for production. This supersedes the earlier
timing instruction to wait until after 13 Dec; it does not waive security, reconciliation or rollback gates.
The factory receipt date is not a confirmed customer handover date.

## Release scope and working dates

Prioritize checkout/order integrity, payment confirmation, production/partial receipts, pickup/on-site handover,
shipping labels/tracking and owner access. Gallery/Lookbook polish, CMS publication, referral/commission and
unrelated redesign are not release blockers for this commerce cutover. Existing Events/Media must stay untouched.
Production candidate configs explicitly leave website publication off and add no product R2 or static staging build.
Review the actual public-site changes separately; never deploy the noindex/test-banner staging storefront to production.

- 1–3 Dec: close the mandatory commerce/receipt/recovery gaps; obtain a current private V1 snapshot and prove
  migration/reverse import on a COPY. Do not use the 27 Nov masked staging data as today's real Lot 2 ledger.
- 4–6 Dec: verify production target identities/configs, current V1/frontend source, Access/routes, bank QR and
  real paper labels. Approve the exact resource/deployment/import/route/frontend write list after review.
- Working target 7–8 Dec: controlled cutover with the owner present; 9–10 Dec reserved for monitoring/fixes.
  These are engineering targets, not verified readiness or permission to skip a gate. Never switch mid-receipt.
- 11 Dec: reconcile usable received pieces against the original factory order, then allocate complete orders.
  Factory receipt does not mean customer handover; on-site money is received only at actual handover.

## Facts verified on 1 Dec

- Development starts at `cb275d9`, clean and synchronized. PR24 Help remains a separate unmerged draft.
- Metadata-only Cloudflare read: only Orders staging Workers/database exist; Orders production resources are absent.
  No production records were read/exported and no production resource/route/data was written.
- Current order workbook located through Drive; bounded read-only round/header reads confirmed Round 2 sent to
  production and Round 3 open (closes 6 Dec, payment deadline 7 Dec). No customer rows were read and no Sheet edited.
  Confirm the deployed Apps Script actually uses this workbook before treating it as migration input; keep its ID private.
- Live legacy admin routes remain owned by `norx-admin-access`: `/admin/events/qr`, `/admin/events*`, `/admin/media*`.
  Preserve their records. A proposed Orders `/admin*` catch-all must be tested alongside the more specific routes;
  route-pattern reasoning alone is not acceptance evidence. Never replace the zone's entire route list.
- Targeted local synthetic tests: 14 commerce/partial-receipt/status cases and 8 migration/export cases passed.
  Representative deployed CMS checks recorded in STATE are already done; do not repeat them to delay commerce work.
- A2 deployed commerce rehearsal and real-copy A6 reverse import remain unverified in the current evidence.
  Banking-app/payee and paper-label checks still require the owner. Historical email evidence concerns staging;
  confirm the production restricted binding/recipient/channel without sending customer messages.

## Fresh V1 snapshot rehearsal — 1 Dec 2026 (Claude, local only)

The owner downloaded three CSV tabs of the current cart workbook ("ติดตามออเดอร์", "รอบพรีออเดอร์", "สรุปส่งร้าน")
on 1 Dec 11:11 Bangkok; copies are kept only in git-ignored `private/lot2-20261201/`. Nothing was written to V1,
Cloudflare or any database other than an in-memory SQLite. Only aggregates were printed.
- Headers complete. `rehearse-v1-local.mjs`: 18 orders / 3 rounds, 0 plan warnings, reconcile 0 diff / 0 orphans,
  totals 10,800 baht and 20 pieces equal in V1 and V2, rollback export round-trip and row equality PASS.
- Factory list parity: V2 production summary vs V1 "สรุปส่งร้าน" — ROUND-001 16 pieces (sent 27 Nov), ROUND-002 3 pieces
  (sent 1 Dec), 12 product/fit/sleeve/size rows, 0 differences. The 20th piece is the one cancelled order.
- State mix: ROUND-001 14 confirmed in production (city 5, event 2, ship 6) + 1 deferred-cash city order + 1 cancelled;
  ROUND-002 3 confirmed in production (city 2, ship 1); ROUND-003 open with 0 orders at snapshot time.
- Old Google Form channel (owner: no longer used): its own summary tab says Round 1 = 14 orders / 8,790 baht /
  16 pieces (short 9, long 7). The cart snapshot's ROUND-001 without the cancelled order is exactly 14 orders /
  8,790 baht with identical per-size/sleeve counts (13 NORX-LEGACY + 1 cart order). Read-only, aggregates only
  (form timestamps column + summary tab); no customer rows read. Nothing exists only in the old form sheet.
- Deployed V1 identified (read-only, owner's signed-in Chrome; values compared in-page, none printed): the live
  storefront (`/` and `/cart/`) calls web app deployment AKfycbz49E…fyfw ("anyone"), which belongs to Apps Script
  project "NORX Order System (ตะกร้า)" with the owner-only admin deployment AKfycbzQ3m…wIgQ; both run Version 7
  (26 Nov 2026 19:46), the latest version. Script property ORDER_BOOK_ID equals the cart workbook snapshotted above
  (code: `book_()` = ORDER_BOOK_ID, else a test book; the old form book is refused). LIVE_ENABLED, EMAIL_ENABLED and
  ROLLING_WEEKLY are "true": V1 is the live writer. The cart workbook itself has no bound script (opening
  Extensions → Apps Script created an empty bound project; it contains no code and was left untouched).
- Version 7 code copied by the owner (private only): `v1-verify-source.mjs` → NorxCore SHA-256 equals the recorded
  b371971fdbfd…, 7/7 behaviours MATCH. Whole-file hash differs from the 27 Nov received file, which is not kept
  locally, so the Sheets/admin glue cannot be byte-diffed; data correctness is instead proven on the workbook itself
  (0 diff above). Gate 1 V1 identification is satisfied for migration; the cutover freeze will need
  LIVE_ENABLED=false on V1 as an explicitly approved V1 write at that time.
  The final cutover still needs a fresh snapshot/delta at freeze time; this rehearsal is not the cutover import.

## Real-Sheet COPY reverse-import rehearsal — 1 Dec 2026 (owner approved "สร้างสำเนาได้")

Drive copy of the cart workbook: "COPY ซ้อมถอยกลับ 2026-12-01 — NORX Orders ระบบตะกร้า (ห้ามใช้จริง)" (separate file;
no script references it — V1 writes only to ORDER_BOOK_ID). The live workbook was never written.
Scenario on an in-memory V2 built from the snapshot: ROUND-001 factory receipt (14 pieces received), one paid city
order handed over (ส่งร้านแล้ว → ส่งมอบแล้ว), one new synthetic V2 order in ROUND-003 (fake person, รอโอน).
Export "all" (round-trip proof OK) written by stable order number into the COPY's "ติดตามออเดอร์" tab (18 rows in
place + 1 appended), then read back from Google and compared per cell by SHA-256 fingerprints in the browser.
- Finding: 6 digits-only phones lost their leading 0 (Sheets stored them as numbers). Text phones ("โทร. 0…"), ISO
  dates, items/round JSON, amounts, statuses, names, multi-line addresses and notes were already exact.
- Fix: `src/v2-export.mjs` writes digits-only phones with a leading apostrophe (Sheets keeps text, hides the mark;
  the importer strips it). New test; migration tests 23/23; snapshot rehearsal still ALL PASS; full preflight
  317 / 316 pass / 1 existing skip / 0 fail. Local tool only — no Worker/deploy change.
- Re-applied phone column on the COPY: 19 rows, 19 unique order numbers, 323/323 cells match, 19/19 phones keep 0.
- "สรุปส่งร้าน" is written by V1's script, not formulas, so it does not recompute on the COPY; in a real fallback V1's
  own refresh (or the owner's summary action) rebuilds it from the order tab. Gate 2 COPY reverse import: PASS
  (developer-reported, solo self-review). The COPY stays in the owner's Drive for inspection; delete it any time.

## Preparation implemented locally

`scripts/production-config.mjs` generates flat production candidates from supplied verified private identities.
It refuses staging DB/audience/rate-limit reuse, protected Events/Media identifiers and incomplete owner/mail
configuration. It pins a separate `norx-orders-production` DB, private owner Admin, public storefront API,
restricted notification destination and unchanged rate-limit strength. No routes, workers.dev, preview URL,
CMS publication or R2 exposure is enabled by generation. It does not provision or deploy anything.
`productionRoutePlan()` preserves every existing route, requires all three legacy protected patterns and refuses
an existing conflicting Orders route. It returns additions/probes only, with no network side effect.
Full development preflight: 309 tests / 308 pass / 1 existing skip / 0 fail, sensitive scan zero and hygiene passed.
These remain local developer-reported results, not deployed production acceptance.

`export-v2-to-v1.mjs` now refuses to write a recovery package unless round-trip verification passes.
The verified V1 CSVs are accompanied by private `v2-recovery-state.json` and its SHA-256 in the manifest.
That file retains the export's original V2 projection, including receipt quantities, shipments and payment summaries
which V1 CSV cannot represent. It is NOT a full DB backup and does not recreate all audit/token/queue state.
Keep a full D1 backup and the original database as well. No output may go into tracked folders.

## Non-negotiable switch gates

1. Current V1 deployment/source and real Lot 2 data identified; private backup and exact pre-switch API/asset/route
   state captured. Preserve order numbers, amounts, payment state, delivery methods and sent-to-factory round state.
2. Current snapshot → isolated rehearsal DB → reconcile counts/items/money/status/addresses/rounds = 0 differences;
   then reverse export → COPY of the real V1 Sheet → verify phones/dates/items/amounts/status and no duplicates.
3. On the release build, rehearse: paid and deferred-on-site orders, partial/over/stale factory receipts, complete-order
   pickup eligibility, exact payment-on-handover, duplicate-click protection, shipping/tracking and labels.
4. Distinct production DB name AND ID, marker, rate-limit namespace, Access audience and restricted recipient verified.
   No synthetic seed/catalog/prefixed staging order IDs or staging bank data in production.
5. Owner-only Admin and anonymous public API behavior checked independently; old Events/Media paths still use their
   original worker/policy. Bank-app QR payee/read-only scan and actual paper labels accepted by the owner.
6. Brief controlled intake freeze during final sync; only one writable order system. Import must not queue historical
   customer mail. Final source/destination reconciliation must be zero before the frontend API switch.
7. Exact production writes reviewed/approved, tested fallback reachable, recovery files verified and owner available.
   Prior staging approval does not authorize arbitrary production or V1 writes. Do not invent a completed gate.

## Failure handling

| Failure | Immediate action | Resume criterion |
| --- | --- | --- |
| Import mismatch/duplicate/order totals drift | Stop before switching traffic; preserve both datasets and source backup | Zero-diff reconciliation and cause fixed |
| New Admin UI or Worker regression, DB healthy | Pause affected writes; restore the previous approved code/config while keeping the same DB | Owner access, counts and the affected flow retested |
| API outage/timeouts/uncertain order submit | Pause new intake; show a clear retry/recovery instruction; check request/order identity before retrying | No duplicate or lost order; idempotency proven |
| Must return new intake to V1 | Freeze V2 writes, capture final D1/export package, apply append/replace to the V1 COPY first, reconcile then owner-approved live recovery | No split writes; every post-cutover order accounted for |
| Factory short delivery/defects | Record only usable received pieces; hold incomplete orders, log shortage/replacement separately | Required pieces physically received; no false complete/handed-over state |
| Duplicate payment/handover click | Let status/revision/idempotency guards reject it; check existing payment/status instead of confirming twice | One payment and one delivery record |
| Owner login fails | Stop affected operations, retain owner-only policy; restore known-good settings/version | Verified owner works; anonymous access stays blocked |

## Recovery details that cannot be reduced to “switch URL back”

Use code rollback first when the database and API contract are healthy; do not restore an old DB over new orders.
If V1 must receive new intake again, export V2-created orders plus changed imported orders and prove the delta;
append/replace by stable order number, never blindly append every row. Original D1/metadata remain available for
partial receipts, tracking, payment references and audit which V1 cannot hold. Agree who records those during fallback.
Do not automatically open V1 while V2 still accepts writes or replay payment/handover actions on two systems.

Keep issued V2 payment links/QR state readable until outstanding obligations are resolved. Removing every
`/api/orders*` route would also break those links. If reverting intake, preserve the reviewed payment-read route
or a verified replacement; any token/QR withdrawal requires reconciliation and owner-directed customer communication.
Never change the receiving account as part of rollback and never send customer messages automatically.
No route deletion, data restore, schema drop or security-policy weakening is a default emergency action.

For a service-wide incident during factory receipt, retain a private numbered receipt/handover journal (order number,
variant, usable pieces, missing pieces, delivery/payment state, operator/time). Reconcile once after recovery; a manual
note is not automatic authorization to mark paid or handed over. The owner's real ledger remains authoritative.

## Next concrete work

Complete the deployed commerce/partial-receipt rehearsal and the real-sheet-copy rollback drill, obtain fresh Lot 2
totals from the current ledger, verify the current production storefront/API switch diff, then render private candidates
with the newly created production identities. Present the exact production write set for approval at that checkpoint.
No production creation/deploy/import/route/frontend change has been performed by this preparation.
