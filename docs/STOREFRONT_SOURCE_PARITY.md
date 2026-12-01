# Storefront source parity after the Orders V2 cutover

The live website Worker was deployed from migration baseline `c227b7a` plus a private storefront-switch package.
That baseline still called the frozen V1, so deploying it unchanged could break new customer orders.
This source-only port preserves the storefront currently associated with live version `9e52d5a6`.

## Ported changes

- Four shop pages call `/api/orders` instead of the V1 Apps Script endpoint.
- `shop.js`, `/pay/` and the payment-panel asset match the final `dist-v3` deployment package.
- Cart loads the payment panel before the shop script; the old static bank QR markup is removed.
- The static build includes `pay/`. All other built assets and Events/Media implementation/config are unchanged.

## Verification — developer-reported, solo self-review

- All 159 built files are byte-identical to the final private `dist-v3` deployment package.
- Public GET comparison: 158 assets matched the live host; the remaining Admin launcher is Access-protected and
  was verified against the deployment package only. Lookbook's canonical redirect was followed and its bytes matched.
- Existing branch suite: 30 passed, zero failed. Shop and payment-panel JavaScript syntax checks passed.
- Sensitive added-line scan uses the current Orders branch's canonical preflight scanner. It flagged one
  long cart HTML line because the QR removal changed that line; the embedded legacy public bank fallback
  was compared with the same baseline file and is unchanged (zero newly introduced sensitive values).
  No real-value allow marker was added. Updating/removing that existing static fallback is a separate change;
  this port deliberately preserves the exact live package, including API-populated bank fields.
  The older migration baseline has no standalone preflight/hygiene command. Protected implementation/config diff
  and whitespace checks were performed separately; this does not claim the Orders branch's full suite ran here.

No deployment, Cloudflare mutation, customer order, data change, route, DNS, Access, or receiving-account change.
This PR targets only the migration source branch. It does not merge the unrelated draft migration PR into main.
Before any later deployment, recheck source/deployment parity and obtain approval for that concrete deployment.
Do not return storefront traffic to frozen V1 or use the pre-switch version as an automatic rollback.
