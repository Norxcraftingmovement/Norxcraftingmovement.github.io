# NORX race scout: instructions for Claude's daily scheduled task

[Claude] 30 Dec 2026. แมน chose (in the task thread, 30 Dec 2026 13:06): Claude does the whole path, GPT only reviews.
This file is the job description the daily run reads. It changes nothing by itself.

## What the run does
1. Find running races (road and trail) in Chiang Rai province from today to 120 days ahead.
2. Check each one again on the race's own page: date, distances, place, start time, registration open or closed,
   registration deadline, postponed or cancelled.
3. Write ONE file in `norx-intake-v1` (see `docs/SCOUT_INTAKE_API.md`) to branch `claude/scout-inbox` of the PRIVATE repository Norxcraftingmovement/norx-community-collector, path
   `intake/claude-YYYYMMDD-HHMM.json` (Bangkok time). The GitHub workflow checks it and sends it to the test system's
   review inbox. Nothing is published: แมน reviews every item in /admin.

## Rules (from the Data Steward rules that GPT used, kept as they were)
- Evidence must be the race's own page: the organizer's site, page or the official registration page.
  News sites and race-listing sites (RUNLAH, taodoi, patrunning, ahotu, asiaruncalendar, runsea, worldsmarathons,
  letsdothis, allevents, tagthai) may be used to FIND a race, never as its evidence. The intake refuses them.
- Unknown stays `null`. Never guess a date, time, price, deadline or distance. A news article's date is not checked
  until the race's own page shows it.
- A missing value is not a conflict. Two first-hand pages that disagree on a known value are `CONFLICT`.
- `id` is `race-<short-name>-<year>`, lowercase, and never changes when the date moves. Before writing, read the
  latest file in `intake/` on the branch and reuse the same id for the same race.
- A race that moved: send the new `date`, `eventStatus: "postponed"` and the old date in `previousDate`.
  A cancelled race: `eventStatus: "cancelled"`.
- `checkedAt` is when you read the page. Each `evidence` item says what the page showed, in a short note.
- Distances: every distance the page lists, in km, as numbers (42.195 may be 42). Categories like "Fun Run" without
  a number are left out and mentioned in the evidence note.
- Do not sign in anywhere. Do not read Instagram or Facebook groups (club runs come from the Collector instead).
- No articles in this job.

## If the run cannot write to GitHub
Post the whole JSON in the run's message and say so in one line. แมน can choose the file in /admin
("นำเข้าไฟล์") instead. Never put any token or secret in the file or the message.

## First week
Name the file `intake/claude-YYYYMMDD-HHMM.dry.json` for the first run: the intake answers without writing anything.
Later runs use `.json`.
