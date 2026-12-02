# Print helper role — print shipping labels without owner rights

Status: development only (branch `claude/print-helper-role`). **Not deployed. No Access app, policy, user, var, D1
or route has been created or changed.** Trello: https://trello.com/c/WqBb0Xs4. Developer-reported, solo self-review.

## Goal and scope (default "print only")
A helper (not the owner, no Cloudflare account) opens one page on her own phone/computer and prints labels.
She can: list orders that are **paid, shipping, not cancelled and not yet shipped**; preview A5 two-up / A6 / A4
labels; print or export PDF/PNG; press "บันทึกว่าพิมพ์แล้ว" (only the reprint counter + audit "who printed").
She cannot: see or change payments, money, settings, products, website, rounds, production, notifications, CSV
exports, unpaid/pickup/shipped orders; edit addresses; enter tracking numbers; confirm shipment. Extending to
packing/tracking/"confirm shipped" is a separate owner decision.

## Design — two independent locks
1. **Cloudflare Access (outer lock).** A new, narrow self-hosted Access app "NORX Orders Print" covering only
   `norxcraftingmovement.com/admin/print`, `/admin/print/*`, `/api/admin/print/*` (most specific path wins over the
   existing "NORX Orders Admin" app). Policies: the existing reusable "NORX Owner Only" (attached, **not edited**) +
   a new non-shared "NORX Print Helper" policy (Include: Emails = the helper's address, typed privately in the
   dashboard). Login method: One-time PIN (e-mail code). The owner app, its policy and the Events/Media app stay as
   they are, so Cloudflare itself keeps the helper away from every other `/admin*` and `/api/admin/*` path.
   Do **not** add the helper to "NORX Owner Only": that reusable policy also guards the Media/Events admin.
2. **App role check (inner lock).** `verifiedPrintRole()` in `src/orders-access.mjs` (owner check
   `verifiedOwner()` unchanged and still differential-tested). Print routes accept the owner (either audience) or a
   helper digest listed in `ORDERS_PRINTER_EMAIL_HASHES` **only** with the print app audience
   `ORDERS_PRINT_ACCESS_AUD` (64-hex, must differ from the owner app). All other routes remain owner-only. Identity
   comes only from `ctx.access`; headers are never trusted; any misconfiguration fails closed; at most 5 helpers.
   Feature is off when the vars are absent (current production behaviour unchanged).

Print surface (no new Worker route needed — existing `/admin*` and `/api/admin/*` routes already reach `norx-orders`):
- `GET /admin/print/` — page (`admin-ui/print.html`, `print-app.mjs`), no owner navigation, logout link
  `/cdn-cgi/access/logout`, phone-first layout.
- `GET /admin/print/assets/*` — allowlist of only the modules/CSS/fonts/logo the page needs (owner assets stay under
  the owner app); CSS font URLs are rewritten to the print path.
- `GET /api/admin/print/orders` — `id, orderNo, isTest, recipient, printedCount, itemCount, ready`.
- `POST /api/admin/print/labels` — label fields only (name, phone, address, postcode, purchased items, item count)
  + sender; ids outside the scope are reported as missing.
- `POST /api/admin/print/printed` — all-or-nothing inside the scope; increments `label_printed_count`, writes
  `audit_log(actor_hash = helper digest, action = label.printed)`. Never touches order/payment status.

## Evidence (developer-reported)
- `tests/orders-print-role.test.mjs` 7 tests: role matrix (owner via both audiences; helper only via print audience;
  strangers, wrong/placeholder/equal audiences, service-token shapes, throws, list >5 or malformed → refused); helper
  refused on **all 57 owner routes** read from the Worker table (both audiences, no data in refusals); anonymous /
  stranger / cross-origin / other host on print routes; strict CSP, print-scoped assets only; data minimisation
  (unpaid, pickup, shipped, cancelled excluded; no money/payment/tracking fields); mark-printed counter only, audit
  actor = helper, no status/payment change; owner still uses everything.
- `tests/production-config.test.mjs`: print vars opt-in, Admin Worker only, own audience, 1–5 non-owner digests.
- Full preflight: 340 total / 339 pass / 1 existing skip / 0 fail; sensitive scan 0, repo hygiene pass.
- Local synthetic simulator (`DEV_AS=printer` / `start(port,{as:"printer"})`): page at 375 px and 1280 px viewed,
  two synthetic orders, A5 two-up preview rendered, no horizontal overflow, no console errors; as helper every owner
  page/API/asset returned 403. Physical printing, real Access/OTP and cookie behaviour between two Access apps on
  one host are **not** verified (needs the staging rehearsal below).

## Approval set to turn it on (each item needs the owner's explicit yes)
0. Owner confirms scope: print only + "mark printed" counter (no tracking/shipment confirmation).
1. Read-only check in Cloudflare Zero Trust: One-time PIN login is available/enabled and the plan is Free with
   seats < 50 (expected cost 0 baht). Stop if a paid plan would be needed.
2. Staging rehearsal (recommended): narrow print Access app on the staging host + Admin staging deploy of this
   source with staging print vars; test with a synthetic helper e-mail the owner controls: OTP login, helper sees
   only `/admin/print/`, every other `/admin*` path blocked by Access, owner unaffected, logout, revoke.
3. Production: create Access app "NORX Orders Print" (paths above; owner policy attached unchanged + new helper
   policy; session 24 h). The helper's real e-mail is typed only into Cloudflare and a git-ignored private file —
   never chat, Trello or the repo.
4. Production Admin deploy (`norx-orders`) from the merged source with two extra private vars
   (`ORDERS_PRINT_ACCESS_AUD`, `ORDERS_PRINTER_EMAIL_HASHES`) rendered by `renderProduction(...)`. No D1 migration,
   no route, no Public/storefront change. Private D1 safety export first (existing practice).
5. Post-checks: anonymous → Access login; helper → print page works, owner pages blocked; owner → all Admin pages
   opened and looked at + print page; Access anonymous gate; helper prints one real label on her printer with the
   owner present (no status change).
Rollback: activate Admin `0717e473` at 100% (keep D1) and delete the print Access app / helper policy. Revoke one
helper at any time by removing her from the helper policy (Access) — the app list can stay.
