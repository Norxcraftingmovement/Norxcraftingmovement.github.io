# Content Desk — integrated Admin staging bridge

Status: implementation / synthetic local verification only. Not deployed.
The existing private Content Desk remains the canonical live intake pilot and its Writer and Steward workflows are unchanged.

- One Admin navigation entry, shared owner identity, CSP and assets. Article review is revision-specific; feedback can be reviewed or revise (never publish). Races retain race dates and the separate BIB date. Agent issues are grouped rather than requiring manual event entry.
- Read projection and feedback validation derive from the accepted private Content Desk pilot (v4). Only the portable logic and schema are copied; no actual rows, endpoints, credentials or service identity are copied. The Admin owner verification and same-origin write guard replace the pilot's browser identity check.
- Feature is disabled unless ENVIRONMENT=staging, CONTENT_MANAGEMENT_ENABLED=1 and an independent CONTENT_DB binding with the staging marker is present. The existing Orders environment guard is also required for API requests. No changes to configuration, production routing, Orders database or payment code.
- src/content-staging/schema.sql is deliberately outside Orders migrations. Never apply to Orders DB. The staging marker is part of this separate schema.
- Before actual staging activation: review the private service/Cloudflare data connection design and authorize a separate staging binding and one canonical data/feedback path. Do not create duplicate intake or leave the Writer writing to a disconnected inbox. The current code is not yet connected to the pilot's actual data. Verify private Access, schema and data counts, feedback round trip with Writer, visual desktop/mobile QA, and rollback. No production publishing endpoint exists.
- Rollback: disable CONTENT_MANAGEMENT_ENABLED or revert this task branch; leave the separate staging content data intact. Never alter Orders DB.
- Local regression: node --test tests/content-desk-admin.test.mjs; full gate: node scripts/preflight.mjs --full --base origin/feature/orders-v2.

Verification: baseline preflight had one generated-asset consistency failure. Regenerating Admin assets fixed it; all pre-existing asset values were compared and unchanged. The integrated full suite passed (348 pass, 2 skipped, 0 fail) with six new route/data/auth tests. Browser launch attempt was blocked by the missing Chromium executable; visual and interactive browser checks remain pending.

### Cross-worker contract rehearsal (6 Dec 2026)
Run against the existing intake Pilot checkout (service source revision 0ccc3dd) with a single synthetic in-memory content database:
```sh
NORX_CONTENT_PILOT_ROOT=/path/to/existing-pilot-checkout node --test tests/content-desk-contract.test.mjs
```
The test imports the actual Pilot HTTP/MCP handler (not a fabricated intake implementation) and the actual Admin Worker. It verifies article submission/retry, owner review, Writer readback including revisionDraft, replacement revision, stale-review rejection, no publish, and unchanged Orders DB. It also verifies Steward incomplete race → issue → corrected record → one race, separate BIB date, and fail-closed critical date changes. Both contract cases passed. This is a local compatibility rehearsal only, not actual agent execution or hosted cross-platform DB connectivity.

Integration decision: there must be exactly one authoritative content store. Keep the currently running private Pilot as the only writer/reviewer path until a shared-store migration or appropriately scoped authenticated server-to-server connection is approved and rehearsed. Do not simply bind a new empty CONTENT_DB alongside the existing Pilot or copy live rows into this public repository. A default test run skips the optional cross-checkout tests; a release candidate must run them with the pinned compatible Pilot source. A critical race fact change is currently held for review, not silently accepted; acceptance of a changed critical fact is a subsequent explicit workflow, not tested or available in this checkpoint.
