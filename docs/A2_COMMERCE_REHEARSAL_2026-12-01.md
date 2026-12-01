# A2 deployed commerce rehearsal — 1 December 2026

Developer-reported, solo self-review. This is partial A2 evidence, not independent QA or production readiness.
Source at rehearsal: development c86b9c5; deployed Admin d5919d88, Public db1a4728, storefront 405e52fa (handover baseline).
Owner Access login was verified in the browser. Only a new TEST A2 round and two synthetic orders were written.
Production, V1/Sheet, Events/Media, DNS, Access policy and receiving-bank settings were untouched.

## Backup and data preservation

Fresh full staging export was saved to a NEW ignored .staging/a2-commerce-2026-12-01-before.sql.
It restored into in-memory SQLite: staging marker, 25 orders and 29 item rows. Earlier backup/evidence was not overwritten.
The private postcheck is .staging/a2-commerce-2026-12-01-postcheck.json; no customer data or real identities are committed.
SELECT-only comparison against that backup found the existing orders, order_items, rounds, payments and shipments unchanged
for the selected non-PII commerce columns. This is not an all-column/customer-address fingerprint.
Final counts: 27 orders / 31 item rows. Two new order notifications reached the configured staging owner channel:
queue changed from 3 dead / 1 sent to 3 dead / 3 sent; customer messaging was not used.
Retain the synthetic audit history. Never restore the old DB over newer work as cleanup.

## Observed deployed results

- Checkout created a two-piece city-pickup order at 1,040 baht and a one-piece shipping order at 570 baht (50 shipping).
- Paid shipping and deferred-on-site orders both entered the three-piece test factory batch.
- The partial receipt form rejected receiving three against two (browser maximum constraint); no excess was saved.
- Receiving one of two pickup pieces left the order incomplete. Actual handover attempt was rejected with
  “ออเดอร์นี้รับเสื้อยังไม่ครบ”; deferred payment state remained. After the remaining piece, handover succeeded.
- A second open receipt form was deliberately held stale: after the first form saved the remaining piece,
  stale submission was rejected with “รายการหรือยอดรับเปลี่ยนไปแล้ว กรุณาเปิดคิวรับของใหม่ก่อนบันทึก”.
- Wrong cash amount (1 instead of 1,040) was rejected; cancellation did not write a payment.
- Double-clicking the correct cash confirmation completed the pickup. SQL verified exactly ONE confirmed payment
  of 1,040, two received pieces and completed fulfillment. A UI issue was observed (below).
- Shipping receipt completed separately. Saving carrier/tracking left fulfillment ready_ship and shipped_at NULL,
  verified by SQL before shipment. Explicit shipment confirmation then set shipped and date 2026-12-01.
- SQL verified exactly ONE confirmed payment of 570 and one received piece for shipping.
- A6 and A4 label previews were visually inspected: synthetic recipient/address/postal code and order reference visible.
  Download event automation stalled; later PDF export click returned but no downloaded file was retrieved/inspected.
  PDF bytes, print-dialog output and real paper printing remain unverified. Final shipping console error capture was empty.

## Defect and development fix

The confirmation dialog closed before the asynchronous status request/reload completed. The second click could hit
an underlying stale payment button and open another payment dialog. It was cancelled; the DB still had one payment.
Development now keeps the shared confirmation action locked through the write AND reconciliation, and releases it
after success, failure, cancellation or Escape. The visible interface and server payment/status guards are unchanged.
Four regression cases exercise actual ask/move functions with a delayed API: successful pending write, failed pending
write, invalid amount/cancel/Escape/reopen, and a late close event after immediate reopen. Generated Admin assets are rebuilt.
This fix is NOT deployed. Existing staging permission does not silently authorize a new Worker deployment.

## Remaining acceptance

Deploy the reviewed Admin-only fix after owner approval, then retest double-click on that build. Complete pickup-queue
membership checks, server-side excess-receipt rejection, duplicate tracking and PDF file/real-paper checks as appropriate;
the browser maximum rejection alone does not prove the server-side rejection gate. A2 remains open until these checks
and independent/owner acceptance are complete. The staging checkout deliberately showed TEST BANK/no live-bank QR;
it is not evidence for real-bank payee acceptance (A4).
Current V1 identification, fresh Lot 2 snapshot/reconcile and reverse import on a COPY of the real Sheet (A6), production
identity/mail/Access/frontend checks and explicit production write approval remain separate gates.

## Development validation
Final full preflight: 313 tests / 312 passed / 1 existing skip / 0 failed; sensitive scan zero, hygiene passed. Admin-only staging candidate dry-run passed after the final fix. Solo self-review; deployed retest remains pending approval.

## Admin staging deployment checkpoint

Owner approved Admin-only staging deployment in chat. Source 2928ca0; Admin version 26c2185c is active at 100%.
Fresh full backup restored in memory before deployment (27 orders/31 item rows); rollback target is previous Admin d5919d88.
The version upload and activation succeeded. Initial metadata assertion stopped on the expected new deployment message/tag;
read-only recovery verified that only those annotations changed, with bindings/settings, schedules, routes and the Public/static
Workers unchanged. No second deployment was performed. All selected commerce projections were unchanged by deployment.
Anonymous Access gate passed 16/16. Seven Orders Admin main pages were opened and visually inspected after loading:
overview, orders, production, shipping, products, website and settings; console-error captures were empty.
Deployed double-click retest used the existing synthetic city order: reverse handover, then hand over again; neither
confirmation reopened an extra dialog. The original completed state was restored. SQL confirmed one payment of 1,040
and the shipping test still one payment of 570, shipped 2026-12-01; baseline non-PII commerce projections remained unchanged.
This shared-dialog retest did not repeat a new deferred-cash checkout or the entire commerce suite.
Developer-reported, solo self-review; A2 is not claimed fully closed. No production/V1/Sheet cutover occurred.
The remaining release work is actual downloaded-label/PDF inspection and paper acceptance, remaining bounded A2 cases,
current V1/Lot2 snapshot and reconciliation, COPY-only reverse import, production identity/config/Access/mail/frontend gates
and explicit production write approval. Avoid re-running passed suites without changed input.
Private evidence: .staging/a2-admin-deploy-20261201/activation-proof.json and before-admin.sql.

## Label PDF bytes checkpoint (Claude, 1 Dec 2026)

Deployed Admin 26c2185c shipping page in the owner's signed-in Chrome; "ส่งออก PDF" clicked on the real UI.
Root cause of the earlier stalled download: that Chrome profile asks where to save every download, so a native
Save dialog waits for a person. Instead the exported Blob (the exact bytes the download would write) was captured
in-page and parsed: header/%%EOF, page count, MediaBox, image dictionary, inflated image length, content stream.
- A6, synthetic NORX-61EDC614: 66,592 bytes, sha256 7c3ba36a6bbd…, 1 page 105.0×148.0 mm, 1240×1748 px = 300 PPI,
  DeviceGray/Flate, content stream draws the image over the full page. Two separate exports gave the same hash.
  Ink margins left/top/right/bottom 6.9/7.0/6.9/6.4 mm: nothing clipped.
- A4, the synthetic order plus one masked staging order, slot 0: 110,312 bytes, sha256 a2c4f1b11f90…, 1 page
  210.0×297.0 mm, 2480×3508 px = 300 PPI; two true-size A6 labels in the top row with light cut guides.
- The decoded image from the PDF bytes was drawn and inspected: Thai vowels/tone marks, recipient, phone,
  two-line address, large postcode, synthetic sender, carrier/tracking and piece count all legible; no clipping.
  The deployed staging sender is synthetic ("NORX TEST · ผู้ส่งสมมติ"); production must show the owner's real sender.
- Export is client-only (download; no status change). "พิมพ์แล้ว" is only recorded by its separate explicit button.
- `scripts/verify-label-pdf.mjs <file.pdf> [--png <prefix>]` repeats this check on any saved file (2 tests).
Not verified: the file written to disk through the Save dialog, the browser print dialog, and real paper/printer
scaling. Owner step: export, Save, open the PDF, print at Actual size/100% (not Fit) and measure 105×148 mm.

## Remaining bounded A2 cases — code/test evidence (no new staging writes)
- Server-side excess receipt: `receivePartial` only updates lines where `received_qty+add<=qty` and the count the admin
  saw still matches, all-or-nothing; unit test rejects add 2 on 1-of-2 received and changes nothing. Same source is deployed.
  No deployed retest: no synthetic line is currently half-received, and making one needs new staging writes.
- Pickup queue: only `ready_pickup` orders appear; status becomes ready_pickup only when every item is received
  (partial stays in_production / received for deferred cash). Unit tests plus the deployed incomplete-handover rejection.
- Duplicate tracking: batch shipping rejects duplicates in the batch and numbers already on another order (unit tests),
  so no order can be marked shipped with a duplicate. Gap: the single "กรอกเลขพัสดุ" save does not check other
  orders. Tracking numbers are not shown to customers. A small guard can be bundled with the production candidate;
  that would need one more Admin staging deploy/retest so staging equals production.

## Owner label decision + tracking guard (development, NOT deployed)
Owner (1 Dec): labels are printed BEFORE drop-off and the number is typed afterwards, so the carrier/tracking
footer line is removed from every label; the piece count stays. The single "กรอกเลขพัสดุ" save now refuses a
number already on another order (case-insensitive) and names that order; clearing the number still works.
Tests: label never prints carrier/tracking; single-save duplicate refused and unchanged. Full preflight 316 /
315 pass / 1 existing skip / 0 fail. Local synthetic Admin: order with a saved number rendered a label ending in
"1 ชิ้น" only; a duplicate number returned the Thai message. Needs an Admin-only staging deploy (owner approval)
and a bounded retest of these two items before it counts for the production candidate.

## Admin staging deployment — label/tracking fix (owner approved "อัปเดตได้", 1 Dec)
Identity: logged-in account; Admin staging was 26c2185c at 100%. Fresh full D1 export restored in memory:
27 orders / 31 items / 22 payments / 3 shipments, meta environment = staging. Source 0a33952 (runtime = 980905b).
Uploaded and activated Admin b170cd2b at 100%; rollback target 26c2185c. Public db1a4728 and static 405e52fa unchanged.
Read-only post-check: 27 / 31 / 22 / 3 unchanged. Anonymous Access gate 16/16.
Deployed retest (owner Chrome): label PDF for NORX-61EDC614, which HAS a saved tracking number, is still
105×148 mm / 300 PPI; zero ink in the footer-left tracking area, piece count present; decoded image inspected.
Duplicate save on synthetic TEST-0003 with that number in lower case → 400 "เลขพัสดุนี้ผูกกับออเดอร์ NORX-61EDC614 แล้ว";
TEST-0003 tracking stayed empty (nothing written). All seven Admin pages loaded their content with zero console
errors after reload; overview, orders, production, products and the shipping label were looked at. Website and
settings screenshots timed out in the browser tool (DOM loaded, forms filled, no errors) — not visually re-inspected.
Private evidence: .staging/label-fix-20261201/. Developer-reported, solo self-review.
