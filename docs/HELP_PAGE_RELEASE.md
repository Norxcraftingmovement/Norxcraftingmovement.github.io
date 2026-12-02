# Help page release — prepared 2 Dec 2026, NOT deployed

Scope: static `/help/` page, homepage "How preorder works" strip and a HELP footer link (PR24 content, already on
`feature/orders-v2` at ab1e5e6). Wording follows the current cart rules; no scripts, no bank or PromptPay details.

## Verification — developer-reported, solo self-review
- Base `a689ece` (PR36) build vs live host: 158 of 158 public files byte-identical; the Access-protected Admin launcher
  was not compared. Live version f8fb8eb1 vars/bindings (read-only `versions view`) equal `wrangler.jsonc`.
- New build vs base: only `index.html` changed and `help/index.html` added (160 files). Worker code and config unchanged.
- Branch suite 30/30 plus `tests/help-page.test.mjs` 2/2. Emulated 390/1280 px (and 360 px on the Orders branch):
  no horizontal overflow; all relative links on `/help/` resolve in `dist/`.
- `wrangler deploy --dry-run`: 175 asset files read, bindings EVENTS_DB, MEDIA_BUCKET, REGISTRATION_LIMITER, ASSETS,
  EVENTS_REGISTRATION_OPEN=admin, MEDIA_ADMIN_ENABLED=0 (same as live).

## Release steps (each needs the owner's yes)
1. Merge this branch into `feature/cloudflare-migration` (runtime source of the website Worker).
2. `node scripts/build-cloudflare.mjs`, then `wrangler versions upload` and `wrangler versions deploy <new>@100%` for
   `norx-crafting-movement` (version upload does not change routes or workers.dev triggers).
3. Post-check: live `/`, `/help/`, `/cart/`, both product pages and `/events/` return 200; 158 unchanged files still
   match; homepage and Help visually checked on phone and desktop; a cart page still loads the current round.

Rollback: `wrangler versions deploy f8fb8eb1…@100%` (assets-only change, no data or bindings touched).
Events/Media code is re-uploaded unchanged; MOVE KIDS (13 Dec) registration settings stay as live.
