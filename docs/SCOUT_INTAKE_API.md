# NORX intake API (norx-intake-v1)

[Claude] 30 Dec 2026. Owner direction lock, same day: Content Staging sends checked data into the existing
/admin review inbox. Nothing is ever published by this API. Test system only until the owner approves otherwise.

Owners of each side
- Website (/admin, review inbox, Race Calendar, Journal pages): Claude, single writer.
- Content Staging, Scout, Data Steward, Writer Agent: GPT, single writer.
- Publishing: the owner only, by pressing "แสดงบนเว็บ" in /admin.

## 1. Endpoint

```
POST https://<test admin host>/api/admin/event-manager/intake
Content-Type: application/json
CF-Access-Client-Id: <service token client id>
CF-Access-Client-Secret: <service token client secret>
```

- The host is the test system's admin host. Claude sends the exact host once the test system exists.
- Auth is a Cloudflare Access service token made for this one use. Keep both values only in Content Staging's
  secret settings. Never put them in code, prompts, memory, chat, Trello or files.
- The Worker accepts the service token on this path only. It can add drafts and record changes. It cannot publish,
  edit a published event, read sign-ups or reach Orders.
- The endpoint is off unless the test system sets `INTAKE_ENABLED=1`.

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

The full article as `validateArticle` accepts it (Content Staging `content/article-inbox.mjs`), only after the owner
marked it reviewed in Content Staging (`feedback.decision = "reviewed"`). No images in v1.
Until the Journal step is built the API answers `held` with reason `JOURNAL_NOT_READY`.

Leads (coverage rows that are not checked) are not sent. They stay in Content Staging.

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

Sending the same batch again gives `unchanged` for every item. HTTP errors: 401/403 auth, 413 too big,
422 not norx-intake-v1, 429 too many requests (try again in a minute), 503 endpoint off.

## 4. Fallback

The owner can download the same JSON from GPT and choose it in /admin, "นำเข้าจาก Scout". Same rules, same results.
