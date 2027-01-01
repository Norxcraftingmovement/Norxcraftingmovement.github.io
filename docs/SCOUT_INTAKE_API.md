# NORX intake API (norx-intake-v1)

[Claude] 30 Dec 2026. Owner direction lock, same day: checked data goes into the existing /admin review inbox.
Nothing is ever published by this API. Test system only until the owner approves otherwise.
Changed 30 Dec 2026 13:06 (แมน: "เดินตามแนวทางนี้"): Claude does the whole path and GPT only reviews.

Owners of each side
- Website (/admin, review inbox, Race Calendar, Journal pages), the daily race scout (docs/SCOUT_ROUTINE.md),
  Journal drafts and the courier (scripts/intake-send.mjs, .github/workflows/scout-intake.yml): Claude, single writer.
- Club posts from Instagram: the Collector (norx-community-collector), wired in a later step.
- GPT: reviews the daily files in branch claude/scout-inbox of norx-community-collector (private) and reports mistakes. Writes nothing.
- Publishing: the owner only, by pressing "แสดงบนเว็บ" in /admin.

## 1. Endpoint

```
POST https://staging.norxcraftingmovement.com/api/admin/event-manager/intake
Content-Type: application/json
Authorization: Bearer <GitHub Actions OIDC token, audience norx-intake-staging>
```

- Only the workflow `.github/workflows/scout-intake.yml`, run by a push to branch `claude/scout-inbox` of the PRIVATE repository
  Norxcraftingmovement/norx-community-collector (moved out of this public repository after the 30 Dec review, P1), on a
  GitHub-hosted runner, can call it. The Worker checks GitHub's signature, the repository id, the
  branch, the workflow and the audience. There is no stored secret or service token (30 Dec 2026, owner: fewest steps).
- Cloudflare Access lets this one path through (a Bypass app on the path only); the rest of the staging host stays
  owner-only. The Worker's own check above is what guards the path.
- It can add drafts and record changes. It cannot publish, edit what the website shows, read sign-ups or reach Orders.
- It answers 404 unless the test system sets `INTAKE_ENABLED=1` with `ENVIRONMENT=staging`.
- On the test system the events tables live in the staging database and are created on first use.

## 2. Request

```json
{
  "schema": "norx-intake-v1",
  "batchId": "staging-20261231-0600",
  "generatedAt": "2026-12-31T06:00:00Z",
  "items": [ { "kind": "race", "id": "amazing-chiang-rai-marathon", "...": "..." } ]
}
```

Limits: body up to 512 KB, up to 100 items, `batchId` and `id` match `^[a-z0-9][a-z0-9_-]{2,99}$`.

### Fields every item has

| field | rule |
|---|---|
| `kind` | `club_run`, `race` or `article` |
| `id` | Stable. The same real event keeps the same id when its date, time or place changes. Do not put a date in the id if the date can change. |
| `checkedAt` | ISO time Data Steward last checked the source |
| `evidenceStatus` | `SUPPORTED`, `PARTIAL`, `CONFLICT` or `UNKNOWN`. `CONFLICT` and `UNKNOWN` are accepted but held, never drafted. |
| `evidence` | 1 to 6 of `{url, sourceType, checkedAt, note}`. `url` is https. `sourceType` is `official-registration`, `organizer-page`, `primary` (the club's own post), `owner` or `secondary`. At least one must not be `secondary`. |

Unknown means `null`. Never guess a value, never send 0 or "free" for an unknown fee.

### `club_run`

`title`, `group` (club name), `type` (`social_run`, `training`, `community_run`, `coffee_run`), `date` (YYYY-MM-DD,
Asia/Bangkok), `startTime` and `meetTime` (HH:MM or null), `venue`, `district`, `distances` (array of km, may be empty),
`price` (text as posted, or null), `eventStatus` (`scheduled`, `postponed`, `cancelled`), `previousDate` (when postponed).

### `race`

`title`, `organizer` (or null), `raceType` (`road` or `trail`), `date`, `endDate` (or null), `startTime` (or null),
`venue`, `district`, `province`, `distances` (array of every distance in km, exact as published),
`distanceBasis` (`exact`, `category` or `approximate`), `registrationUrl` (https), `registrationStatus`
(`open`, `closed` or `unknown`), `registrationDeadline` (YYYY-MM-DD or null), `priceNote` (text or null),
`eventStatus`, `previousDate`.

### `article`

GPT's Writer contract (`norx-website-v2` `backend/scripts/content/article-inbox.mjs`), read by `src/journal.mjs`:
`id` (`[a-z0-9-]`, stays the same across fixes), `title`, `teaser`, `summary`, `category`
(`training` | `gear` | `problems` | `news` | `routes`), `contentType` (`guide` | `safety` | `news`), 1 to 8 `sections`
as `[heading, body]`, 3 to 5 `takeaways`, 1 to 12 `sources` as `{ name, url }` (https), `checkedAt` (YYYY-MM-DD,
not after today), `norxNote`, optional `reviewTrigger`, `scope`, `rightsStatus`, `author` (default NORX),
`meetPoint` ("lat, lng" in Chiang Rai, route articles only) and `eventSlug` (a NORX run page).
From the owner's ideas (1 Jan 2027): `ideaId` (the idea's id from the feed, links the idea to this article) and
`ownerNote` (the idea's note copied word for word; for the reviewer only, never stored or shown).
Draft only: no `image`, no `publishedAt`. Chat leftovers and tracking parameters are removed on arrival.
`imageBrief.cover`: a Wikimedia Commons `externalFile.title` ("File:...jpg|png"), checked with Commons' own answer
(CC BY, CC BY-SA or CC0; no restrictions; up to 1.5 MB) and copied; anything else makes the cover `pending`.
Results: `created`, `changed` (a new version; one sent back counts as the fix), `unchanged`, `held`
(`LIVE` already on the website, `FULL` 20 drafts waiting, `SLUG` the web address is taken), `rejected`.
The response also lists every article as `journal: [{ id, title, status, feedback? }]` and the owner's waiting ideas
as `ideas: [{ id, title, note, link, kind, author }]` (oldest first); the courier prints both.
`POST ...?feed=1` (no body) returns only those two lists and writes nothing; a hand-started run
(`workflow_dispatch`) of the same workflow on `claude/scout-inbox` may read it, but only a push may send a batch.

Leads (races found only on a listing or news site, not yet checked on their own page) are not sent.

## 3. Response

```json
{ "ok": true, "batchId": "staging-20261231-0600", "results": [
  { "kind": "race", "id": "amazing-chiang-rai-marathon", "status": "created" }
] }
```

| status | meaning |
|---|---|
| `created` | new draft in the review inbox |
| `changed` | the item already exists. The new values wait in the inbox for the owner. Nothing on the website changes until the owner applies them, and fields the owner edited are never overwritten. |
| `cancelled` | the item already exists and is now marked cancelled or postponed in the inbox, waiting for the owner |
| `unchanged` | same values as last time, nothing to do |
| `held` | not drafted, with `reason` (CONFLICT, UNKNOWN, PAST, NO_DATE, POSSIBLE_DUPLICATE, ...) |
| `rejected` | broken item, with `reason` |

Sending the same batch again gives `unchanged` for every item. HTTP errors: 403 the service token was not accepted,
404 intake is switched off on this system, 413 too big, 422 not norx-intake-v1 (`error` says which part),
429 more than 30 batches in a minute (try again in a minute), 503 the test database is not connected.

Add `?dry=1` to the URL to get the same results without writing anything. Use it for the first run.

Held reasons in this version: `CONFLICT`, `UNKNOWN`, `NO_PRIMARY` (no first-hand source in `evidence`), `PAST`,
`NO_DATE`, `NOT_RUN`, `CANCELLED_NEW` (cancelled or postponed but never sent before), `POSSIBLE_DUPLICATE`,
`REPEATED_ID` (the same `kind`+`id` twice in one batch), `QUEUE_FULL` (60 drafts already wait), `JOURNAL_NOT_READY`.
A held item is not stored. Send it again once it is fixed.

### What stays the same between batches

- `kind` + `id` names one item for good. Keep the id when the date moves. A new id makes a new draft.
- A changed date, time, place, distance, registration detail or status is a change (`changed`, or `cancelled` for
  `eventStatus` cancelled or postponed). For a postponed race, send the new `date` and the old one in `previousDate`.
- `checkedAt` and `evidence` alone are not a change: they update the item's "checked" date quietly.

## 4. Fallback

The owner can download the same JSON from GPT and choose it in /admin, "นำเข้าจาก Scout". Same rules, same results.
The file import also reads GPT's current daily packet (`norx-community-v1`, the 30 Dec 2026 format): road, trail, fun
and charity races become `race` items, club runs become `club_run` items, coverage leads are left out.

## 5. Test system setup (30 Dec 2026)

- Cloudflare Access app `NORX intake test` covers only `staging.norxcraftingmovement.com/api/admin/event-manager/intake` with a Bypass policy. The Worker checks the GitHub signature on every call (section 1). The rest of the staging host stays behind `NORX Owner Only`.
- Worker `norx-orders-staging` builds from branch `claude/scout-pipeline` (preview builds off). Build: `node scripts/build-orders-admin-assets.mjs && node scripts/render-events-staging.mjs`. Deploy: `npx -y wrangler@4 deploy -c .staging/wrangler.events-staging.jsonc`.
- Build variables: `NORX_STAGING_D1_ID`, `NORX_STAGING_ACCESS_AUD`, `NORX_OWNER_EMAIL_HASH`, `NORX_PRINT_ACCESS_AUD`, `NORX_PRINTER_EMAIL_HASHES`. No secret is stored anywhere.
